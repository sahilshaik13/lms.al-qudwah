'use client';

import { useAuth } from '@/lib/auth-context';

/** True when auth bootstrap finished (guests included). Authenticated users also have sessionValidated. */
export function useAuthReady(): boolean {
  const { loading, sessionValidated, isAuthenticated } = useAuth();
  return !loading && (sessionValidated || !isAuthenticated);
}
