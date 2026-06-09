import { ApiError } from "./auth-session";
import { isVideoProviderError } from "./api-errors";
import { getApiRootUrl } from "./backend-health";

export function formatApiError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (isVideoProviderError(err)) {
      return err.message;
    }
    if (err.isNetworkError) {
      const target = getApiRootUrl() || "same-origin /api/v1 proxy";
      return `${err.message} Start the backend with .\\run.ps1 (via ${target}).`;
    }
    if (err.status) {
      return `${err.message} (HTTP ${err.status})`;
    }
    return err.message;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}
