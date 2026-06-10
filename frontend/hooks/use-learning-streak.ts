'use client';

import { useCallback, useEffect, useState } from 'react';
import { getLearningStreak } from '@/lib/data-api';
import type { LearningStreak } from '@/lib/types';
import { useAuthReady } from '@/hooks/use-auth-ready';

export function useLearningStreak() {
  const authReady = useAuthReady();
  const [streak, setStreak] = useState<LearningStreak | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!authReady) return;
    setLoading(true);
    try {
      const data = await getLearningStreak();
      setStreak(data);
    } catch {
      setStreak(null);
    } finally {
      setLoading(false);
    }
  }, [authReady]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { streak, loading, refresh };
}
