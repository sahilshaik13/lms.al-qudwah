/** Normalize stored thumbnail URLs for display (trim, drop empty, fix Supabase trailing "?"). */
export function normalizeThumbnailUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim().replace(/\?$/, '');
  return trimmed || null;
}
