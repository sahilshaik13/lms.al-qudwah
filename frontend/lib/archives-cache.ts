import {
  getArchiveDetail,
  getArchives,
  getAdminStudents,
  type AdminStudentRow,
  type ArchiveDetail,
  type ArchiveRecord,
} from '@/lib/data-api';
import {
  DEFAULT_CACHE_TTL_MS,
  readLocalCache,
  removeLocalCache,
  removeLocalCacheByPrefix,
  writeLocalCache,
} from '@/lib/local-cache';

const ARCHIVES_LIST_PREFIX = 'lms:archives-list:';
const ARCHIVE_DETAIL_PREFIX = 'lms:archive-detail:';
const ACTIVE_STUDENTS_KEY = 'lms:admin-active-students';

export interface ArchivesListCache {
  items: ArchiveRecord[];
  total: number;
}

export interface AdminStudentsCache {
  items: AdminStudentRow[];
  total: number;
}

function archivesListKey(type: 'course' | 'student'): string {
  return `${ARCHIVES_LIST_PREFIX}${type}`;
}

function archiveDetailKey(archiveId: string): string {
  return `${ARCHIVE_DETAIL_PREFIX}${archiveId}`;
}

export function readArchivesListCacheEntry(type: 'course' | 'student') {
  return readLocalCache<ArchivesListCache>(archivesListKey(type), DEFAULT_CACHE_TTL_MS);
}

export function writeArchivesListCache(
  type: 'course' | 'student',
  data: ArchivesListCache
): void {
  writeLocalCache(archivesListKey(type), data);
}

export async function loadArchivesList(
  type: 'course' | 'student'
): Promise<ArchivesListCache> {
  const data = await getArchives(type);
  writeArchivesListCache(type, data);
  return data;
}

export function readArchiveDetailCacheEntry(archiveId: string) {
  return readLocalCache<ArchiveDetail>(
    archiveDetailKey(archiveId),
    DEFAULT_CACHE_TTL_MS
  );
}

export function writeArchiveDetailCache(archiveId: string, data: ArchiveDetail): void {
  writeLocalCache(archiveDetailKey(archiveId), data);
}

export async function loadArchiveDetail(archiveId: string): Promise<ArchiveDetail> {
  const data = await getArchiveDetail(archiveId);
  writeArchiveDetailCache(archiveId, data);
  return data;
}

export function readAdminStudentsCacheEntry() {
  return readLocalCache<AdminStudentsCache>(ACTIVE_STUDENTS_KEY, DEFAULT_CACHE_TTL_MS);
}

export function writeAdminStudentsCache(data: AdminStudentsCache): void {
  writeLocalCache(ACTIVE_STUDENTS_KEY, data);
}

export async function loadAdminStudents(): Promise<AdminStudentsCache> {
  const data = await getAdminStudents();
  writeAdminStudentsCache(data);
  return data;
}

/** Invalidate archive lists and/or detail after delete/archive mutations. */
export function invalidateArchivesCache(options?: {
  listType?: 'course' | 'student';
  archiveId?: string;
  activeStudents?: boolean;
}): void {
  if (options?.listType) {
    removeLocalCache(archivesListKey(options.listType));
  }
  if (options?.archiveId) {
    removeLocalCache(archiveDetailKey(options.archiveId));
  }
  if (options?.activeStudents) {
    removeLocalCache(ACTIVE_STUDENTS_KEY);
  }
  if (!options) {
    removeLocalCacheByPrefix(ARCHIVES_LIST_PREFIX);
    removeLocalCacheByPrefix(ARCHIVE_DETAIL_PREFIX);
    removeLocalCache(ACTIVE_STUDENTS_KEY);
  }
}
