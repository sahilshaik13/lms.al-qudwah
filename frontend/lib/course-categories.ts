/** Shared with create-course Academic Category dropdown */
export const COURSE_CATEGORIES = [
  { value: 'quran', label: 'Quranic Studies (Tafsir & Tajweed)' },
  { value: 'fiqh', label: 'Islamic Jurisprudence (Fiqh)' },
  { value: 'arabic', label: 'Arabic Language' },
  { value: 'aqeedah', label: 'Theology (Aqeedah)' },
  { value: 'seerah', label: 'Seerah & History' },
] as const;

export type CourseCategoryValue = (typeof COURSE_CATEGORIES)[number]['value'];

export const CATALOG_FILTER_CATEGORIES = [
  { id: 'all', label: 'All Courses' },
  ...COURSE_CATEGORIES.map((c) => ({ id: c.value, label: c.label })),
] as const;

export const CATEGORY_KEYWORDS: Record<CourseCategoryValue, string[]> = {
  quran: ['quran', 'tajweed', 'tafsir', 'قرآن', 'تجويد'],
  fiqh: ['fiqh', 'jurisprudence', 'فقه', 'معاملات'],
  arabic: ['arabic', 'language', 'لغة', 'عربية'],
  aqeedah: ['aqeedah', 'aqidah', 'theology', 'عقيدة', 'creed'],
  seerah: ['seerah', 'history', 'prophet', 'سيرة', 'نبوية'],
};

export function normalizeCourseCategory(
  category: string | null | undefined
): string | undefined {
  const trimmed = category?.trim();
  return trimmed || undefined;
}

export function categoryLabel(value: string | null | undefined): string {
  if (!value) return '';
  return COURSE_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

export function resolveCourseCategory(
  course: { title: string; description?: string | null; category?: string | null }
): { id: string; label: string } | null {
  const stored = course.category?.trim();
  if (!stored) return null;

  return { id: stored, label: categoryLabel(stored) || stored };
}

export function courseMatchesCategory(
  course: { title: string; description?: string | null; category?: string | null },
  categoryId: string
): boolean {
  if (categoryId === 'all') return true;

  const stored = course.category?.trim();
  if (stored) return stored === categoryId;

  return false;
}
