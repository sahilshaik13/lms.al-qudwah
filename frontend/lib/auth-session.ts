import { User } from './types';

/**
 * Cookie-auth session flag (in-memory only). The real access token lives in an
 * httpOnly cookie; JavaScript never reads or persists JWTs.
 */
export const COOKIE_SESSION_SENTINEL = '__cookie_session__';

let sessionActive = false;
let memoryCachedUser: User | null = null;

export class ApiError extends Error {
  status?: number;
  isNetworkError: boolean;
  code?: string;

  constructor(
    message: string,
    status?: number,
    isNetworkError = false,
    code?: string
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
    this.code = code;
  }
}

/** @deprecated Prefer useAuth().sessionValidated — kept for legacy gating during migration. */
export function getStoredToken(): string | null {
  return sessionActive ? COOKIE_SESSION_SENTINEL : null;
}

export function setStoredToken(token: string): void {
  if (token === COOKIE_SESSION_SENTINEL) {
    sessionActive = true;
  }
}

export function clearStoredSession(): void {
  sessionActive = false;
  memoryCachedUser = null;
}

export function readCachedUser(): User | null {
  return memoryCachedUser;
}

export function writeCachedUser(user: User): void {
  memoryCachedUser = user;
}

export function isStoredTokenExpired(token: string | null = getStoredToken()): boolean {
  if (!token) return true;
  if (token === COOKIE_SESSION_SENTINEL) return false;
  return false;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Remove any legacy tokens/user/cache keys written before the in-memory migration. */
export function purgeLegacyLocalStorage(): void {
  if (typeof window === 'undefined') return;

  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key && (key === 'token' || key === 'lms:user' || key.startsWith('lms:'))) {
      keysToRemove.push(key);
    }
  }
  keysToRemove.forEach((key) => localStorage.removeItem(key));
}

/** Clear session and send the user to login (expired/invalid token). */
export function redirectToLogin(): void {
  if (typeof window === 'undefined') return;
  clearStoredSession();
  const path = window.location.pathname;
  if (path.startsWith('/auth/')) return;
  const redirect = encodeURIComponent(path);
  window.location.href = `/auth/login?redirect=${redirect}`;
}
