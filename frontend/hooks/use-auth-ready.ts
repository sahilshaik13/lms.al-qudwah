'use client';

import { useAuth } from '@/lib/auth-context';

/** True when auth bootstrap finished and /auth/me validated the session. */
export function useAuthReady(): boolean {
  const { loading, sessionValidated } = useAuth();
  return !loading && sessionValidated;
}
