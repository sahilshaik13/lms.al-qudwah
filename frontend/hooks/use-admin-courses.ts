'use client';

import { useCallback, useEffect, useState } from 'react';
import { Course } from '@/lib/types';
import {
  loadAdminCourses,
  readAdminCoursesCacheEntry,
  subscribeToAdminCourses,
} from '@/lib/courses-supabase';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';
import { formatApiError } from '@/lib/format-api-error';
import { ApiError, redirectToLogin } from '@/lib/auth-session';

export function useAdminCourses(instructorId: string | undefined) {
  const authReady = useAuthReady();
  const realtimeToken = useSupabaseRealtimeToken();
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!instructorId || !authReady) {
        if (!(options?.silent ?? false)) {
          setLoading(false);
        }
        return;
      }

      const silent = options?.silent ?? false;
      if (silent) {
        setSyncing(true);
      } else {
        setLoading(true);
      }

      try {
        const data = await loadAdminCourses(instructorId, realtimeToken ?? '');
        setCourses(data);
        setFromCache(false);
        setError(null);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          redirectToLogin();
          return;
        }
        setError(formatApiError(err, 'Failed to load courses'));
        if (process.env.NODE_ENV === 'development') {
          console.error('[admin-courses] fetch failed', err);
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [authReady, instructorId, realtimeToken]
  );

  useEffect(() => {
    if (!instructorId) {
      setCourses([]);
      setLoading(false);
      return;
    }

    const cached = readAdminCoursesCacheEntry(instructorId);
    if (cached) {
      setCourses(cached.data);
      setFromCache(true);
      setLoading(false);
    } else if (!authReady) {
      setLoading(true);
    }

    if (!authReady) return;

    if (!cached) {
      setLoading(true);
    }

    void refresh({ silent: Boolean(cached) });

    if (!realtimeToken) return;

    const channel = subscribeToAdminCourses(instructorId, realtimeToken, () => {
      void refresh({ silent: true });
    });

    return () => {
      channel?.unsubscribe();
    };
  }, [authReady, instructorId, realtimeToken, refresh]);

  return { courses, loading, syncing, fromCache, error, refresh };
}
