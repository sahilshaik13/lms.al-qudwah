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

export function categoryLabel(value: string | null | undefined): string {
  if (!value) return '';
  return COURSE_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

export function resolveCourseCategory(
  course: { title: string; description?: string | null; category?: string | null },
  index: number
): { id: string; label: string } {
  const stored = course.category?.trim();
  if (stored) {
    return { id: stored, label: categoryLabel(stored) || stored };
  }

  const haystack = `${course.title} ${course.description ?? ''}`.toLowerCase();
  for (const cat of COURSE_CATEGORIES) {
    const keywords = CATEGORY_KEYWORDS[cat.value] ?? [];
    if (keywords.some((kw) => haystack.includes(kw.toLowerCase()))) {
      return { id: cat.value, label: cat.label };
    }
  }

  const fallback = COURSE_CATEGORIES[index % COURSE_CATEGORIES.length];
  return { id: fallback.value, label: fallback.label };
}

export function courseMatchesCategory(
  course: { title: string; description?: string | null; category?: string | null },
  categoryId: string,
  index: number
): boolean {
  if (categoryId === 'all') return true;
  if (course.category?.trim() === categoryId) return true;

  const haystack = `${course.title} ${course.description ?? ''}`.toLowerCase();
  const keywords = CATEGORY_KEYWORDS[categoryId as CourseCategoryValue] ?? [];
  if (keywords.some((kw) => haystack.includes(kw.toLowerCase()))) return true;

  return resolveCourseCategory(course, index).id === categoryId;
}
