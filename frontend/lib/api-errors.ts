import { ApiError } from "./auth-session";

/** Bunny / video pipeline issues — not the LMS API being down. */
export function isVideoProviderError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes("bunny stream") ||
    msg.includes("video not found") ||
    msg.includes("not found in bunny")
  );
}

export function isBenignClientError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (isVideoProviderError(err)) return true;
  if (err.status === 404) return true;
  return false;
}
