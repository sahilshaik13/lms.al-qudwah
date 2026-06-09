'use client';

import { useCallback, useEffect, useState } from 'react';
import { Course } from '@/lib/types';
import {
  loadAdminCourses,
  readAdminCoursesCacheEntry,
  subscribeToAdminCourses,
} from '@/lib/courses-supabase';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { getStoredToken } from '@/lib/auth-session';
import { formatApiError } from '@/lib/format-api-error';

export function useAdminCourses(instructorId: string | undefined) {
  const authReady = useAuthReady();
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!instructorId) return;

      const token = getStoredToken();
      if (!token) {
        if (!(options?.silent ?? false)) {
          setError('Not authenticated');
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
        const data = await loadAdminCourses(instructorId, token);
        setCourses(data);
        setFromCache(false);
        setError(null);
      } catch (err) {
        setError(formatApiError(err, 'Failed to load courses'));
        if (process.env.NODE_ENV === 'development') {
          console.error('[admin-courses] fetch failed', err);
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [instructorId]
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

    const token = getStoredToken();
    if (!token) return;

    const channel = subscribeToAdminCourses(instructorId, token, () => {
      void refresh({ silent: true });
    });

    return () => {
      channel?.unsubscribe();
    };
  }, [authReady, instructorId, refresh]);

  return { courses, loading, syncing, fromCache, error, refresh };
}
