import { RealtimeChannel } from '@supabase/supabase-js';
import { Enrollment } from './types';
import { getSupabaseBrowserClient, isSupabaseConfigured } from './supabase-browser';
import { getStudentEnrollments } from './data-api';

const CACHE_PREFIX = 'lms:enrollments:';
const CACHE_TTL_MS = 5 * 60 * 1000;

interface CachedPayload {
  data: Enrollment[];
  cachedAt: number;
}

type SupabaseEnrollmentRow = {
  id: string;
  student_id: string;
  course_id: string;
  enrollment_date: string;
  status: 'active' | 'completed';
  progress_percentage: number | null;
  last_lesson_id: string | null;
  last_watched_at: string | null;
  courses: Enrollment['courses'] | Enrollment['courses'][] | null;
};

function mapEnrollment(row: SupabaseEnrollmentRow): Enrollment {
  const course = Array.isArray(row.courses) ? row.courses[0] : row.courses;
  return {
    id: row.id,
    student_id: row.student_id,
    course_id: row.course_id,
    enrollment_date: row.enrollment_date,
    status: row.status,
    progress_percentage: row.progress_percentage ?? 0,
    last_lesson_id: row.last_lesson_id,
    last_watched_at: row.last_watched_at,
    courses: course ?? undefined,
  };
}

export function readEnrollmentsCache(userId: string): Enrollment[] | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${userId}`);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as CachedPayload;
    if (Date.now() - parsed.cachedAt > CACHE_TTL_MS) {
      return null;
    }

    return parsed.data;
  } catch {
    return null;
  }
}

export function writeEnrollmentsCache(userId: string, data: Enrollment[]): void {
  if (typeof window === 'undefined') return;

  const payload: CachedPayload = {
    data,
    cachedAt: Date.now(),
  };

  localStorage.setItem(`${CACHE_PREFIX}${userId}`, JSON.stringify(payload));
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
  accessToken: string
): Promise<Enrollment[]> {
  if (isSupabaseConfigured()) {
    try {
      const enrollments = await fetchEnrollmentsFromSupabase(userId, accessToken);
      writeEnrollmentsCache(userId, enrollments);
      return enrollments;
    } catch (error) {
      console.warn('[enrollments] Supabase fetch failed, falling back to API:', error);
    }
  }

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
    .subscribe();
}
