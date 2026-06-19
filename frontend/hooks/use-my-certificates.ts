'use client';

import { useCallback, useEffect, useState } from 'react';
import { getMyCertificates } from '@/lib/data-api';
import { subscribeToCertificates } from '@/lib/realtime-subscriptions';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';
import { useAuth } from '@/lib/auth-context';
import type { Certificate } from '@/lib/types';

const cachedCertsByUserId: Record<string, Certificate[]> = {};
const lastFetchByUserId: Record<string, number> = {};
const CACHE_TTL_MS = 60_000; // 1 minute

export function useMyCertificates() {
  const { user } = useAuth();
  const authReady = useAuthReady();
  const realtimeToken = useSupabaseRealtimeToken();

  // Initialize from cache if available
  const initialCerts = user?.id ? (cachedCertsByUserId[user.id] ?? []) : [];
  const hasCache = user?.id ? !!cachedCertsByUserId[user.id] : false;

  const [certs, setCerts] = useState<Certificate[]>(initialCerts);
  const [loading, setLoading] = useState(!hasCache);

  // Sync state if user changes
  useEffect(() => {
    if (user?.id) {
      const cached = cachedCertsByUserId[user.id];
      if (cached) {
        setCerts(cached);
        setLoading(false);
      } else {
        setCerts([]);
        setLoading(true);
      }
    } else {
      setCerts([]);
      setLoading(false);
    }
  }, [user?.id]);

  const refresh = useCallback(
    async (silent = false) => {
      if (!user?.id || !authReady) return;
      if (!silent) setLoading(true);
      try {
        const data = await getMyCertificates();
        cachedCertsByUserId[user.id] = data;
        lastFetchByUserId[user.id] = Date.now();
        setCerts(data);
      } catch {
        if (!silent) setCerts([]);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user?.id, authReady]
  );

  useEffect(() => {
    if (!user?.id || !authReady) return;

    // Check TTL
    const lastFetch = lastFetchByUserId[user.id] || 0;
    const isStale = Date.now() - lastFetch > CACHE_TTL_MS;

    if (isStale || !cachedCertsByUserId[user.id]) {
      void refresh(!!cachedCertsByUserId[user.id]); // silent refresh if we have stale cache
    }

    if (!realtimeToken) return;

    const channel = subscribeToCertificates(user.id, realtimeToken, () => {
      void refresh(true);
    });

    return () => {
      channel?.unsubscribe();
    };
  }, [user?.id, authReady, realtimeToken, refresh]);

  return { certs, loading, refresh };
}
