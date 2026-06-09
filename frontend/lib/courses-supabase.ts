import { RealtimeChannel } from '@supabase/supabase-js';
import { Course } from './types';
import { normalizePrice } from './price';
import { getSupabaseBrowserClient, isSupabaseConfigured } from './supabase-browser';
import { getCourses, getInstructorCourses } from './data-api';
import {
  DEFAULT_CACHE_TTL_MS,
  readLocalCache,
  removeLocalCache,
  writeLocalCache,
} from './local-cache';

const PUBLIC_CACHE_KEY = 'lms:public-courses';
const ADMIN_CACHE_PREFIX = 'lms:admin-courses:';

type SupabaseCourseRow = {
  id: string;
  title: string;
  description: string | null;
  instructor_id: string;
  price: number | string | null;
  is_subscription: boolean;
  thumbnail_url: string | null;
  status: 'draft' | 'published';
  video_mode?: 'single' | 'playlist' | null;
  created_at: string;
  updated_at: string;
};

function mapCourse(row: SupabaseCourseRow): Course {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    instructor_id: row.instructor_id,
    price: normalizePrice(row.price),
    is_subscription: row.is_subscription,
    thumbnail_url: row.thumbnail_url ?? '',
    status: row.status,
    video_mode: row.video_mode ?? 'single',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function readCoursesCache(key: string) {
  return readLocalCache<Course[]>(key, DEFAULT_CACHE_TTL_MS);
}

export function readPublicCoursesCache(): Course[] | null {
  return readCoursesCache(PUBLIC_CACHE_KEY)?.data ?? null;
}

export function readPublicCoursesCacheEntry() {
  return readCoursesCache(PUBLIC_CACHE_KEY);
}

export function writePublicCoursesCache(data: Course[]): void {
  writeLocalCache(PUBLIC_CACHE_KEY, data);
}

export function readAdminCoursesCache(instructorId: string): Course[] | null {
  return readCoursesCache(`${ADMIN_CACHE_PREFIX}${instructorId}`)?.data ?? null;
}

export function readAdminCoursesCacheEntry(instructorId: string) {
  return readCoursesCache(`${ADMIN_CACHE_PREFIX}${instructorId}`);
}

export function writeAdminCoursesCache(instructorId: string, data: Course[]): void {
  writeLocalCache(`${ADMIN_CACHE_PREFIX}${instructorId}`, data);
}

export function invalidateAdminCoursesCache(instructorId: string): void {
  removeLocalCache(`${ADMIN_CACHE_PREFIX}${instructorId}`);
}

export function invalidatePublicCoursesCache(): void {
  removeLocalCache(PUBLIC_CACHE_KEY);
}

export async function fetchPublicCoursesFromSupabase(
  accessToken: string | null
): Promise<Course[]> {
  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) {
    throw new Error('Supabase is not configured');
  }

  const { data, error } = await supabase
    .from('courses')
    .select(
      'id, title, description, instructor_id, price, is_subscription, thumbnail_url, status, video_mode, created_at, updated_at'
    )
    .eq('status', 'published')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data as SupabaseCourseRow[]).map(mapCourse);
}

export async function fetchAdminCoursesFromSupabase(
  instructorId: string,
  accessToken: string
): Promise<Course[]> {
  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) {
    throw new Error('Supabase is not configured');
  }

  const { data, error } = await supabase
    .from('courses')
    .select(
      'id, title, description, instructor_id, price, is_subscription, thumbnail_url, status, video_mode, created_at, updated_at'
    )
    .eq('instructor_id', instructorId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data as SupabaseCourseRow[]).map(mapCourse);
}

export async function loadPublicCourses(accessToken: string | null): Promise<Course[]> {
  if (isSupabaseConfigured()) {
    try {
      const courses = await fetchPublicCoursesFromSupabase(accessToken);
      writePublicCoursesCache(courses);
      return courses;
    } catch (error) {
      console.warn('[courses] Supabase fetch failed, falling back to API:', error);
    }
  }

  const courses = await getCourses();
  writePublicCoursesCache(courses);
  return courses;
}

export async function loadAdminCourses(
  instructorId: string,
  _accessToken: string
): Promise<Course[]> {
  // Admin lists use the FastAPI backend (service role) — not direct Supabase reads.
  // Browser RLS on courses can recurse with enrollments (Postgres 42P17).
  const courses = await getInstructorCourses();
  writeAdminCoursesCache(instructorId, courses);
  return courses;
}

export function subscribeToPublicCourses(
  accessToken: string | null,
  onChange: () => void
): RealtimeChannel | null {
  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) return null;

  return supabase
    .channel('courses:public')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'courses' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'sections' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'lessons' },
      () => onChange()
    )
    .subscribe();
}

export function subscribeToAdminCourses(
  instructorId: string,
  accessToken: string,
  onChange: () => void
): RealtimeChannel | null {
  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) return null;

  return supabase
    .channel(`courses:admin:${instructorId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'courses',
        filter: `instructor_id=eq.${instructorId}`,
      },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'sections' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'lessons' },
      () => onChange()
    )
    .subscribe();
}

export function subscribeToCourseDetail(
  courseId: string,
  accessToken: string,
  onChange: () => void
): RealtimeChannel | null {
  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) return null;

  return supabase
    .channel(`course:${courseId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'courses',
        filter: `id=eq.${courseId}`,
      },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'sections', filter: `course_id=eq.${courseId}` },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'lessons' },
      () => onChange()
    )
    .subscribe();
}
