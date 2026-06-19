'use client';

import { useCallback, useEffect, useState } from 'react';
import { Enrollment } from '@/lib/types';
import {
  loadStudentEnrollments,
  readEnrollmentsCache,
  subscribeToEnrollments,
} from '@/lib/enrollments-supabase';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';
import { formatApiError } from '@/lib/format-api-error';

export function useStudentEnrollments(userId: string | undefined) {
  const authReady = useAuthReady();
  const realtimeToken = useSupabaseRealtimeToken();
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!userId || !authReady) return;

      const silent = options?.silent ?? false;
      if (!silent) {
        setLoading(true);
      }

      try {
        const data = await loadStudentEnrollments(userId, realtimeToken ?? '');
        setEnrollments(data);
        setFromCache(false);
        setError(null);
      } catch (err) {
        setError(formatApiError(err, 'Failed to load enrollments'));
      } finally {
        setLoading(false);
      }
    },
    [userId, authReady, realtimeToken]
  );

  useEffect(() => {
    if (!userId) {
      setEnrollments([]);
      setLoading(false);
      return;
    }

    if (!authReady) {
      return;
    }

    const cached = readEnrollmentsCache(userId);
    const cacheHasCourseMeta = Boolean(
      cached && (cached.length === 0 || cached.every((e) => e.courses?.title))
    );
    if (cached && cacheHasCourseMeta) {
      setEnrollments(cached);
      setFromCache(true);
      setLoading(false);
    } else {
      setLoading(true);
    }

    void refresh({ silent: Boolean(cached && cacheHasCourseMeta) });

    if (!realtimeToken) return;

    const channel = subscribeToEnrollments(userId, realtimeToken, () => {
      void refresh({ silent: true });
    });

    return () => {
      channel?.unsubscribe();
    };
  }, [userId, authReady, realtimeToken, refresh]);

  return { enrollments, loading, fromCache, error, refresh };
}
