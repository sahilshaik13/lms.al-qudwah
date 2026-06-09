import { User } from './types';

const TOKEN_KEY = 'token';
const USER_CACHE_KEY = 'lms:user';

/**
 * Sentinel returned by getStoredToken when a session exists. The real access
 * token is now an httpOnly cookie that JavaScript cannot read, so we no longer
 * persist a JWT in localStorage (removes the XSS token-theft vector). This
 * sentinel only signals "the client believes it has a session" for UI gating.
 */
export const COOKIE_SESSION_SENTINEL = '__cookie_session__';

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

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_CACHE_KEY);
}

export function readCachedUser(): User | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function writeCachedUser(user: User): void {
  localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
}

function decodeJwtPayload(token: string): { exp?: number } | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(normalized)) as { exp?: number };
  } catch {
    return null;
  }
}

export function isStoredTokenExpired(token: string | null = getStoredToken()): boolean {
  if (!token) return true;
  const payload = decodeJwtPayload(token);
  if (!payload?.exp) return false;
  return payload.exp * 1000 <= Date.now();
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
