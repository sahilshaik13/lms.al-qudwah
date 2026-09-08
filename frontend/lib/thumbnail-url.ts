/** Normalize stored thumbnail URLs for display (trim, drop empty, fix Supabase trailing "?"). */
export function normalizeThumbnailUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim().replace(/\?$/, '');
  return trimmed || null;
}

const COURSE_THUMBNAILS_BUCKET = 'course-thumbnails';
const COURSES_FOLDER = 'courses';

export function titleToThumbnailBasename(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Public URL for course-thumbnails/courses/{basename}.png */
export function getCourseThumbnailPublicUrl(title: string, extension = 'png'): string | null {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!baseUrl || !title.trim()) return null;

  const basename = titleToThumbnailBasename(title);
  if (!basename) return null;

  return `${baseUrl.replace(/\/$/, '')}/storage/v1/object/public/${COURSE_THUMBNAILS_BUCKET}/${COURSES_FOLDER}/${basename}.${extension}`;
}

/** Prefer stored thumbnail URL; fall back to title-based path in the public bucket. */
export function resolveCourseThumbnailUrl(
  title: string,
  storedUrl?: string | null,
): string | null {
  const normalized = normalizeThumbnailUrl(storedUrl);
  if (normalized) return normalized;
  return getCourseThumbnailPublicUrl(title);
}
