'use client';

import { useCallback, useEffect, useState } from 'react';
import { LessonAnalytics } from '@/lib/types';
import {
  ANALYTICS_WATCH_POLL_MS,
  loadLessonAnalytics,
  readLessonAnalyticsCacheEntry,
  subscribeToAnalyticsRealtime,
} from '@/lib/analytics-cache';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';
import { formatApiError } from '@/lib/format-api-error';

export function useLessonAnalytics(
  courseId: string | undefined,
  lessonId: string | undefined,
  instructorId?: string
) {
  const authReady = useAuthReady();
  const realtimeToken = useSupabaseRealtimeToken();
  const [analytics, setAnalytics] = useState<LessonAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!courseId || !lessonId || !authReady) return;

      const silent = options?.silent ?? false;
      if (silent) {
        setSyncing(true);
      } else {
        setLoading(true);
      }

      try {
        const analyticsResult = await loadLessonAnalytics(courseId, lessonId);
        setAnalytics(analyticsResult);
        setFromCache(false);
        setError(null);
      } catch (err) {
        setError(formatApiError(err, 'Failed to load lesson analytics'));
        if (!silent) setAnalytics(null);
        if (process.env.NODE_ENV === 'development') {
          console.error('[lesson-analytics] fetch failed', err);
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [authReady, courseId, lessonId]
  );

  useEffect(() => {
    if (!courseId || !lessonId) {
      setAnalytics(null);
      setLoading(false);
      return;
    }

    const cached = readLessonAnalyticsCacheEntry(courseId, lessonId);
    if (cached) {
      setAnalytics(cached.data);
      setFromCache(true);
      setLoading(false);
    } else {
      setAnalytics(null);
      setLoading(true);
    }

    if (!authReady) return;

    void refresh({ silent: Boolean(cached) });

    if (!realtimeToken) return;

    const channel = subscribeToAnalyticsRealtime(realtimeToken, () => {
      void refresh({ silent: true });
    }, {
      instructorId,
      lessonId,
      channelSuffix: `lesson:${courseId}:${lessonId}`,
    });

    const poll = window.setInterval(() => {
      void refresh({ silent: true });
    }, ANALYTICS_WATCH_POLL_MS);

    return () => {
      channel?.unsubscribe();
      window.clearInterval(poll);
    };
  }, [authReady, courseId, instructorId, lessonId, realtimeToken, refresh]);

  return {
    analytics,
    loading,
    syncing,
    fromCache,
    error,
    refresh,
  };
}
