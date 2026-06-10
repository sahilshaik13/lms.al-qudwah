'use client';

import { useCallback, useEffect, useState } from 'react';
import { Course } from '@/lib/types';
import {
  invalidatePublicCoursesCache,
  loadPublicCourses,
  readPublicCoursesCacheEntry,
  subscribeToCatalogBroadcast,
  subscribeToPublicCourses,
} from '@/lib/courses-supabase';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';
import { formatApiError } from '@/lib/format-api-error';
import { isSupabaseConfigured } from '@/lib/supabase-browser';

const CATALOG_POLL_MS = 30_000;

export function usePublicCourses() {
  const realtimeToken = useSupabaseRealtimeToken();
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;

    if (silent) {
      setSyncing(true);
    } else {
      setLoading(true);
    }

    try {
      if (silent) {
        invalidatePublicCoursesCache();
      }
      const data = await loadPublicCourses(realtimeToken);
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
  }, [realtimeToken]);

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

    if (!isSupabaseConfigured()) return;

    const onRealtimeChange = () => {
      void refresh({ silent: true });
    };

    const postgresChannel = subscribeToPublicCourses(realtimeToken, onRealtimeChange);
    const broadcastChannel = subscribeToCatalogBroadcast(onRealtimeChange);

    const onFocus = () => {
      void refresh({ silent: true });
    };
    window.addEventListener('focus', onFocus);

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refresh({ silent: true });
      }
    }, CATALOG_POLL_MS);

    return () => {
      postgresChannel?.unsubscribe();
      broadcastChannel?.unsubscribe();
      window.removeEventListener('focus', onFocus);
      window.clearInterval(pollTimer);
    };
  }, [refresh, realtimeToken]);

  return { courses, loading, syncing, fromCache, error, refresh };
}
