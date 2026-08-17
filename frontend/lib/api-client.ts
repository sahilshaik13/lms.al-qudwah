// FastAPI backend client
import {
  ApiError,
  COOKIE_SESSION_SENTINEL,
  clearStoredSession,
  setStoredToken,
} from "./auth-session";
import { notifyGlobalError, shouldNotifyGlobally } from "./global-errors";
import { getApiBaseUrl } from "./backend-health";

export { ApiError } from "./auth-session";

export type LoginMethod =
  | "email_password"
  | "email_password_totp"
  | "phone_otp"
  | "passkey";

export interface UserResponse {
  id: string;
  email: string;
  full_name: string | null;
  phone_number: string | null;
  profile_picture_svg?: string | null;
  profile_picture_url?: string | null;
  role: "student" | "admin";
  created_at: string;
  mfa_totp_enabled: boolean;
  mfa_phone_otp_enabled: boolean;
  login_email_password_enabled: boolean;
  login_email_password_totp_enabled: boolean;
  login_phone_otp_enabled: boolean;
  passkey_enabled: boolean;
  primary_login_method: LoginMethod;
}

export interface LoginMethodInfo {
  method: LoginMethod;
  label: string;
  enabled: boolean;
  is_primary: boolean;
}

export interface LoginMethodsResponse {
  email: string;
  methods: LoginMethodInfo[];
}

export interface SignUpPayload {
  full_name: string;
  email: string;
  phone_number?: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  method: LoginMethod;
  password?: string;
  totp_code?: string;
  phone_otp?: string;
}

export interface UserSettingsPayload {
  full_name?: string;
  phone_number?: string;
  profile_picture_svg?: string | null;
  profile_picture_url?: string | null;
  mfa_totp_enabled?: boolean;
  mfa_phone_otp_enabled?: boolean;
  primary_login_method?: LoginMethod;
  login_email_password_enabled?: boolean;
  login_email_password_totp_enabled?: boolean;
  login_phone_otp_enabled?: boolean;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserResponse;
}

export interface TotpSetupResponse {
  secret: string;
  otpauth_url: string;
  qr_code_data_url: string | null;
}

function parseErrorDetail(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((item) => item.msg || String(item)).join(", ");
  }
  return fallback;
}

export async function apiFetch<T>(
  endpoint: string,
  options: RequestInit & {
    skipAuthRedirect?: boolean;
    suppressGlobalError?: boolean;
  } = {}
): Promise<T> {
  const { skipAuthRedirect = true, suppressGlobalError = false, ...fetchOptions } = options;
  return requestWithRefresh<T>(endpoint, fetchOptions, skipAuthRedirect, suppressGlobalError, false);
}

/** Dedupe concurrent refreshes so a burst of 401s triggers a single /auth/refresh. */
let refreshPromise: Promise<boolean> | null = null;

async function refreshAuthSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
        });
        if (!res.ok) {
          clearStoredSession();
          return false;
        }
        const data = (await res.json()) as { access_token?: string };
        void data;
        setStoredToken(COOKIE_SESSION_SENTINEL);
        return true;
      } catch {
        return false;
      } finally {
        // Allow a fresh refresh on the next 401 cycle.
        setTimeout(() => {
          refreshPromise = null;
        }, 0);
      }
    })();
  }
  return refreshPromise;
}

export async function logout(): Promise<void> {
  try {
    await fetch(`${getApiBaseUrl()}/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
  } catch {
    // ignore network errors on logout
  } finally {
    clearStoredSession();
  }
}

async function requestWithRefresh<T>(
  endpoint: string,
  fetchOptions: RequestInit,
  skipAuthRedirect: boolean,
  suppressGlobalError: boolean,
  isRetry: boolean
): Promise<T> {
  // Cookie-only auth: the httpOnly access_token cookie is sent via credentials:'include'.
  // No bearer token is read from JS (the token is not accessible to JavaScript).
  const isFormData =
    typeof FormData !== "undefined" && fetchOptions.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...((fetchOptions.headers as Record<string, string>) || {}),
  };

  const method = (fetchOptions.method || "GET").toUpperCase();
  const url = `${getApiBaseUrl()}${endpoint}`;

  if (process.env.NODE_ENV === "development") {
    console.info(`[API] ${method} ${url}`);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...fetchOptions,
      credentials: "include",
      headers,
    });
  } catch (error) {
    const message = "Unable to reach the server. The backend may still be starting.";
    if (process.env.NODE_ENV === "development") {
      console.error(`[API] ${method} ${url} — network error`, error);
    }
    const networkError = new ApiError(message, undefined, true);
    if (!suppressGlobalError && shouldNotifyGlobally(networkError)) {
      notifyGlobalError(networkError, { source: `api:${method} ${endpoint}` });
    }
    throw networkError;
  }

  // Session expired → try a one-time silent refresh, then retry the original request.
  if (
    response.status === 401 &&
    !isRetry &&
    !endpoint.startsWith("/auth/refresh") &&
    !endpoint.startsWith("/auth/login") &&
    !endpoint.startsWith("/auth/me") &&
    !endpoint.startsWith("/auth/session")
  ) {
    const refreshed = await refreshAuthSession();
    if (refreshed) {
      return requestWithRefresh<T>(
        endpoint,
        fetchOptions,
        skipAuthRedirect,
        suppressGlobalError,
        true
      );
    }
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));

    if (response.status === 401 && typeof window !== "undefined" && !skipAuthRedirect) {
      const path = window.location.pathname;
      if (!path.startsWith("/auth/")) {
        const redirect = encodeURIComponent(path);
        window.location.href = `/auth/login?redirect=${redirect}`;
      }
    }

    const apiError = new ApiError(
      parseErrorDetail(errorData.detail, `HTTP error! status: ${response.status}`),
      response.status,
      false,
      typeof errorData.code === "string" ? errorData.code : undefined
    );
    const quietEndpoint =
      endpoint.includes("/notifications") ||
      endpoint.includes("/auth/realtime-token") ||
      endpoint.includes("/auth/session");
    if (
      process.env.NODE_ENV === "development" &&
      !suppressGlobalError &&
      !quietEndpoint &&
      response.status !== 401 &&
      response.status !== 404
    ) {
      console.error(`[API] ${method} ${url} — ${response.status}`, apiError.message);
    }
    if (!suppressGlobalError && shouldNotifyGlobally(apiError)) {
      notifyGlobalError(apiError, { source: `api:${method} ${endpoint}` });
    }
    throw apiError;
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}

export async function loginWithMethod(payload: LoginPayload): Promise<TokenResponse> {
  return apiFetch<TokenResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function completeOAuthLogin(tokens: {
  access_token: string;
  refresh_token: string;
}): Promise<TokenResponse> {
  return apiFetch<TokenResponse>("/auth/oauth/callback", {
    method: "POST",
    body: JSON.stringify(tokens),
    skipAuthRedirect: true,
  });
}

export async function registerComplete(payload: SignUpPayload): Promise<{ message: string }> {
  return apiFetch<{ message: string }>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  return apiFetch<{ message: string }>("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
    skipAuthRedirect: true,
  });
}

export async function resetPassword(payload: {
  password: string;
  access_token?: string;
  refresh_token?: string;
  token_hash?: string;
}): Promise<{ message: string }> {
  return apiFetch<{ message: string }>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(payload),
    skipAuthRedirect: true,
  });
}

export async function getCurrentUser(): Promise<UserResponse> {
  const user = await resolveAuthUser();
  if (!user) {
    throw new ApiError("Not authenticated", 401);
  }
  return user;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  user: UserResponse | null;
}

let authSessionPromise: Promise<AuthSessionResponse> | null = null;

/** Always 200 — restores cookie sessions without 401 noise for guests. */
export async function getAuthSession(): Promise<AuthSessionResponse> {
  if (!authSessionPromise) {
    authSessionPromise = apiFetch<AuthSessionResponse>("/auth/session", {
      skipAuthRedirect: true,
      suppressGlobalError: true,
    }).finally(() => {
      authSessionPromise = null;
    });
  }
  return authSessionPromise;
}

/** Resolve the signed-in user, silently refreshing when the access cookie expired. */
export async function resolveAuthUser(): Promise<UserResponse | null> {
  const session = await getAuthSession();
  return session.authenticated && session.user ? session.user : null;
}

export async function updateUserSettings(payload: UserSettingsPayload): Promise<UserResponse> {
  return apiFetch<UserResponse>("/auth/settings", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export interface DeviceSession {
  id: string;
  device_label: string;
  ip_address?: string | null;
  last_seen_at: string;
  created_at: string;
  is_current: boolean;
}

export interface VideoPlaybackLockResult {
  allowed: boolean;
  holder_device_label?: string | null;
  message?: string | null;
  blocked?: boolean;
  is_holder?: boolean;
}

export async function listDeviceSessions(): Promise<DeviceSession[]> {
  return apiFetch<DeviceSession[]>("/auth/sessions");
}

export async function revokeDeviceSession(sessionId: string): Promise<void> {
  await apiFetch<{ message: string }>(`/auth/sessions/${sessionId}`, {
    method: "DELETE",
  });
}

export async function claimVideoPlayback(lessonId: string): Promise<VideoPlaybackLockResult> {
  return apiFetch<VideoPlaybackLockResult>("/student/video-playback/claim", {
    method: "POST",
    body: JSON.stringify({ lesson_id: lessonId }),
    suppressGlobalError: true,
  });
}

export async function heartbeatVideoPlayback(lessonId: string): Promise<VideoPlaybackLockResult> {
  return apiFetch<VideoPlaybackLockResult>("/student/video-playback/heartbeat", {
    method: "POST",
    body: JSON.stringify({ lesson_id: lessonId }),
    suppressGlobalError: true,
  });
}

export async function releaseVideoPlayback(): Promise<void> {
  await apiFetch<VideoPlaybackLockResult>("/student/video-playback/release", {
    method: "POST",
    suppressGlobalError: true,
  });
}

export async function getVideoPlaybackStatus(): Promise<VideoPlaybackLockResult> {
  return apiFetch<VideoPlaybackLockResult>("/student/video-playback/status", {
    suppressGlobalError: true,
  });
}

// Legacy helpers
export async function login(email: string, password: string): Promise<TokenResponse> {
  return loginWithMethod({ email, method: "email_password", password });
}

export async function register(
  email: string,
  password: string,
  fullName: string
): Promise<{ message: string }> {
  return registerComplete({
    full_name: fullName,
    email,
    password,
  });
}
