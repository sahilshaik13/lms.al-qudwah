'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnalyticsPeriod, TimeseriesResponse } from '@/lib/types';
import {
  ANALYTICS_WATCH_POLL_MS,
  loadTimeseries,
  readTimeseriesCacheEntry,
  subscribeToAnalyticsRealtime,
  TimeseriesScope,
} from '@/lib/analytics-cache';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';
import { ApiError } from '@/lib/auth-session';
import { formatApiError } from '@/lib/format-api-error';

export function useAnalyticsTimeseries(
  scope: TimeseriesScope,
  period: AnalyticsPeriod,
  instructorId?: string
) {
  const authReady = useAuthReady();
  const realtimeToken = useSupabaseRealtimeToken();
  const [data, setData] = useState<TimeseriesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scopeType = scope.type;
  const courseId = scope.type !== 'overall' ? scope.courseId : undefined;
  const lessonId = scope.type === 'lesson' ? scope.lessonId : undefined;

  const stableScope = useMemo((): TimeseriesScope => {
    if (scopeType === 'overall') return { type: 'overall' };
    if (scopeType === 'course' && courseId) return { type: 'course', courseId };
    if (scopeType === 'lesson' && courseId && lessonId) {
      return { type: 'lesson', courseId, lessonId };
    }
    return { type: 'overall' };
  }, [scopeType, courseId, lessonId]);

  const scopeKey = useMemo(() => {
    if (scopeType === 'overall') return 'overall';
    if (scopeType === 'course') return `course:${courseId}`;
    return `lesson:${courseId}:${lessonId}`;
  }, [scopeType, courseId, lessonId]);

  const refresh = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!authReady) {
        if (!(options?.silent ?? false)) {
          setLoading(false);
        }
        return;
      }
      if (scopeType === 'course' && !courseId) return;
      if (scopeType === 'lesson' && (!courseId || !lessonId)) return;

      const silent = options?.silent ?? false;
      if (silent) {
        setSyncing(true);
      } else {
        setLoading(true);
      }

      try {
        const result = await loadTimeseries(stableScope, period);
        setData(result);
        setFromCache(false);
        setError(null);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          return;
        }
        setError(formatApiError(err, 'Failed to load analytics'));
        if (!silent) setData(null);
        if (process.env.NODE_ENV === 'development') {
          console.error('[analytics-timeseries] fetch failed', err);
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [authReady, courseId, lessonId, period, scopeType, stableScope]
  );

  useEffect(() => {
    if (!authReady) return;
    if (scopeType === 'course' && !courseId) return;
    if (scopeType === 'lesson' && (!courseId || !lessonId)) return;

    const cached = readTimeseriesCacheEntry(stableScope, period);
    if (cached) {
      setData(cached.data);
      setFromCache(true);
      setLoading(false);
    } else {
      setLoading(true);
    }

    void refresh({ silent: Boolean(cached) });

    if (!realtimeToken) return;

    const channel = subscribeToAnalyticsRealtime(realtimeToken, () => {
      void refresh({ silent: true });
    }, {
      instructorId,
      lessonId,
      channelSuffix: `timeseries:${scopeKey}:${period}`,
    });

    const poll = window.setInterval(() => {
      void refresh({ silent: true });
    }, ANALYTICS_WATCH_POLL_MS);

    return () => {
      channel?.unsubscribe();
      window.clearInterval(poll);
    };
  }, [authReady, courseId, instructorId, lessonId, period, realtimeToken, refresh, scopeKey, scopeType, stableScope]);

  return { data, loading, syncing, fromCache, error, refresh };
}
