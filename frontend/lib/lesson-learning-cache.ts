import { getLessonNotes, getLessonResources } from '@/lib/data-api';
import {
  DEFAULT_CACHE_TTL_MS,
  readLocalCache,
  removeLocalCache,
  removeLocalCacheByPrefix,
  writeLocalCache,
} from '@/lib/local-cache';
import type { LessonNotes, LessonResource } from '@/lib/types';

const NOTES_PREFIX = 'lms:lesson-notes:';
const RESOURCES_PREFIX = 'lms:lesson-resources:';

type LessonLearningScope = 'admin' | 'student';

function notesCacheKey(
  scope: LessonLearningScope,
  courseId: string,
  lessonId: string
): string {
  return `${NOTES_PREFIX}${scope}:${courseId}:${lessonId}`;
}

function resourcesCacheKey(
  scope: LessonLearningScope,
  courseId: string,
  lessonId: string
): string {
  return `${RESOURCES_PREFIX}${scope}:${courseId}:${lessonId}`;
}

function toScope(asAdmin: boolean): LessonLearningScope {
  return asAdmin ? 'admin' : 'student';
}

export function readLessonNotesCacheEntry(
  courseId: string,
  lessonId: string,
  asAdmin = false
) {
  return readLocalCache<LessonNotes>(
    notesCacheKey(toScope(asAdmin), courseId, lessonId),
    DEFAULT_CACHE_TTL_MS
  );
}

export function writeLessonNotesCache(
  courseId: string,
  lessonId: string,
  data: LessonNotes,
  asAdmin = false
): void {
  writeLocalCache(notesCacheKey(toScope(asAdmin), courseId, lessonId), data);
}

export function invalidateLessonNotesCache(courseId: string, lessonId?: string): void {
  if (lessonId) {
    removeLocalCache(notesCacheKey('admin', courseId, lessonId));
    removeLocalCache(notesCacheKey('student', courseId, lessonId));
    return;
  }
  removeLocalCacheByPrefix(`${NOTES_PREFIX}admin:${courseId}:`);
  removeLocalCacheByPrefix(`${NOTES_PREFIX}student:${courseId}:`);
}

export async function loadLessonNotes(
  courseId: string,
  lessonId: string,
  asAdmin = false
): Promise<LessonNotes> {
  const data = await getLessonNotes(courseId, lessonId, asAdmin);
  writeLessonNotesCache(courseId, lessonId, data, asAdmin);
  return data;
}

export function readLessonResourcesCacheEntry(
  courseId: string,
  lessonId: string,
  asAdmin = false
) {
  return readLocalCache<LessonResource[]>(
    resourcesCacheKey(toScope(asAdmin), courseId, lessonId),
    DEFAULT_CACHE_TTL_MS
  );
}

export function writeLessonResourcesCache(
  courseId: string,
  lessonId: string,
  data: LessonResource[],
  asAdmin = false
): void {
  writeLocalCache(resourcesCacheKey(toScope(asAdmin), courseId, lessonId), data);
}

export function invalidateLessonResourcesCache(courseId: string, lessonId?: string): void {
  if (lessonId) {
    removeLocalCache(resourcesCacheKey('admin', courseId, lessonId));
    removeLocalCache(resourcesCacheKey('student', courseId, lessonId));
    return;
  }
  removeLocalCacheByPrefix(`${RESOURCES_PREFIX}admin:${courseId}:`);
  removeLocalCacheByPrefix(`${RESOURCES_PREFIX}student:${courseId}:`);
}

export async function loadLessonResources(
  courseId: string,
  lessonId: string,
  asAdmin = false
): Promise<LessonResource[]> {
  const data = await getLessonResources(courseId, lessonId, asAdmin);
  writeLessonResourcesCache(courseId, lessonId, data, asAdmin);
  return data;
}
