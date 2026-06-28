'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { MaterialIcon } from '@/components/lms/material-icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Course } from '@/lib/types';
import { searchCourses } from '@/lib/data-api';
import { resolveCourseThumbnailUrl } from '@/lib/thumbnail-url';
import { formatPriceDisplay, isFreePrice } from '@/lib/price';

const LEVEL_FILTERS = [
  { id: 'all', label: 'All levels' },
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
] as const;

const PRICE_FILTERS = [
  { id: 'all', label: 'Any price' },
  { id: 'free', label: 'Free' },
  { id: 'paid', label: 'Paid' },
] as const;

const SORT_OPTIONS = [
  { id: 'newest', label: 'Newest' },
  { id: 'title', label: 'Title A–Z' },
] as const;

type LevelFilter = (typeof LEVEL_FILTERS)[number]['id'];
type PriceFilter = (typeof PRICE_FILTERS)[number]['id'];
type SortOption = (typeof SORT_OPTIONS)[number]['id'];
import {
  CATALOG_FILTER_CATEGORIES,
  courseMatchesCategory,
  resolveCourseCategory,
} from '@/lib/course-categories';
import { STITCH_IMAGES } from '@/lib/stitch-assets';
import { ActionButton, NavActionButton } from '@/components/lms/action-button';
import { cn } from '@/lib/utils';

const PLACEHOLDER_IMAGES = [
  STITCH_IMAGES.coursePlaceholder1,
  STITCH_IMAGES.coursePlaceholder2,
];

export type CourseCatalogVariant = 'student' | 'admin';

interface CourseCatalogViewProps {
  variant: CourseCatalogVariant;
  courses: Course[];
  loading?: boolean;
  syncing?: boolean;
  error?: string | null;
  /** Student catalog: only published. Admin shows all statuses. */
  publishedOnly?: boolean;
  enrolledCourseIds?: Set<string>;
  onOpenCourse?: (courseId: string) => void;
}

interface CourseCatalogCardProps {
  course: Course;
  index: number;
  variant: CourseCatalogVariant;
  isEnrolled?: boolean;
  onOpenCourse?: (courseId: string) => void;
}

function CourseStatusBadge({ status }: { status: string }) {
  const isPublished = status === 'published';

  return (
    <span
      className={cn(
        'absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold capitalize leading-none shadow-sm backdrop-blur-sm',
        isPublished
          ? 'border border-emerald-400/30 bg-emerald-50/95 text-emerald-900'
          : 'border border-amber-400/30 bg-amber-50/95 text-amber-900'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'h-1.5 w-1.5 shrink-0 rounded-full',
          isPublished ? 'bg-emerald-500' : 'bg-amber-500'
        )}
      />
      {status}
    </span>
  );
}

function CourseCatalogCard({
  course,
  index,
  variant,
  isEnrolled = false,
  onOpenCourse,
}: CourseCatalogCardProps) {
  const thumbnailUrl = resolveCourseThumbnailUrl(course.title, course.thumbnail_url);
  const imgSrc = thumbnailUrl || PLACEHOLDER_IMAGES[index % PLACEHOLDER_IMAGES.length];
  const category = resolveCourseCategory(course);
  const priceLabel = isFreePrice(course.price)
    ? 'Free'
    : course.is_subscription
      ? `$${formatPriceDisplay(course.price)}/mo`
      : `$${formatPriceDisplay(course.price)}`;

  const detailHref =
    variant === 'admin' ? `/admin/courses/${course.id}/view` : `/courses/${course.id}`;
  const editHref = `/admin/courses/${course.id}`;

  const openCourse = () => {
    if (variant === 'student' && onOpenCourse) {
      onOpenCourse(course.id);
      return;
    }
  };

  const HeroWrapper = variant === 'student' && onOpenCourse ? 'button' : Link;
  const heroProps =
    variant === 'student' && onOpenCourse
      ? { type: 'button' as const, onClick: openCourse, className: 'block w-full text-left' }
      : { href: detailHref, className: 'block' };

  return (
    <article className="bg-[#0F0F0F] border border-[#262626] rounded-xl overflow-hidden flex flex-col bento-hover transition-all duration-300 relative group">
      <HeroWrapper {...(heroProps as any)}>
        <div className="relative h-36 sm:h-48 overflow-hidden">
          {thumbnailUrl ? (
            <img
              src={imgSrc}
              alt={course.title}
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
          ) : (
            <>
              <img
                src={imgSrc}
                alt={course.title}
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
            </>
          )}
          {category ? (
            <div className="absolute top-3 left-3 bg-surface-container-lowest/80 backdrop-blur-md border border-surface-variant rounded px-2 py-1 flex items-center gap-1">
              <span className="font-text-mono text-text-mono text-secondary uppercase text-[10px] leading-tight line-clamp-2 max-w-[10rem]">
                {category.label}
              </span>
            </div>
          ) : null}
          {variant === 'admin' && <CourseStatusBadge status={course.status} />}
          {variant === 'student' && isEnrolled && (
            <span className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/15 px-3 py-1.5 text-[11px] font-semibold text-primary backdrop-blur-sm">
              <MaterialIcon name="check_circle" size={14} />
              Enrolled
            </span>
          )}
        </div>
      </HeroWrapper>

      <div className="p-4 sm:p-padding-card flex flex-col flex-1">
        {variant === 'student' && onOpenCourse ? (
          <button type="button" onClick={openCourse} className="block w-full text-left">
            <div className="flex justify-between items-start mb-1 sm:mb-2">
              <h2 className="font-text-lg text-text-lg sm:font-text-xl sm:text-text-xl text-on-surface line-clamp-2 leading-tight">
                {course.title}
              </h2>
            </div>
          </button>
        ) : (
          <Link href={detailHref} className="block">
            <div className="flex justify-between items-start mb-1 sm:mb-2">
              <h2 className="font-text-lg text-text-lg sm:font-text-xl sm:text-text-xl text-on-surface line-clamp-2 leading-tight">
                {course.title}
              </h2>
            </div>
          </Link>
        )}

        {variant === 'student' ? (
          <div className="flex items-center gap-1.5 sm:gap-2 mb-3 sm:mb-4">
            <MaterialIcon name="sell" size={16} className="text-secondary sm:text-[18px]" filled />
            <span className="font-text-sm text-text-sm text-secondary font-medium">{priceLabel}</span>
            <span className="font-text-sm text-text-sm text-outline-variant">catalog</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 sm:gap-2 mb-3 sm:mb-4">
            <MaterialIcon name="video_library" size={16} className="text-secondary sm:text-[18px]" />
            <span className="font-text-sm text-text-sm text-secondary font-medium capitalize">
              {course.video_mode ?? 'single'}
            </span>
            <span className="font-text-sm text-text-sm text-outline-variant">·</span>
            <span className="font-text-sm text-text-sm text-outline-variant">{priceLabel}</span>
          </div>
        )}

        <div className="flex items-center gap-2 sm:gap-3 mt-auto mb-3 sm:mb-stack-md pt-3 sm:pt-4 border-t border-surface-variant">
          <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-surface-variant overflow-hidden flex items-center justify-center text-on-surface-variant font-bold text-[10px] sm:text-xs shrink-0">
            FH
          </div>
          <span className="font-text-sm text-text-sm text-on-surface-variant line-clamp-1">
            Faris al Hammadi
          </span>
        </div>

        {variant === 'student' ? (
          isEnrolled ? (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={openCourse}
                className="w-full py-2 sm:py-3 rounded-lg font-text-sm text-text-sm sm:font-text-base sm:text-text-base border border-primary/30 bg-primary/10 text-primary font-semibold transition-all duration-200 hover:bg-primary hover:text-black hover:border-primary active:scale-[0.98]"
              >
                Already enrolled
              </button>
              <NavActionButton
                href={`/dashboard/course/${course.id}`}
                label="Continue Learning"
                className="w-full py-2 sm:py-3 rounded-lg font-text-sm text-text-sm sm:font-text-base sm:text-text-base"
              />
            </div>
          ) : (
            <ActionButton
              onClick={openCourse}
              className="w-full py-2 sm:py-3 rounded-lg font-text-sm text-text-sm sm:font-text-base sm:text-text-base text-black hover:text-black"
            >
              Enroll Now
            </ActionButton>
          )
        ) : (
          <div className="flex flex-row gap-2">
            <NavActionButton
              href={detailHref}
              label="View"
              className="flex-1 py-2 sm:py-3 rounded-lg font-text-sm text-text-sm sm:font-text-base sm:text-text-base !text-black hover:!text-black text-center"
            />
            <NavActionButton
              href={editHref}
              label="Edit"
              variant="secondary"
              className="flex-1 py-2 sm:py-3 rounded-lg font-text-sm text-text-sm sm:font-text-base sm:text-text-base text-center"
            />
          </div>
        )}
      </div>
    </article>
  );
}

/** course_catalog_bilingual_premium — shared student + admin catalog */
export function CourseCatalogView({
  variant,
  courses,
  loading = false,
  syncing = false,
  error = null,
  publishedOnly = variant === 'student',
  enrolledCourseIds,
  onOpenCourse,
}: CourseCatalogViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<Course[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [activeCategory, setActiveCategory] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const baseCourses = useMemo(
    () => (publishedOnly ? courses.filter((c) => c.status === 'published') : courses),
    [courses, publishedOnly]
  );

  useEffect(() => {
    const term = searchTerm.trim();
    if (!term) {
      setSearchResults(null);
      setSearching(false);
      return;
    }

    if (variant === 'admin') {
      const lower = term.toLowerCase();
      setSearchResults(
        baseCourses.filter(
          (c) =>
            c.title.toLowerCase().includes(lower) ||
            (c.description ?? '').toLowerCase().includes(lower)
        )
      );
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = window.setTimeout(() => {
      searchCourses(term)
        .then(setSearchResults)
        .catch(() => setSearchResults([]))
        .finally(() => setSearching(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm, variant, baseCourses]);

  const searched = searchTerm.trim() ? (searchResults ?? []) : baseCourses;
  const filteredCourses = useMemo(() => {
    const filtered = searched.filter((course, index) => {
      if (!courseMatchesCategory(course, activeCategory)) return false;
      if (levelFilter !== 'all' && (course.level ?? 'beginner') !== levelFilter) {
        return false;
      }
      if (priceFilter === 'free' && !isFreePrice(course.price)) return false;
      if (priceFilter === 'paid' && isFreePrice(course.price)) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title);
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [searched, activeCategory, levelFilter, priceFilter, sortBy]);

  const heroTitle = variant === 'admin' ? 'Manage Your Catalog' : 'Expand Your Knowledge';

  const heroSubtitle =
    variant === 'admin'
      ? 'Create, publish, and curate premium Islamic education courses for your students.'
      : 'Explore our curated catalog of premium Islamic education courses taught by esteemed scholars.';

  return (
    <div className="max-w-7xl mx-auto w-full">
      <div className="mb-stack-lg relative overflow-hidden rounded-xl border border-surface-variant bg-surface-container-low min-h-[auto] py-4 sm:min-h-[280px] md:min-h-[300px] flex items-center px-3 sm:p-padding-card">
        <div className="absolute inset-0 z-0">
          <Image
            src={STITCH_IMAGES.catalogHero}
            alt="Islamic library"
            fill
            className="object-cover opacity-20"
            sizes="100vw"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-r from-background via-surface-container-low/80 to-transparent" />
        </div>
        <div className="relative z-10 max-w-2xl w-full">
          <h1 className="font-text-xl text-text-xl sm:font-text-3xl sm:text-text-3xl text-primary mb-1 sm:mb-stack-sm tracking-tight md:font-text-hero md:text-text-hero">
            {heroTitle}
          </h1>
          <p className="font-text-sm text-text-sm sm:font-text-base sm:text-text-base text-on-surface-variant mb-3 sm:mb-stack-md max-w-lg">
            {heroSubtitle}
          </p>
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-stack-sm w-full">
            <div className="relative flex-1">
              <MaterialIcon
                name="search"
                size={20}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-outline"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search courses... | ابحث عن دورات..."
                className={cn(
                  'w-full bg-surface-container border border-surface-variant rounded-lg pl-10 py-2 sm:py-3 font-text-sm text-text-sm sm:font-text-base sm:text-text-base text-on-surface placeholder:text-outline-variant focus:outline-none text-glow-focus transition-all',
                  variant === 'student' ? 'pr-[5.5rem] sm:pr-[6.5rem]' : 'pr-4'
                )}
              />
              {variant === 'student' && (
                <button
                  type="button"
                  onClick={() => setShowFilters((open) => !open)}
                  aria-expanded={showFilters}
                  className={cn(
                    'absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1 rounded-md px-2.5 py-1 sm:px-3 sm:py-1.5 font-text-xs text-text-xs sm:font-text-sm sm:text-text-sm transition-colors whitespace-nowrap',
                    showFilters
                      ? 'bg-primary/15 text-primary'
                      : 'bg-surface-variant/60 text-on-surface-variant hover:bg-surface-variant hover:text-on-surface'
                  )}
                >
                  <MaterialIcon name="tune" size={16} />
                  Filters
                </button>
              )}
            </div>
            {variant === 'admin' && (
              <Link
                href="/admin/create-course"
                className="bg-primary text-black hover:bg-primary-fixed-dim hover:text-black rounded-lg px-4 py-2 sm:px-6 sm:py-3 font-text-sm text-text-sm sm:font-text-base sm:text-text-base flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] whitespace-nowrap font-semibold w-full sm:w-auto"
              >
                <MaterialIcon name="add" size={20} />
                Create Course
              </Link>
            )}
          </div>
          {(syncing || searching) && (
            <p className="font-text-xs text-text-xs text-on-surface-variant mt-2">
              {searching ? 'Searching…' : 'Updating catalog…'}
            </p>
          )}
          {error && (
            <p className="font-text-xs text-text-xs text-error mt-2">{error}</p>
          )}
        </div>
      </div>

      {variant === 'student' && showFilters && (
        <div
          className="mb-3 sm:mb-stack-md rounded-xl border border-surface-variant bg-surface-container p-3 sm:p-4 grid gap-3 sm:gap-4 sm:grid-cols-3"
          data-testid="catalog-filters-panel"
        >
          <label className="flex flex-col gap-1.5 font-text-sm text-text-sm text-on-surface-variant">
            Level
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as LevelFilter)}
              className="rounded-lg border border-surface-variant bg-surface-container-low px-3 py-2 text-on-surface"
            >
              {LEVEL_FILTERS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 font-text-sm text-text-sm text-on-surface-variant">
            Price
            <select
              value={priceFilter}
              onChange={(e) => setPriceFilter(e.target.value as PriceFilter)}
              className="rounded-lg border border-surface-variant bg-surface-container-low px-3 py-2 text-on-surface"
            >
              {PRICE_FILTERS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 font-text-sm text-text-sm text-on-surface-variant">
            Sort
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="rounded-lg border border-surface-variant bg-surface-container-low px-3 py-2 text-on-surface"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="flex overflow-x-auto pb-2 sm:pb-4 mb-3 sm:mb-stack-md gap-2 sm:gap-3 hide-scrollbar">
        {CATALOG_FILTER_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setActiveCategory(cat.id)}
            className={cn(
              'text-xs sm:text-sm px-4 py-1.5 sm:px-5 sm:py-2 rounded-full whitespace-nowrap border transition-all duration-200 active:scale-[0.98]',
              activeCategory === cat.id
                ? 'bg-primary text-black border-primary font-medium'
                : 'bg-surface-container hover:bg-primary hover:text-black hover:border-primary text-on-surface border-surface-variant'
            )}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {(loading || searching) && filteredCourses.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-gutter-grid">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-72 sm:h-96 rounded-xl" />
          ))}
        </div>
      ) : filteredCourses.length === 0 ? (
        <div className="bg-surface-container border border-surface-variant rounded-xl p-12 text-center">
          <p className="font-text-base text-on-surface-variant mb-4">
            {variant === 'admin' ? 'No courses yet.' : 'No courses found'}
          </p>
          {variant === 'admin' && (
            <Link
              href="/admin/create-course"
              className="inline-flex bg-primary text-black hover:bg-primary-fixed-dim hover:text-black font-text-base font-semibold px-6 py-3 rounded-lg transition-all duration-200 active:scale-[0.98]"
            >
              Create your first course
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-gutter-grid">
          {filteredCourses.map((course, index) => (
            <CourseCatalogCard
              key={course.id}
              course={course}
              index={index}
              variant={variant}
              isEnrolled={enrolledCourseIds?.has(course.id)}
              onOpenCourse={onOpenCourse}
            />
          ))}
        </div>
      )}
    </div>
  );
}
