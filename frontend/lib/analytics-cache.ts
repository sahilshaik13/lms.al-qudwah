import { RealtimeChannel } from '@supabase/supabase-js';
import {
  getCourseTimeseries,
  getLessonAnalytics,
  getLessonTimeseries,
  getOverallTimeseries,
  getVideoAnalyticsList,
} from './data-api';
import { getSupabaseBrowserClient, isSupabaseConfigured } from './supabase-browser';
import {
  DEFAULT_CACHE_TTL_MS,
  readLocalCache,
  removeLocalCache,
  removeLocalCacheByPrefix,
  writeLocalCache,
} from './local-cache';
import { AnalyticsPeriod, LessonAnalytics, TimeseriesResponse, VideoAnalyticsSummary } from './types';

/** Watch metrics live in Supabase Storage — poll silently in addition to Postgres realtime. */
export const ANALYTICS_WATCH_POLL_MS = 30_000;

const TIMESERIES_PREFIX = 'lms:analytics-timeseries:';
const VIDEO_LIST_PREFIX = 'lms:video-analytics-list:';
const LESSON_PREFIX = 'lms:lesson-analytics:';

export type TimeseriesScope =
  | { type: 'overall' }
  | { type: 'course'; courseId: string }
  | { type: 'lesson'; courseId: string; lessonId: string };

function timeseriesScopeKey(scope: TimeseriesScope): string {
  if (scope.type === 'overall') return 'overall';
  if (scope.type === 'course') return `course:${scope.courseId}`;
  return `lesson:${scope.courseId}:${scope.lessonId}`;
}

function timeseriesCacheKey(scope: TimeseriesScope, period: AnalyticsPeriod): string {
  return `${TIMESERIES_PREFIX}${timeseriesScopeKey(scope)}:${period}`;
}

export function readTimeseriesCacheEntry(scope: TimeseriesScope, period: AnalyticsPeriod) {
  return readLocalCache<TimeseriesResponse>(timeseriesCacheKey(scope, period), DEFAULT_CACHE_TTL_MS);
}

export function writeTimeseriesCache(
  scope: TimeseriesScope,
  period: AnalyticsPeriod,
  data: TimeseriesResponse
): void {
  writeLocalCache(timeseriesCacheKey(scope, period), data);
}

export function invalidateTimeseriesCache(scope?: TimeseriesScope): void {
  const prefix = scope
    ? `${TIMESERIES_PREFIX}${timeseriesScopeKey(scope)}`
    : TIMESERIES_PREFIX;
  removeLocalCacheByPrefix(prefix);
}

export async function loadTimeseries(
  scope: TimeseriesScope,
  period: AnalyticsPeriod
): Promise<TimeseriesResponse> {
  let data: TimeseriesResponse;
  if (scope.type === 'overall') {
    data = await getOverallTimeseries(period);
  } else if (scope.type === 'course') {
    data = await getCourseTimeseries(scope.courseId, period);
  } else {
    data = await getLessonTimeseries(scope.courseId, scope.lessonId, period);
  }
  writeTimeseriesCache(scope, period, data);
  return data;
}

export function readVideoAnalyticsListCacheEntry(instructorId: string) {
  return readLocalCache<{ videos: VideoAnalyticsSummary[] }>(
    `${VIDEO_LIST_PREFIX}${instructorId}`,
    DEFAULT_CACHE_TTL_MS
  );
}

export function writeVideoAnalyticsListCache(
  instructorId: string,
  data: { videos: VideoAnalyticsSummary[] }
): void {
  writeLocalCache(`${VIDEO_LIST_PREFIX}${instructorId}`, data);
}

export function invalidateVideoAnalyticsListCache(instructorId: string): void {
  removeLocalCache(`${VIDEO_LIST_PREFIX}${instructorId}`);
}

export async function loadVideoAnalyticsList(
  instructorId: string
): Promise<{ videos: VideoAnalyticsSummary[] }> {
  const data = await getVideoAnalyticsList();
  writeVideoAnalyticsListCache(instructorId, data);
  return data;
}

export function readLessonAnalyticsCacheEntry(courseId: string, lessonId: string) {
  return readLocalCache<LessonAnalytics>(
    `${LESSON_PREFIX}${courseId}:${lessonId}`,
    DEFAULT_CACHE_TTL_MS
  );
}

export function writeLessonAnalyticsCache(
  courseId: string,
  lessonId: string,
  data: LessonAnalytics
): void {
  writeLocalCache(`${LESSON_PREFIX}${courseId}:${lessonId}`, data);
}

export function invalidateLessonAnalyticsCache(courseId: string, lessonId?: string): void {
  if (lessonId) {
    removeLocalCache(`${LESSON_PREFIX}${courseId}:${lessonId}`);
    return;
  }

  removeLocalCacheByPrefix(`${LESSON_PREFIX}${courseId}:`);
}

export async function loadLessonAnalytics(
  courseId: string,
  lessonId: string
): Promise<LessonAnalytics> {
  const data = await getLessonAnalytics(courseId, lessonId);
  writeLessonAnalyticsCache(courseId, lessonId, data);
  return data;
}

interface AnalyticsRealtimeOptions {
  instructorId?: string;
  lessonId?: string;
  channelSuffix: string;
}

export function subscribeToAnalyticsRealtime(
  accessToken: string,
  onChange: () => void,
  options: AnalyticsRealtimeOptions
): RealtimeChannel | null {
  if (!isSupabaseConfigured()) return null;

  const supabase = getSupabaseBrowserClient(accessToken);
  if (!supabase) return null;

  let channel = supabase.channel(`analytics:${options.channelSuffix}`);

  if (options.instructorId) {
    channel = channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'courses',
        filter: `instructor_id=eq.${options.instructorId}`,
      },
      () => onChange()
    );
  }

  channel = channel
    .on('postgres_changes', { event: '*', schema: 'public', table: 'enrollments' }, () =>
      onChange()
    )
    .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => onChange());

  const lessonFilter = options.lessonId ? `lesson_id=eq.${options.lessonId}` : undefined;

  if (lessonFilter) {
    channel = channel
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'progress', filter: lessonFilter },
        () => onChange()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lesson_reactions', filter: lessonFilter },
        () => onChange()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lesson_comments', filter: lessonFilter },
        () => onChange()
      );
  } else {
    channel = channel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'progress' }, () =>
        onChange()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lesson_reactions' }, () =>
        onChange()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lesson_comments' }, () =>
        onChange()
      );
  }

  channel = channel
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'watch_events' }, () =>
      onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'lesson_watch_sessions' },
      () => onChange()
    )
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'quiz_attempts' }, () =>
      onChange()
    );

  return channel.subscribe();
}
