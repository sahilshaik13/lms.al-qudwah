'use client';

import { useCallback, useEffect, useState } from 'react';
import { RealtimeChannel } from '@supabase/supabase-js';
import { getLearningHeatmap, LearningHeatmapResponse } from '@/lib/data-api';
import { getSupabaseBrowserClient } from '@/lib/supabase-browser';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';
import { formatApiError } from '@/lib/format-api-error';

export function useLearningHeatmap(userId: string | undefined) {
  const authReady = useAuthReady();
  const realtimeToken = useSupabaseRealtimeToken();
  const [data, setData] = useState<LearningHeatmapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!userId || !authReady) return;
      const silent = options?.silent ?? false;
      if (!silent) setLoading(true);
      try {
        const result = await getLearningHeatmap();
        setData(result);
        setError(null);
      } catch (err) {
        setError(formatApiError(err, 'Failed to load learning activity'));
      } finally {
        setLoading(false);
      }
    },
    [userId, authReady]
  );

  useEffect(() => {
    if (!userId || !authReady) {
      setData(null);
      setLoading(false);
      return;
    }

    void refresh();

    if (!realtimeToken) return;

    const supabase = getSupabaseBrowserClient(realtimeToken);
    if (!supabase) return;

    let channel: RealtimeChannel | null = null;
    channel = supabase
      .channel(`learning-activity:${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'learning_activity',
          filter: `student_id=eq.${userId}`,
        },
        () => {
          void refresh({ silent: true });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'enrollments',
          filter: `student_id=eq.${userId}`,
        },
        () => {
          void refresh({ silent: true });
        }
      )
      .subscribe();

    return () => {
      channel?.unsubscribe();
    };
  }, [userId, authReady, realtimeToken, refresh]);

  return { data, loading, error, refresh };
}
