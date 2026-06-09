'use client';

import { useCallback, useEffect, useState } from 'react';
import { Enrollment } from '@/lib/types';
import {
  loadStudentEnrollments,
  readEnrollmentsCache,
  subscribeToEnrollments,
} from '@/lib/enrollments-supabase';
import { formatApiError } from '@/lib/format-api-error';

export function useStudentEnrollments(userId: string | undefined) {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;

    const token = localStorage.getItem('token');
    if (!token) {
      setError('Not authenticated');
      setLoading(false);
      return;
    }

    try {
      const data = await loadStudentEnrollments(userId, token);
      setEnrollments(data);
      setFromCache(false);
      setError(null);
    } catch (err) {
      setError(formatApiError(err, 'Failed to load enrollments'));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setEnrollments([]);
      setLoading(false);
      return;
    }

    const cached = readEnrollmentsCache(userId);
    if (cached) {
      setEnrollments(cached);
      setFromCache(true);
      setLoading(false);
    } else {
      setLoading(true);
    }

    refresh();

    const token = localStorage.getItem('token');
    if (!token) return;

    const channel = subscribeToEnrollments(userId, token, refresh);
    return () => {
      channel?.unsubscribe();
    };
  }, [userId, refresh]);

  return { enrollments, loading, fromCache, error, refresh };
}
