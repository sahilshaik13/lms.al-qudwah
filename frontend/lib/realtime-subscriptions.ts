/**
 * Central Supabase Realtime subscription helpers.
 * Requires tables in supabase_realtime publication — see frontend/scripts/enable-realtime.sql
 */

import { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseBrowserClient } from './supabase-browser';

export function subscribeToNotifications(
  userId: string,
  accessToken: string,
  onChange: () => void
): RealtimeChannel | null {
  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) return null;

  return supabase
    .channel(`notifications:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`,
      },
      () => onChange()
    )
    .subscribe();
}

export function subscribeToEnrollmentProgress(
  enrollmentId: string,
  accessToken: string,
  onChange: () => void,
  /** Unique per subscriber — Supabase rejects duplicate channel names after subscribe() */
  scope = 'default'
): RealtimeChannel | null {
  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) return null;

  return supabase
    .channel(`progress:${enrollmentId}:${scope}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'progress',
        filter: `enrollment_id=eq.${enrollmentId}`,
      },
      () => onChange()
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'enrollments',
        filter: `id=eq.${enrollmentId}`,
      },
      () => onChange()
    )
    .subscribe();
}

export function subscribeToCertificates(
  userId: string,
  accessToken: string,
  onChange: () => void
): RealtimeChannel | null {
  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) return null;

  return supabase
    .channel(`certificates:${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'certificates',
        filter: `student_id=eq.${userId}`,
      },
      () => onChange()
    )
    .subscribe();
}

export function subscribeToLessonEngagement(
  lessonId: string,
  accessToken: string,
  onChange: () => void
): RealtimeChannel | null {
  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) return null;

  return supabase
    .channel(`engagement:${lessonId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'lesson_reactions',
        filter: `lesson_id=eq.${lessonId}`,
      },
      () => onChange()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'lesson_comments',
        filter: `lesson_id=eq.${lessonId}`,
      },
      () => onChange()
    )
    .subscribe();
}
