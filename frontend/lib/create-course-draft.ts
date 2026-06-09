import type { CourseContentDraft } from '@/components/course-video-editor';
import { getStreamAssetStatus } from '@/lib/data-api';

const DRAFT_PREFIX = 'lms:create-course-draft';

export interface CreateCourseDraft {
  title: string;
  description: string;
  price: string;
  content: CourseContentDraft;
  savedAt: number;
}

function draftKey(userId: string): string {
  return `${DRAFT_PREFIX}:${userId}`;
}

export function readCreateCourseDraft(userId: string): CreateCourseDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(draftKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CreateCourseDraft;
    if (!parsed?.content?.lessons) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCreateCourseDraft(userId: string, draft: CreateCourseDraft): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(draftKey(userId), JSON.stringify(draft));
  } catch {
    // Quota exceeded or private mode — ignore
  }
}

export function clearCreateCourseDraft(userId: string): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(draftKey(userId));
}

/** Reconcile Bunny asset status after reload (uploads survive refresh via asset_id). */
export async function refreshDraftVideoStatuses(
  content: CourseContentDraft
): Promise<CourseContentDraft> {
  const lessons = await Promise.all(
    content.lessons.map(async (lesson) => {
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
        upload_progress: status.status === 'ready' ? 100 : lesson.upload_progress ?? 0,
      };
    })
  );
  return { ...content, lessons };
}
