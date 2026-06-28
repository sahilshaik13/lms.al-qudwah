'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { MaterialIcon } from '@/components/lms/material-icon';
import { ActionButton } from '@/components/lms/action-button';
import { NavActionButton } from '@/components/lms/action-button';
import { VideoPlayer } from '@/components/video-player';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { Course, Lesson, Section } from '@/lib/types';
import { formatPriceDisplay, isFreePrice } from '@/lib/price';
import { resolveCourseThumbnailUrl } from '@/lib/thumbnail-url';
import { resolveCourseCategory } from '@/lib/course-categories';
import { STITCH_CATEGORIES, STITCH_IMAGES } from '@/lib/stitch-assets';
import { CourseReviewsPanel } from '@/components/lms/course-reviews-panel';
import { getAvailableCoupons, validateCoupon } from '@/lib/data-api';
import { useAuth } from '@/lib/auth-context';
import type { AvailableCouponOffer, CheckoutIntentResponse, CouponValidation } from '@/lib/types';
import { CourseEnrollmentCheckout } from '@/components/lms/course-enrollment-checkout';
import { cn } from '@/lib/utils';

const INSTRUCTOR_NAME = 'Faris al Hammadi';
const INSTRUCTOR_TITLE = 'Senior Instructor';

function formatLessonDuration(lesson: Lesson): string {
  if (lesson.video_duration_seconds && lesson.video_duration_seconds > 0) {
    const m = Math.floor(lesson.video_duration_seconds / 60);
    const s = lesson.video_duration_seconds % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }
  if (lesson.duration_minutes > 0) return `${lesson.duration_minutes} min`;
  return '';
}

function totalVideoSeconds(sections: Section[]): number {
  return sections
    .flatMap((s) => s.lessons ?? [])
    .reduce(
      (sum, lesson) =>
        sum +
        (lesson.video_duration_seconds ??
          (lesson.duration_minutes ? lesson.duration_minutes * 60 : 0)),
      0
    );
}

function formatVideoContentDuration(sections: Section[]): string {
  const seconds = totalVideoSeconds(sections);
  if (seconds <= 0) return '0 minutes';

  const hours = Math.floor(seconds / 3600);
  const remainder = seconds % 3600;
  const minutes =
    hours > 0 ? Math.round(remainder / 60) : Math.max(1, Math.ceil(seconds / 60));

  if (hours > 0 && minutes > 0) {
    return `${hours} hour${hours === 1 ? '' : 's'} ${minutes} minute${minutes === 1 ? '' : 's'}`;
  }
  if (hours > 0) {
    return `${hours} hour${hours === 1 ? '' : 's'}`;
  }
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

function categoryArabic(categoryId: string): string | null {
  return STITCH_CATEGORIES.find((c) => c.id === categoryId)?.ar ?? null;
}

function offerToValidation(offer: AvailableCouponOffer): CouponValidation {
  return {
    code: offer.code,
    discount_type: offer.discount_type,
    discount_val: offer.discount_val,
    original_price: offer.original_price,
    discount_amount: offer.discount_amount,
    final_price: offer.final_price,
    covers_full_price: offer.covers_full_price,
  };
}

function couponSuccessMessage(result: CouponValidation): string {
  return result.covers_full_price
    ? 'Coupon applied — enroll at no cost.'
    : `Coupon applied — pay $${formatPriceDisplay(result.final_price)} at checkout.`;
}

interface CourseEnrollmentViewProps {
  course: Course;
  courseId: string;
  isEnrolled: boolean;
  processing: boolean;
  checkingEnrollment: boolean;
  error: string;
  checkout?: CheckoutIntentResponse | null;
  onEnroll: (couponCode?: string) => void;
  onCheckoutCancel?: () => void;
  onPaymentSuccess?: (paymentIntentId: string) => void | Promise<void>;
  onPaymentError?: (message: string) => void;
  initialAvailableCoupons?: AvailableCouponOffer[];
}

export function CourseEnrollmentView({
  course,
  courseId,
  isEnrolled,
  processing,
  checkingEnrollment,
  error,
  checkout,
  onEnroll,
  onCheckoutCancel,
  onPaymentSuccess,
  onPaymentError,
  initialAvailableCoupons,
}: CourseEnrollmentViewProps) {
  const { isAuthenticated } = useAuth();
  const isGuest = !isAuthenticated;
  const isPaidCourse = !isFreePrice(course.price);
  const sections = course.sections ?? [];
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>(() => {
    const first = sections[0]?.id;
    return first ? { [first]: true } : {};
  });
  const [previewLesson, setPreviewLesson] = useState<{ id: string; title: string } | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [couponPreview, setCouponPreview] = useState<CouponValidation | null>(null);
  const [couponMessage, setCouponMessage] = useState('');
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [availableCoupons, setAvailableCoupons] = useState<AvailableCouponOffer[]>([]);
  const [loadingCoupons, setLoadingCoupons] = useState(false);
  const [couponsLoadError, setCouponsLoadError] = useState('');

  useEffect(() => {
    setCouponInput('');
    setCouponPreview(null);
    setCouponMessage('');
    setCouponsLoadError('');

    if (isEnrolled || isFreePrice(course.price)) {
      setAvailableCoupons([]);
      return;
    }

    const embedded = initialAvailableCoupons ?? course.available_coupons;
    if (embedded && embedded.length > 0) {
      setAvailableCoupons(embedded);
      setLoadingCoupons(false);
      return;
    }

    let cancelled = false;
    setLoadingCoupons(true);
    setAvailableCoupons([]);
    void getAvailableCoupons(courseId, { authenticated: isAuthenticated })
      .then((items) => {
        if (!cancelled) {
          setAvailableCoupons(items);
          setCouponsLoadError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setAvailableCoupons([]);
          setCouponsLoadError(
            err instanceof Error ? err.message : 'Could not load available coupons'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCoupons(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    courseId,
    course.price,
    course.available_coupons,
    initialAvailableCoupons,
    isEnrolled,
    isAuthenticated,
  ]);

  const totalLessons = useMemo(
    () => sections.reduce((sum, s) => sum + (s.lessons?.length ?? 0), 0),
    [sections]
  );
  const moduleCount = sections.length;
  const videoDuration = formatVideoContentDuration(sections);
  const hasQuizzes = sections.some((s) => s.has_quiz);
  const category = resolveCourseCategory(course);
  const categoryAr = category ? categoryArabic(category.id) : null;
  const thumbnailUrl = resolveCourseThumbnailUrl(course.title, course.thumbnail_url);
  const heroImage = thumbnailUrl || STITCH_IMAGES.enrollmentHero;

  const priceDisplay = isFreePrice(course.price)
    ? 'Free'
    : course.is_subscription
      ? `$${formatPriceDisplay(course.price)}/mo`
      : `$${formatPriceDisplay(course.price)}`;

  const displayPrice =
    couponPreview && !isFreePrice(course.price)
      ? couponPreview.covers_full_price
        ? 'Free'
        : `$${formatPriceDisplay(couponPreview.final_price)}`
      : priceDisplay;

  const applyCouponCode = useCallback(
    async (code: string, offer?: AvailableCouponOffer) => {
      const normalized = code.trim().toUpperCase();
      if (!normalized) return;

      setCouponInput(normalized);
      setValidatingCoupon(true);
      setCouponMessage('');

      try {
        if (isAuthenticated) {
          const result = await validateCoupon(courseId, normalized);
          setCouponPreview(result);
          setCouponMessage(couponSuccessMessage(result));
          return;
        }

        if (offer) {
          const result = offerToValidation(offer);
          setCouponPreview(result);
          setCouponMessage(`${couponSuccessMessage(result)} Sign in when you enroll.`);
          return;
        }

        setCouponPreview(null);
        setCouponMessage('Sign in to apply a coupon code.');
      } catch (err) {
        setCouponPreview(null);
        setCouponMessage(err instanceof Error ? err.message : 'Invalid coupon');
      } finally {
        setValidatingCoupon(false);
      }
    },
    [courseId, isAuthenticated]
  );

  const handleApplyCoupon = async () => {
    await applyCouponCode(couponInput);
  };

  const toggleModule = (sectionId: string) => {
    setExpandedModules((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  return (
    <>
      <div className="grid min-w-0 grid-cols-1 gap-gutter-grid lg:grid-cols-12">
        {/* Hero + error — always first */}
        <div className="flex flex-col gap-stack-lg lg:col-span-8 order-1">
          {/* Hero */}
          <section className="group relative overflow-hidden rounded-2xl border border-surface-variant bg-surface-container-low">
            <div className="relative aspect-video w-full">
              <div className="absolute inset-0 z-10 bg-gradient-to-t from-surface-container-lowest to-transparent" />
              <Image
                src={heroImage}
                alt={course.title}
                fill
                className="object-cover opacity-60 mix-blend-luminosity transition-opacity duration-700 group-hover:opacity-80"
                sizes="(max-width: 1024px) 100vw, 66vw"
                priority
              />
              <div className="absolute bottom-0 left-0 z-20 w-full p-4 sm:p-6 md:p-8">
                <div className="mb-4 flex flex-wrap gap-2">
                  {category ? (
                    <span className="rounded-full border border-secondary/20 bg-surface-variant/80 px-3 py-1 font-text-mono text-text-mono text-secondary backdrop-blur">
                      {category.label.split('(')[0].trim().toUpperCase()}
                    </span>
                  ) : null}
                  <span className="flex items-center gap-1 rounded-full border border-surface-variant bg-surface-variant/80 px-3 py-1 font-text-xs text-text-xs text-on-surface-variant backdrop-blur">
                    <MaterialIcon name="schedule" size={14} />
                    {moduleCount} Module{moduleCount === 1 ? '' : 's'} · {totalLessons} Lesson
                    {totalLessons === 1 ? '' : 's'}
                  </span>
                </div>
                <h1 className="mb-2 font-text-3xl text-text-3xl text-on-surface sm:font-text-4xl sm:text-text-4xl md:font-text-hero md:text-text-hero">
                  {course.title}
                </h1>
                {categoryAr ? (
                  <h2 className="mb-4 font-arabic text-2xl text-secondary/80">{categoryAr}</h2>
                ) : null}
                <p className="max-w-2xl text-base leading-relaxed text-on-surface-variant md:text-lg">
                  {course.description?.trim() ||
                    'A structured learning path with video lessons, resources, and assessments from esteemed scholars.'}
                </p>
              </div>
            </div>
          </section>

          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </div>

        {/* Enrollment/payment panel — second on mobile, sidebar on desktop */}
        <div className="relative min-w-0 lg:col-span-4 order-2 lg:order-3 lg:row-span-2">
          <div className="flex min-w-0 flex-col gap-6 overflow-hidden rounded-2xl border border-surface-variant bg-surface-container-low p-4 shadow-2xl shadow-black/50 sm:p-6 lg:sticky lg:top-24">
            <div className="flex min-w-0 flex-wrap items-end justify-between gap-3 border-b border-surface-variant pb-4 sm:pb-6">
              <div>
                <p className="mb-1 text-sm text-on-surface-variant">
                  {isFreePrice(course.price) ? 'No cost to enroll' : 'Course price'}
                </p>
                <h2 className="font-text-3xl text-text-3xl text-on-surface sm:font-text-4xl sm:text-text-4xl">{displayPrice}</h2>
                {couponPreview && !isFreePrice(course.price) ? (
                  <p className="text-xs text-on-surface-variant line-through mt-1">{priceDisplay}</p>
                ) : null}
              </div>
              <span
                className={cn(
                  'rounded border px-2 py-1 text-xs font-bold uppercase tracking-wider',
                  isEnrolled
                    ? 'border-primary/30 bg-primary/10 text-primary'
                    : 'border-secondary/20 bg-secondary-container/30 text-secondary'
                )}
              >
                {isEnrolled
                  ? 'Enrolled'
                  : course.status === 'published'
                    ? 'Enrollment Open'
                    : 'Draft'}
              </span>
            </div>

            <ul className="flex flex-col gap-4">
              <li className="flex items-center gap-3 text-sm text-on-surface-variant">
                <MaterialIcon name="videocam" size={20} className="text-secondary" />
                {videoDuration} of video content
              </li>
              <li className="flex items-center gap-3 text-sm text-on-surface-variant">
                <MaterialIcon name="menu_book" size={20} className="text-secondary" />
                {totalLessons} structured lesson{totalLessons === 1 ? '' : 's'}
              </li>
              {hasQuizzes ? (
                <li className="flex items-center gap-3 text-sm text-on-surface-variant">
                  <MaterialIcon name="quiz" size={20} className="text-secondary" />
                  Module quizzes with progress checks
                </li>
              ) : null}
              <li className="flex items-center gap-3 text-sm text-on-surface-variant">
                <MaterialIcon name="workspace_premium" size={20} className="text-secondary" />
                Certificate of completion
              </li>
              <li className="flex items-center gap-3 text-sm text-on-surface-variant">
                <MaterialIcon name="all_inclusive" size={20} className="text-secondary" />
                Lifetime access
              </li>
            </ul>

            {!isEnrolled && !isFreePrice(course.price) ? (
              <div className="min-w-0 space-y-3">
                {couponsLoadError ? (
                  <p className="text-xs text-destructive">{couponsLoadError}</p>
                ) : null}
                {loadingCoupons ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-surface-variant bg-surface-container px-3 py-1.5 text-xs font-medium text-on-surface-variant">
                    <MaterialIcon name="sell" size={14} className="text-secondary" />
                    Loading coupons…
                  </span>
                ) : availableCoupons.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          disabled={validatingCoupon}
                          className={cn(
                            'inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                            'border-secondary/30 bg-secondary/10 text-secondary hover:bg-secondary/15',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40'
                          )}
                        >
                          <MaterialIcon name="sell" size={16} className="shrink-0" />
                          <span className="truncate">Available coupons</span>
                          <span className="shrink-0 rounded-full bg-secondary/20 px-1.5 py-0.5 text-[10px] font-bold text-secondary">
                            {availableCoupons.length}
                          </span>
                          <MaterialIcon name="expand_more" size={16} className="shrink-0" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="start"
                        className="w-[min(100vw-2rem,20rem)] border-surface-variant bg-surface-container-low p-1.5"
                      >
                        <DropdownMenuLabel className="text-[10px] font-semibold uppercase tracking-wide text-on-surface-variant">
                          Select a coupon
                        </DropdownMenuLabel>
                        {availableCoupons.map((offer) => {
                          const isSelected = couponPreview?.code === offer.code;
                          return (
                            <DropdownMenuItem
                              key={offer.code}
                              disabled={validatingCoupon}
                              onClick={() => void applyCouponCode(offer.code, offer)}
                              className={cn(
                                'flex cursor-pointer flex-col items-start gap-0.5 rounded-md px-3 py-2.5',
                                isSelected && 'bg-primary/10 text-primary'
                              )}
                            >
                              <div className="flex w-full items-center justify-between gap-2">
                                <span className="font-mono text-sm font-semibold">{offer.code}</span>
                                {isSelected ? (
                                  <MaterialIcon name="check_circle" size={16} className="text-primary" />
                                ) : null}
                              </div>
                              <span className="text-xs text-on-surface-variant">
                                {offer.discount_label}
                                {offer.covers_full_price
                                  ? ' · Free enrollment'
                                  : ` · $${formatPriceDisplay(offer.final_price)}`}
                              </span>
                              {offer.first_enrollment_only ? (
                                <span className="text-[10px] font-semibold uppercase tracking-wide text-secondary">
                                  First enrollment only
                                </span>
                              ) : null}
                            </DropdownMenuItem>
                          );
                        })}
                      </DropdownMenuContent>
                    </DropdownMenu>

                    {couponPreview ? (
                      <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                        <MaterialIcon name="check_circle" size={14} className="shrink-0" />
                        <span className="truncate">{couponPreview.code} applied</span>
                      </span>
                    ) : null}
                  </div>
                ) : null}

                <div className="min-w-0 space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                    Coupon code
                  </label>
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(e.target.value.toUpperCase());
                        if (couponPreview && e.target.value.toUpperCase() !== couponPreview.code) {
                          setCouponPreview(null);
                          setCouponMessage('');
                        }
                      }}
                      placeholder="SAVE20"
                      className="min-w-0 w-full rounded-lg border border-surface-variant bg-surface-container-low px-3 py-2 text-sm text-on-surface"
                    />
                    <ActionButton
                      onClick={() => void handleApplyCoupon()}
                      loading={validatingCoupon}
                      loadingText="…"
                      className="h-10 shrink-0 px-3 text-sm whitespace-nowrap"
                    >
                      Apply
                    </ActionButton>
                  </div>
                  {couponMessage ? (
                    <p
                      className={cn(
                        'text-xs',
                        couponPreview ? 'text-primary' : 'text-on-surface-variant'
                      )}
                    >
                      {couponMessage}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {isEnrolled ? (
              <div className="flex flex-col gap-3">
                <span className="inline-flex items-center justify-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm font-semibold text-primary">
                  <MaterialIcon name="check_circle" size={18} />
                  Already enrolled
                </span>
                <NavActionButton
                  href={`/dashboard/course/${courseId}`}
                  label="Continue Learning"
                  className="w-full rounded-xl py-4 font-text-xl text-text-xl shadow-[0_0_15px_rgba(126,217,158,0.25)] transition-transform active:scale-95"
                />
              </div>
            ) : checkout?.client_secret ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-on-surface">
                  <span className="font-semibold text-primary">
                    Total due: ${formatPriceDisplay(checkout.final_price)}
                  </span>
                  {checkout.discount_amount > 0 ? (
                    <span className="mt-1 block text-xs text-on-surface-variant line-through">
                      ${formatPriceDisplay(checkout.original_price)}
                    </span>
                  ) : null}
                </div>
                <CourseEnrollmentCheckout
                  clientSecret={checkout.client_secret}
                  amount={checkout.final_price}
                  onSuccess={(id) => void onPaymentSuccess?.(id)}
                  onCancel={() => onCheckoutCancel?.()}
                  onError={(msg) => onPaymentError?.(msg)}
                />
              </div>
            ) : (
              <ActionButton
                onClick={() =>
                  onEnroll(couponPreview?.code ?? (couponInput.trim() || undefined))
                }
                loading={processing || checkingEnrollment}
                loadingText={checkingEnrollment ? 'Checking…' : 'Enrolling…'}
                className="w-full rounded-xl py-4 font-text-xl text-text-xl shadow-[0_0_15px_rgba(126,217,158,0.25)] transition-transform active:scale-95 text-black hover:text-black"
              >
                {isGuest
                  ? isPaidCourse
                    ? 'Sign in to Purchase'
                    : 'Sign up to Enroll Free'
                  : isPaidCourse
                    ? 'Continue to Payment'
                    : 'Enroll Now'}
                <MaterialIcon name="arrow_forward" size={22} />
              </ActionButton>
            )}

            {isGuest && isPaidCourse ? (
              <p className="mt-2 text-center text-xs text-on-surface-variant">
                Browse as a guest — sign in or create an account to complete your purchase.
              </p>
            ) : isFreePrice(course.price) ? (
              <p className="mt-2 text-center text-xs text-on-surface-variant">
                Free enrollment — start learning immediately after signing up.
              </p>
            ) : checkout ? null : couponPreview && !couponPreview.covers_full_price ? (
              <p className="mt-2 text-center text-xs text-on-surface-variant">
                Coupon applied — you will pay the discounted price at checkout.
              </p>
            ) : (
              <p className="mt-2 text-center text-xs text-on-surface-variant">
                Secure checkout powered by Stripe. 100% off coupons enroll instantly.
              </p>
            )}

          </div>
        </div>

        {/* Curriculum + Instructor + Reviews — third on mobile, second on desktop */}
        <div className="flex flex-col gap-stack-lg lg:col-span-8 order-3 lg:order-2">
          {/* Curriculum */}
          <section className="flex flex-col gap-stack-md">
            <div className="flex flex-col gap-2 border-b border-surface-variant pb-4 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="font-text-2xl text-text-2xl text-on-surface">Curriculum</h3>
              <span className="text-sm text-on-surface-variant">
                {moduleCount} Module{moduleCount === 1 ? '' : 's'} · {totalLessons} Lesson
                {totalLessons === 1 ? '' : 's'}
              </span>
            </div>

            <div className="flex flex-col gap-4">
              {sections.map((section, sectionIndex) => {
                const expanded = expandedModules[section.id] ?? false;
                const sectionTitle = section.title?.trim() || `Module ${sectionIndex + 1}`;
                const lessons = section.lessons ?? [];

                return (
                  <div
                    key={section.id}
                    className="overflow-hidden rounded-xl border border-surface-variant bg-surface-container-low"
                  >
                    <button
                      type="button"
                      onClick={() => toggleModule(section.id)}
                      className="group flex w-full items-center justify-between p-4 text-left transition-colors hover:bg-surface-variant/50 sm:p-6"
                    >
                      <div className="flex items-center gap-4">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-variant text-on-surface-variant transition-colors group-hover:text-primary">
                          <span className="font-text-mono text-lg">
                            {String(sectionIndex + 1).padStart(2, '0')}
                          </span>
                        </div>
                        <div>
                          <h4 className="font-text-xl text-text-xl text-on-surface">{sectionTitle}</h4>
                          <p className="mt-1 text-sm text-on-surface-variant">
                            {lessons.length} lesson{lessons.length === 1 ? '' : 's'}
                            {section.has_quiz ? ' · Module quiz' : ''}
                          </p>
                        </div>
                      </div>
                      <MaterialIcon
                        name="expand_more"
                        size={24}
                        className={cn(
                          'text-on-surface-variant transition-transform',
                          expanded && 'rotate-180'
                        )}
                      />
                    </button>

                    {expanded && lessons.length > 0 && (
                      <div className="border-t border-surface-variant bg-surface-container-lowest/50 p-4">
                        <ul className="flex flex-col gap-2">
                          {lessons.map((lesson) => {
                            const duration = formatLessonDuration(lesson);
                            const isVideo = lesson.has_video || lesson.video_asset_id;
                            return (
                              <li
                                key={lesson.id}
                                className="group flex cursor-default items-center justify-between rounded-lg p-3 transition-colors hover:bg-surface-variant/50"
                              >
                                <div className="flex min-w-0 items-center gap-3">
                                  <MaterialIcon
                                    name={isVideo ? 'play_circle' : 'description'}
                                    size={20}
                                    className={cn(
                                      'shrink-0',
                                      lesson.is_preview ? 'text-primary' : 'text-on-surface-variant'
                                    )}
                                  />
                                  <span className="truncate text-sm text-on-surface transition-colors group-hover:text-primary">
                                    {lesson.title}
                                  </span>
                                  {lesson.is_preview && isVideo ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPreviewLesson({ id: lesson.id, title: lesson.title })
                                      }
                                      className="shrink-0 rounded border border-primary/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary hover:bg-primary/10"
                                      data-testid={`preview-lesson-${lesson.id}`}
                                    >
                                      Preview
                                    </button>
                                  ) : null}
                                </div>
                                {duration ? (
                                  <span className="ml-2 shrink-0 font-text-mono text-xs text-on-surface-variant">
                                    {duration}
                                  </span>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Instructor */}
          <section className="flex flex-col items-start gap-6 rounded-2xl border border-surface-variant bg-surface-container-low p-6 md:flex-row md:p-8">
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-full border-2 border-surface-variant bg-surface-container">
              <Image
                src={STITCH_IMAGES.instructorPortrait}
                alt={INSTRUCTOR_NAME}
                fill
                className="object-cover object-top scale-[2.2] translate-y-[18%]"
                sizes="96px"
              />
            </div>
            <div>
              <h3 className="mb-1 font-text-2xl text-text-2xl text-on-surface">{INSTRUCTOR_NAME}</h3>
              <p className="mb-4 font-text-sm text-text-sm text-secondary">{INSTRUCTOR_TITLE}</p>
              <p className="mb-4 text-sm leading-relaxed text-on-surface-variant">
                Structured instruction designed to bridge classical scholarship with accessible,
                modern learning — guiding students through this course with clarity and depth.
              </p>
            </div>
          </section>

        </div>
      </div>

      <Dialog open={!!previewLesson} onOpenChange={(open) => !open && setPreviewLesson(null)}>
        <DialogContent className="max-w-3xl overflow-hidden border-surface-variant bg-surface-container-low p-0">
          <DialogHeader className="px-6 pt-6">
            <DialogTitle data-testid="preview-dialog-title">
              Preview: {previewLesson?.title}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Preview lesson video before enrolling.
            </DialogDescription>
          </DialogHeader>
          <div className="aspect-video w-full bg-black">
            {previewLesson ? (
              <VideoPlayer
                courseId={courseId}
                lessonId={previewLesson.id}
                title={previewLesson.title}
                embedPath={`/courses/public/${courseId}/lessons/${previewLesson.id}/preview-embed`}
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function CourseEnrollmentSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-gutter-grid lg:grid-cols-12">
      <div className="flex flex-col gap-stack-lg lg:col-span-8">
        <Skeleton className="aspect-video w-full rounded-2xl" />
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
      </div>
      <div className="lg:col-span-4">
        <Skeleton className="h-[420px] w-full rounded-2xl" />
      </div>
    </div>
  );
}
