'use client';

import { useEffect, useRef, useState } from 'react';
import type { AdminAnalytics } from '@/lib/data-api';
import { getApiBaseUrl } from '@/lib/backend-health';
import { useAuthReady } from '@/hooks/use-auth-ready';

const emptyAnalytics: AdminAnalytics = {
  total_courses: 0,
  total_students: 0,
  total_revenue: 0,
};

export function useAnalyticsStream(instructorId: string | undefined, enabled = true) {
  const authReady = useAuthReady();
  const [analytics, setAnalytics] = useState<AdminAnalytics>(emptyAnalytics);
  const [connected, setConnected] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!enabled || !authReady || !instructorId) {
      setConnected(false);
      return;
    }

    const url = `${getApiBaseUrl()}/admin/analytics/stream`;
    const source = new EventSource(url, { withCredentials: true });
    sourceRef.current = source;

    source.onopen = () => setConnected(true);
    source.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as AdminAnalytics;
        setAnalytics(data);
      } catch {
        // ignore malformed frames
      }
    };
    source.onerror = () => {
      setConnected(false);
      source.close();
    };

    return () => {
      source.close();
      sourceRef.current = null;
      setConnected(false);
    };
  }, [authReady, enabled, instructorId]);

  return { analytics, connected };
}
