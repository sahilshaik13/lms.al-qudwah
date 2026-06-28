import { RealtimeChannel } from '@supabase/supabase-js';
import { Enrollment } from './types';
import { getSupabaseBrowserClient } from './supabase-browser';
import { getStudentEnrollments } from './data-api';
import { resolveCourseThumbnailUrl } from './thumbnail-url';

import {
  DEFAULT_CACHE_TTL_MS,
  readLocalCache,
  removeLocalCache,
  writeLocalCache,
} from './local-cache';

const CACHE_PREFIX = 'lms:enrollments:';

type SupabaseEnrollmentRow = {
  id: string;
  student_id: string;
  course_id: string;
  enrollment_date: string;
  status: 'active' | 'completed';
  progress_percentage: number | null;
  last_lesson_id: string | null;
  last_lesson_title?: string | null;
  last_watched_at: string | null;
  courses: Enrollment['courses'] | Enrollment['courses'][] | null;
};

function mapEnrollment(row: SupabaseEnrollmentRow): Enrollment {
  const rawCourse = Array.isArray(row.courses) ? row.courses[0] : row.courses;
  const course = rawCourse
    ? {
        ...rawCourse,
        description: rawCourse.description ?? '',
        thumbnail_url: resolveCourseThumbnailUrl(rawCourse.title, rawCourse.thumbnail_url) ?? '',
      }
    : undefined;
  return {
    id: row.id,
    student_id: row.student_id,
    course_id: row.course_id,
    enrollment_date: row.enrollment_date,
    status: row.status,
    progress_percentage: row.progress_percentage ?? 0,
    last_lesson_id: row.last_lesson_id,
    last_lesson_title: row.last_lesson_title ?? undefined,
    last_watched_at: row.last_watched_at,
    courses: course,
  };
}

function enrollmentsCacheKey(userId: string): string {
  return `${CACHE_PREFIX}${userId}`;
}

export function readEnrollmentsCache(userId: string): Enrollment[] | null {
  const entry = readLocalCache<Enrollment[]>(
    enrollmentsCacheKey(userId),
    DEFAULT_CACHE_TTL_MS
  );
  if (!entry) return null;
  return entry.data;
}

export function invalidateEnrollmentsCache(userId: string): void {
  removeLocalCache(enrollmentsCacheKey(userId));
}

export function writeEnrollmentsCache(userId: string, data: Enrollment[]): void {
  writeLocalCache(enrollmentsCacheKey(userId), data);
}

export async function fetchEnrollmentsFromSupabase(
  userId: string,
  accessToken: string
): Promise<Enrollment[]> {
  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) {
    throw new Error('Supabase is not configured');
  }

  const { data, error } = await supabase
    .from('enrollments')
    .select(
      `
      id,
      student_id,
      course_id,
      enrollment_date,
      status,
      progress_percentage,
      last_lesson_id,
      last_watched_at,
      courses (
        id,
        title,
        description,
        instructor_id,
        price,
        is_subscription,
        thumbnail_url,
        status,
        created_at,
        updated_at
      )
    `
    )
    .eq('student_id', userId)
    .order('enrollment_date', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data as SupabaseEnrollmentRow[]).map(mapEnrollment);
}

export async function loadStudentEnrollments(
  userId: string,
  _accessToken: string
): Promise<Enrollment[]> {
  // Reads use the FastAPI backend (service-role DB). Direct Supabase joins on
  // enrollments↔courses can hit RLS recursion (42P17) on the users table.
  const enrollments = await getStudentEnrollments();
  writeEnrollmentsCache(userId, enrollments);
  return enrollments;
}

export function subscribeToEnrollments(
  userId: string,
  accessToken: string,
  onChange: () => void
): RealtimeChannel | null {
  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) return null;

  return supabase
    .channel(`enrollments:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'enrollments',
        filter: `student_id=eq.${userId}`,
      },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'progress' },
      () => onChange()
    )
    .subscribe();
}
