/**
 * Resolve API base URL for browser vs SSR.
 *
 * In local dev the browser uses same-origin `/api/v1` proxied by Next.js — even when
 * NEXT_PUBLIC_API_URL points at localhost:8000 (avoids cross-origin / false "backend down").
 */
function shouldUseBrowserProxy(): boolean {
  if (typeof window === "undefined") return false;

  if (process.env.NODE_ENV === "development") {
    return true;
  }

  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!apiUrl) return true;

  try {
    const parsed = new URL(apiUrl, window.location.origin);
    const isLocalBackend =
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
      (parsed.port === "8000" || parsed.port === "");
    return isLocalBackend && parsed.hostname !== window.location.hostname;
  } catch {
    return false;
  }
}

export function getApiBaseUrl(): string {
  if (shouldUseBrowserProxy()) {
    return "/api/v1";
  }
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "");
  }
  const backend = process.env.BACKEND_URL || "http://127.0.0.1:8000";
  return `${backend.replace(/\/$/, "")}/api/v1`;
}

export function getApiRootUrl(): string {
  if (shouldUseBrowserProxy()) {
    return "";
  }
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/api\/v1\/?$/, "");
  }
  return process.env.BACKEND_URL || "http://127.0.0.1:8000";
}

export type BackendHealth = {
  ok: boolean;
  status?: string;
  rate_limit?: string;
  redis_cache?: string;
  api?: string;
  error?: string;
};

export async function checkBackendHealth(): Promise<BackendHealth> {
  const root = getApiRootUrl();
  const healthUrl = root ? `${root}/health` : "/health";
  try {
    const response = await fetch(healthUrl, {
      method: "GET",
      cache: "no-store",
    });
    if (!response.ok) {
      return {
        ok: false,
        error: `Backend health check failed (HTTP ${response.status})`,
      };
    }
    const data = (await response.json()) as Record<string, unknown>;
    const health: BackendHealth = {
      ok: true,
      status: String(data.status ?? "healthy"),
      rate_limit: data.rate_limit ? String(data.rate_limit) : undefined,
      redis_cache: data.redis_cache ? String(data.redis_cache) : undefined,
      api: typeof data.api === "string" ? data.api : "rest",
    };
    if (process.env.NODE_ENV === "development") {
      console.info(`[API] Backend health: ${health.api ?? "rest"} (:8000)`);
    }
    return health;
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to reach the backend",
    };
  }
}
