import type { CourseCurriculumDraft } from '@/lib/curriculum-draft';
import { emptyCurriculumDraft } from '@/lib/curriculum-draft';
import {
  deleteRemoteCreateCourseDraft,
  fetchRemoteCreateCourseDraft,
  getStreamAssetStatus,
  saveRemoteCreateCourseDraft,
} from '@/lib/data-api';

export interface CreateCourseDraft {
  title: string;
  description: string;
  price: string;
  category: string;
  level: string;
  enrollmentType: 'free' | 'paid';
  step: 1 | 2 | 3;
  publishImmediately: boolean;
  showOnWebsite: boolean;
  curriculum: CourseCurriculumDraft;
  thumbnailUrl?: string | null;
  thumbnailDataUrl?: string | null;
  thumbnailFilename?: string | null;
  thumbnailMimeType?: string | null;
  savedAt: number;
}

const STORAGE_PREFIX = 'lms:create-course-draft:';
const memoryFallback = new Map<string, CreateCourseDraft>();

function storageKey(userId: string) {
  return `${STORAGE_PREFIX}${userId}`;
}

function isValidDraft(draft: CreateCourseDraft | null | undefined): draft is CreateCourseDraft {
  return Boolean(draft?.curriculum?.modules);
}

function readLocalDraft(userId: string): CreateCourseDraft | null {
  if (typeof window === 'undefined') {
    return memoryFallback.get(userId) ?? null;
  }

  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw) as CreateCourseDraft;
      if (isValidDraft(parsed)) return parsed;
    }
  } catch {
    // ignore
  }

  const mem = memoryFallback.get(userId);
  return isValidDraft(mem) ? mem : null;
}

function writeLocalDraft(userId: string, draft: CreateCourseDraft): void {
  memoryFallback.set(userId, draft);
  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(draft));
  } catch {
    // Quota exceeded — memory fallback still holds latest draft this session
  }
}

function clearLocalDraft(userId: string): void {
  memoryFallback.delete(userId);
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(storageKey(userId));
  } catch {
    // ignore
  }
}

function pickNewerDraft(
  remote: CreateCourseDraft | null,
  local: CreateCourseDraft | null
): CreateCourseDraft | null {
  if (!remote && !local) return null;
  if (!remote) return local;
  if (!local) return remote;
  return (remote.savedAt ?? 0) >= (local.savedAt ?? 0) ? remote : local;
}

/** Load draft from Redis (primary) with localStorage fallback. */
export async function loadCreateCourseDraft(userId: string): Promise<CreateCourseDraft | null> {
  const local = readLocalDraft(userId);

  try {
    const remote = (await fetchRemoteCreateCourseDraft()) as CreateCourseDraft | null;
    const chosen = pickNewerDraft(isValidDraft(remote) ? remote : null, local);
    if (chosen) {
      writeLocalDraft(userId, chosen);
      return chosen;
    }
  } catch {
    // Redis unavailable or network error — use local copy
  }

  return local;
}

/** Persist draft to Redis and localStorage. */
export async function persistCreateCourseDraft(
  userId: string,
  draft: CreateCourseDraft
): Promise<void> {
  const payload: CreateCourseDraft = {
    ...draft,
    savedAt: draft.savedAt || Date.now(),
  };
  writeLocalDraft(userId, payload);

  try {
    await saveRemoteCreateCourseDraft(payload as any);
  } catch {
    // Local copy remains; Redis may be offline
  }
}

/** Clear draft from Redis and localStorage. */
export async function clearCreateCourseDraft(userId: string): Promise<void> {
  clearLocalDraft(userId);
  try {
    await deleteRemoteCreateCourseDraft();
  } catch {
    // ignore
  }
}

/** @deprecated Use loadCreateCourseDraft — sync read from local cache only */
export function readCreateCourseDraft(userId: string): CreateCourseDraft | null {
  return readLocalDraft(userId);
}

/** @deprecated Use persistCreateCourseDraft */
export function writeCreateCourseDraft(userId: string, draft: CreateCourseDraft): void {
  writeLocalDraft(userId, draft);
  void saveRemoteCreateCourseDraft({ ...draft, savedAt: draft.savedAt || Date.now() } as any).catch(
    () => undefined
  );
}

/** Read image file as a data URL for draft persistence. */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

/** Restore a File from a persisted data URL (for submit after refresh). */
export function dataUrlToFile(
  dataUrl: string,
  filename: string,
  mimeType?: string | null
): File {
  const [header, base64] = dataUrl.split(',');
  const mime =
    mimeType || header.match(/data:([^;]+)/)?.[1] || 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename || 'thumbnail.jpg', { type: mime });
}

export async function refreshDraftVideoStatuses(
  curriculum: CourseCurriculumDraft
): Promise<CourseCurriculumDraft> {
  const modules = await Promise.all(
    curriculum.modules.map(async (module) => {
      const lessons = await Promise.all(
        module.lessons.map(async (lesson) => {
          if (!lesson.video_asset_id) return lesson;
          const status = await getStreamAssetStatus(lesson.video_asset_id);
          if (!status) {
            return {
              ...lesson,
              video_asset_id: undefined,
              video_status: 'pending_upload' as const,
              upload_progress: 0,
              upload_filename: undefined,
              upload_filesize: undefined,
            };
          }
          return {
            ...lesson,
            video_status: status.status,
            video_duration_seconds: status.duration_seconds ?? lesson.video_duration_seconds,
            video_max_height: status.max_height ?? lesson.video_max_height,
            playback_hls_url: status.playback_hls_url || lesson.playback_hls_url,
            upload_progress: status.status === 'ready' ? 100 : lesson.upload_progress ?? 0,
          };
        })
      );
      return { ...module, lessons };
    })
  );
  return { modules };
}

export { emptyCurriculumDraft };
