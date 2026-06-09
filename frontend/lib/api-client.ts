// FastAPI backend client
import {
  ApiError,
  clearStoredSession,
  getStoredToken,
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
  mfa_totp_enabled: boolean;
  mfa_phone_otp_enabled: boolean;
  totp_code?: string;
  totp_secret?: string;
  primary_login_method: LoginMethod;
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
        // Keep the localStorage token in sync so the Supabase realtime client uses a fresh token.
        if (data.access_token) setStoredToken(data.access_token);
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
  const token = getStoredToken();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((fetchOptions.headers as Record<string, string>) || {}),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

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
    !endpoint.startsWith("/auth/login")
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
    if (
      process.env.NODE_ENV === "development" &&
      !suppressGlobalError &&
      response.status !== 401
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

export async function getLoginMethods(email: string): Promise<LoginMethodsResponse> {
  return apiFetch<LoginMethodsResponse>(
    `/auth/login-methods?email=${encodeURIComponent(email)}`
  );
}

export async function loginWithMethod(payload: LoginPayload): Promise<TokenResponse> {
  return apiFetch<TokenResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function sendPhoneOtp(email: string): Promise<{ message: string }> {
  return apiFetch<{ message: string }>("/auth/send-phone-otp", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function setupTotp(email: string): Promise<TotpSetupResponse> {
  return apiFetch<TotpSetupResponse>(
    `/auth/totp/setup?email=${encodeURIComponent(email)}`
  );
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
  return apiFetch<UserResponse>("/auth/me", { skipAuthRedirect: true });
}

export async function updateUserSettings(
  payload: UserSettingsPayload,
  totpSecret?: string,
  totpCode?: string
): Promise<UserResponse> {
  const params = new URLSearchParams();
  if (totpSecret) params.set("totp_secret", totpSecret);
  if (totpCode) params.set("totp_code", totpCode);
  const query = params.toString();
  return apiFetch<UserResponse>(`/auth/settings${query ? `?${query}` : ""}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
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
    phone_number: "",
    password,
    mfa_totp_enabled: false,
    mfa_phone_otp_enabled: false,
    primary_login_method: "email_password",
  });
}
