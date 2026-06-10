'use client';

import { useCallback, useEffect, useState } from 'react';
import { getMyCertificates } from '@/lib/data-api';
import { subscribeToCertificates } from '@/lib/realtime-subscriptions';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';
import { useAuth } from '@/lib/auth-context';
import type { Certificate } from '@/lib/types';

export function useMyCertificates() {
  const { user } = useAuth();
  const authReady = useAuthReady();
  const realtimeToken = useSupabaseRealtimeToken();
  const [certs, setCerts] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(
    async (silent = false) => {
      if (!user?.id || !authReady) return;
      if (!silent) setLoading(true);
      try {
        const data = await getMyCertificates();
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
    if (!user?.id || !authReady) {
      setCerts([]);
      setLoading(false);
      return;
    }

    void refresh();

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
