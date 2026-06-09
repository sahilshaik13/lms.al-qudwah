'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminAnalytics } from '@/lib/data-api';
import {
  loadAdminAnalytics,
  readAdminAnalyticsCacheEntry,
  subscribeToAdminAnalytics,
  ANALYTICS_WATCH_POLL_MS,
} from '@/lib/admin-analytics-cache';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { getStoredToken } from '@/lib/auth-session';
import { formatApiError } from '@/lib/format-api-error';

const emptyAnalytics: AdminAnalytics = {
  total_courses: 0,
  total_students: 0,
  total_revenue: 0,
};

export function useAdminAnalytics(instructorId: string | undefined) {
  const authReady = useAuthReady();
  const [analytics, setAnalytics] = useState<AdminAnalytics>(emptyAnalytics);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!instructorId || !getStoredToken()) return;

      const silent = options?.silent ?? false;
      if (silent) {
        setSyncing(true);
      } else {
        setLoading(true);
      }

      try {
        const data = await loadAdminAnalytics(instructorId);
        setAnalytics(data);
        setFromCache(false);
        setError(null);
      } catch (err) {
        setError(formatApiError(err, 'Failed to load analytics'));
        if (process.env.NODE_ENV === 'development') {
          console.error('[admin-analytics] fetch failed', err);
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
      setAnalytics(emptyAnalytics);
      setLoading(false);
      return;
    }

    const cached = readAdminAnalyticsCacheEntry(instructorId);
    if (cached) {
      setAnalytics(cached.data);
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

    const channel = subscribeToAdminAnalytics(instructorId, token, () => {
      void refresh({ silent: true });
    });

    const poll = window.setInterval(() => {
      void refresh({ silent: true });
    }, ANALYTICS_WATCH_POLL_MS);

    return () => {
      channel?.unsubscribe();
      window.clearInterval(poll);
    };
  }, [authReady, instructorId, refresh]);

  return { analytics, loading, syncing, fromCache, error, refresh };
}
