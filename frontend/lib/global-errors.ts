import { toast } from "sonner";
import { ApiError } from "./auth-session";
import { isBenignClientError } from "./api-errors";
import { formatApiError } from "./format-api-error";

export type GlobalErrorLevel = "error" | "warning";

export type GlobalErrorEvent = {
  message: string;
  level: GlobalErrorLevel;
  status?: number;
  isNetworkError?: boolean;
  source?: string;
};

type GlobalErrorListener = (event: GlobalErrorEvent) => void;

const listeners = new Set<GlobalErrorListener>();
const recentMessages = new Map<string, number>();
const DEDUPE_MS = 4000;

function shouldDedupe(message: string): boolean {
  const now = Date.now();
  const last = recentMessages.get(message);
  if (last && now - last < DEDUPE_MS) {
    return true;
  }
  recentMessages.set(message, now);
  return false;
}

export function subscribeGlobalErrors(listener: GlobalErrorListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyGlobalError(
  err: unknown,
  options?: {
    fallback?: string;
    source?: string;
    level?: GlobalErrorLevel;
    force?: boolean;
  }
): void {
  const message = formatApiError(err, options?.fallback ?? "Something went wrong");
  const status = err instanceof ApiError ? err.status : undefined;
  const isNetworkError = err instanceof ApiError ? err.isNetworkError : false;

  if (!options?.force && shouldDedupe(message)) {
    return;
  }

  const event: GlobalErrorEvent = {
    message,
    level: options?.level ?? "error",
    status,
    isNetworkError,
    source: options?.source,
  };

  listeners.forEach((listener) => listener(event));

  if (event.level === "warning") {
    toast.warning(message);
  } else {
    toast.error(message);
  }
}

export function shouldNotifyGlobally(err: unknown): boolean {
  if (!(err instanceof ApiError)) return true;
  if (isBenignClientError(err)) return false;
  if (err.isNetworkError) return true;
  if (err.status && err.status >= 500) return true;
  return false;
}

export function installGlobalErrorHandlers(): void {
  if (typeof window === "undefined") return;

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    if (reason instanceof ApiError && !shouldNotifyGlobally(reason)) {
      return;
    }
    notifyGlobalError(reason, {
      fallback: "An unexpected error occurred",
      source: "unhandledrejection",
      force: false,
    });
  });

  window.addEventListener("error", (event) => {
    notifyGlobalError(event.error ?? new Error(event.message), {
      fallback: event.message || "An unexpected error occurred",
      source: "window.error",
      force: false,
    });
  });
}
