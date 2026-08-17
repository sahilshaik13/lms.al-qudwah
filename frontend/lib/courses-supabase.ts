import { RealtimeChannel } from '@supabase/supabase-js';
import { Course } from './types';
import { normalizePrice } from './price';
import { resolveCourseThumbnailUrl } from './thumbnail-url';
import {
  getSupabaseAnonClient,
  getSupabaseBrowserClient,
  hasSupabaseJwt,
  isSupabaseConfigured,
} from './supabase-browser';
import { getCourses, getInstructorCourses } from './data-api';
import {
  DEFAULT_CACHE_TTL_MS,
  readLocalCache,
  removeLocalCache,
  writeLocalCache,
  type CacheEntry,
} from './local-cache';

const PUBLIC_CACHE_KEY = 'lms:public-courses';
const PUBLIC_SESSION_CACHE_KEY = 'lms:public-courses:v1';
const ADMIN_CACHE_PREFIX = 'lms:admin-courses:';

type SupabaseCourseRow = {
  id: string;
  title: string;
  description: string | null;
  category?: string | null;
  level?: string | null;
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
    category: row.category ?? null,
    level: row.level ?? null,
    instructor_id: row.instructor_id,
    price: normalizePrice(row.price),
    is_subscription: row.is_subscription,
    thumbnail_url: resolveCourseThumbnailUrl(row.title, row.thumbnail_url) ?? '',
    status: row.status,
    video_mode: row.video_mode ?? 'single',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function readCoursesCache(key: string) {
  return readLocalCache<Course[]>(key, DEFAULT_CACHE_TTL_MS);
}

function readPublicCoursesSessionCache(): CacheEntry<Course[]> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(PUBLIC_SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<Course[]>;
    if (!parsed?.data || !Array.isArray(parsed.data) || typeof parsed.cachedAt !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writePublicCoursesSessionCache(data: Course[]): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(
      PUBLIC_SESSION_CACHE_KEY,
      JSON.stringify({ data, cachedAt: Date.now() } satisfies CacheEntry<Course[]>)
    );
  } catch {
    // Quota or private mode — memory cache still applies for in-tab navigation.
  }
}

export function readPublicCoursesCache(): Course[] | null {
  return readCoursesCache(PUBLIC_CACHE_KEY)?.data ?? null;
}

export function readPublicCoursesCacheEntry() {
  const memory = readCoursesCache(PUBLIC_CACHE_KEY);
  if (memory) return memory;
  const session = readPublicCoursesSessionCache();
  if (!session) return null;
  const stale = Date.now() - session.cachedAt > DEFAULT_CACHE_TTL_MS;
  return { data: session.data, stale };
}

export function writePublicCoursesCache(data: Course[]): void {
  writeLocalCache(PUBLIC_CACHE_KEY, data);
  writePublicCoursesSessionCache(data);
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
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(PUBLIC_SESSION_CACHE_KEY);
    } catch {
      // ignore
    }
  }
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
      'id, title, description, category, level, instructor_id, price, is_subscription, thumbnail_url, status, video_mode, created_at, updated_at'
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
      'id, title, description, category, level, instructor_id, price, is_subscription, thumbnail_url, status, video_mode, created_at, updated_at'
    )
    .eq('instructor_id', instructorId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data as SupabaseCourseRow[]).map(mapCourse);
}

export async function loadPublicCourses(_accessToken: string | null): Promise<Course[]> {
  // Always use the API — draft→published updates are not delivered via Supabase
  // postgres_changes when RLS only allows SELECT on published rows.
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

const CATALOG_BROADCAST_TOPIC = 'catalog:public';

export function subscribeToPublicCourses(
  accessToken: string | null,
  onChange: () => void
): RealtimeChannel | null {
  const supabase = hasSupabaseJwt(accessToken)
    ? getSupabaseBrowserClient(accessToken)
    : getSupabaseAnonClient();
  if (!supabase) return null;

  return supabase
    .channel('courses:public')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'courses', filter: 'status=eq.published' },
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

/** Subscribe to backend catalog broadcast (publish events). */
export function subscribeToCatalogBroadcast(onChange: () => void): RealtimeChannel | null {
  const supabase = getSupabaseAnonClient();
  if (!supabase) return null;

  return supabase
    .channel(CATALOG_BROADCAST_TOPIC, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'updated' }, () => onChange())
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
