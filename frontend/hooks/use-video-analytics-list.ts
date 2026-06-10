'use client';

import { useCallback, useEffect, useState } from 'react';
import { VideoAnalyticsSummary } from '@/lib/types';
import {
  ANALYTICS_WATCH_POLL_MS,
  loadVideoAnalyticsList,
  readVideoAnalyticsListCacheEntry,
  subscribeToAnalyticsRealtime,
} from '@/lib/analytics-cache';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';
import { formatApiError } from '@/lib/format-api-error';

export function useVideoAnalyticsList(instructorId: string | undefined) {
  const authReady = useAuthReady();
  const realtimeToken = useSupabaseRealtimeToken();
  const [videos, setVideos] = useState<VideoAnalyticsSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!instructorId || !authReady) return;

      const silent = options?.silent ?? false;
      if (silent) {
        setSyncing(true);
      } else {
        setLoading(true);
      }

      try {
        const result = await loadVideoAnalyticsList(instructorId);
        setVideos(result.videos);
        setFromCache(false);
        setError(null);
      } catch (err) {
        setError(formatApiError(err, 'Failed to load video analytics'));
        if (!silent) setVideos([]);
        if (process.env.NODE_ENV === 'development') {
          console.error('[video-analytics-list] fetch failed', err);
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [authReady, instructorId]
  );

  useEffect(() => {
    if (!instructorId) {
      setVideos([]);
      setLoading(false);
      return;
    }

    const cached = readVideoAnalyticsListCacheEntry(instructorId);
    if (cached) {
      setVideos(cached.data.videos);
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

    const channel = subscribeToAnalyticsRealtime(realtimeToken, () => {
      void refresh({ silent: true });
    }, {
      instructorId,
      channelSuffix: `videos:${instructorId}`,
    });

    const poll = window.setInterval(() => {
      void refresh({ silent: true });
    }, ANALYTICS_WATCH_POLL_MS);

    return () => {
      channel?.unsubscribe();
      window.clearInterval(poll);
    };
  }, [authReady, instructorId, realtimeToken, refresh]);

  return { videos, loading, syncing, fromCache, error, refresh };
}
