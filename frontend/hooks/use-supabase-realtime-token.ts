'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { isSupabaseConfigured } from '@/lib/supabase-browser';

interface RealtimeTokenResponse {
  access_token: string;
  expires_in: number;
}

/**
 * Fetches a short-lived Supabase JWT for Realtime subscriptions.
 * Required because httpOnly cookie auth does not expose a JWT to JavaScript.
 */
export function useSupabaseRealtimeToken(): string | null {
  const { sessionValidated, loading, user } = useAuth();
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setToken(null);
      return;
    }

    if (loading || !sessionValidated || !user) {
      setToken(null);
      return;
    }

    let cancelled = false;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const load = async () => {
      try {
        const data = await apiFetch<RealtimeTokenResponse>('/auth/realtime-token', {
          suppressGlobalError: true,
        });
        if (cancelled) return;
        setToken(data.access_token);
        const refreshMs = Math.max((data.expires_in - 120) * 1000, 60_000);
        refreshTimer = setTimeout(() => {
          if (!cancelled) void load();
        }, refreshMs);
      } catch {
        if (!cancelled) setToken(null);
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [loading, sessionValidated, user?.id]);

  return token;
}
