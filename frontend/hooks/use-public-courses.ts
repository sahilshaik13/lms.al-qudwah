'use client';

import { useCallback, useEffect, useState } from 'react';
import { Course } from '@/lib/types';
import {
  loadPublicCourses,
  readPublicCoursesCacheEntry,
  subscribeToPublicCourses,
} from '@/lib/courses-supabase';
import { formatApiError } from '@/lib/format-api-error';

export function usePublicCourses() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    const silent = options?.silent ?? false;

    if (silent) {
      setSyncing(true);
    } else {
      setLoading(true);
    }

    try {
      const data = await loadPublicCourses(token);
      setCourses(data);
      setFromCache(false);
      setError(null);
    } catch (err) {
      setError(formatApiError(err, 'Failed to load courses'));
      if (process.env.NODE_ENV === 'development') {
        console.error('[public-courses] fetch failed', err);
      }
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    const cached = readPublicCoursesCacheEntry();
    if (cached) {
      setCourses(cached.data);
      setFromCache(true);
      setLoading(false);
    } else {
      setLoading(true);
    }

    void refresh({ silent: Boolean(cached) });

    const token = localStorage.getItem('token');
    const channel = subscribeToPublicCourses(token, () => {
      void refresh({ silent: true });
    });

    return () => {
      channel?.unsubscribe();
    };
  }, [refresh]);

  return { courses, loading, syncing, fromCache, error, refresh };
}
