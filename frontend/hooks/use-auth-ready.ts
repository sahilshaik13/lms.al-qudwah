'use client';

import { useAuth } from '@/lib/auth-context';
import { getStoredToken, isStoredTokenExpired } from '@/lib/auth-session';

/** True when auth bootstrap finished and /auth/me validated the session. */
export function useAuthReady(): boolean {
  const { loading, sessionValidated } = useAuth();
  if (loading || !sessionValidated) return false;
  const token = getStoredToken();
  return Boolean(token) && !isStoredTokenExpired(token);
}
