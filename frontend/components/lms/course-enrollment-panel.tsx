'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import type { CheckoutIntentResponse, Course } from '@/lib/types';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import {
  CourseEnrollmentView,
  CourseEnrollmentSkeleton,
} from '@/components/lms/course-enrollment-view';
import {
  completeCheckout,
  createCheckoutIntent,
  createEnrollment,
  getCourse,
  getStudentEnrollments,
} from '@/lib/data-api';
import { isFreePrice } from '@/lib/price';
import { invalidateEnrollmentsCache } from '@/lib/enrollments-supabase';
import {
  buildCourseEnrollmentReturnPath,
  buildLoginUrl,
} from '@/lib/auth-redirect';

interface CourseEnrollmentPanelProps {
  courseId: string | null;
  open: boolean;
  onClose: () => void;
  enrolledCourseIds: Set<string>;
  onEnrolled?: (courseId: string) => void;
}

export function CourseEnrollmentPanel({
  courseId,
  open,
  onClose,
  enrolledCourseIds,
  onEnrolled,
}: CourseEnrollmentPanelProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, user } = useAuth();
  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [checkingEnrollment, setCheckingEnrollment] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutIntentResponse | null>(null);
  const autoBuyAttempted = useRef(false);
  const [sheetOpen, setSheetOpen] = useState(open);

  useEffect(() => {
    setSheetOpen(open);
  }, [open]);

  const handleSheetOpenChange = useCallback(
    (next: boolean) => {
      setSheetOpen(next);
      if (!next) onClose();
    },
    [onClose],
  );

  const clearBuyParam = useCallback(() => {
    if (searchParams.get('buy') !== '1') return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete('buy');
    const query = params.toString();
    router.replace(query ? `/courses?${query}` : '/courses', { scroll: false });
  }, [router, searchParams]);

  const checkEnrollment = useCallback(async () => {
    if (!user || !courseId) return;

    setCheckingEnrollment(true);
    try {
      if (enrolledCourseIds.has(courseId)) {
        setIsEnrolled(true);
        return;
      }
      const enrollments = await getStudentEnrollments();
      setIsEnrolled(enrollments.some((e) => e.course_id === courseId));
    } catch (err) {
      console.error('[enrollment-panel] enrollment check error:', err);
    } finally {
      setCheckingEnrollment(false);
    }
  }, [user, courseId, enrolledCourseIds]);

  useEffect(() => {
    if (!open || !courseId) {
      setCourse(null);
      setError('');
      setCheckout(null);
      autoBuyAttempted.current = false;
      return;
    }

    setIsEnrolled(enrolledCourseIds.has(courseId));
    setLoading(true);
    setError('');

    void getCourse(courseId)
      .then((data) => setCourse(data))
      .catch(() => setError('Failed to load course'))
      .finally(() => setLoading(false));
  }, [open, courseId, enrolledCourseIds]);

  useEffect(() => {
    if (open && isAuthenticated && user && courseId) {
      void checkEnrollment();
    }
  }, [open, isAuthenticated, user, courseId, checkEnrollment]);

  const finishEnrollment = useCallback(
    (enrolledCourseId: string) => {
      if (user?.id) {
        invalidateEnrollmentsCache(user.id);
      }
      setIsEnrolled(true);
      setCheckout(null);
      clearBuyParam();
      onEnrolled?.(enrolledCourseId);
      router.push(`/dashboard/course/${enrolledCourseId}`);
    },
    [clearBuyParam, onEnrolled, router, user?.id]
  );

  const handleEnroll = useCallback(
    async (couponCode?: string) => {
      if (!courseId) return;

      if (!isAuthenticated) {
        const returnPath = buildCourseEnrollmentReturnPath(courseId, {
          resumePurchase: course ? !isFreePrice(course.price) : true,
        });
        router.push(buildLoginUrl(returnPath));
        return;
      }

      if (!course || processing) return;

      setProcessing(true);
      setError('');
      try {
        if (isFreePrice(course.price)) {
          await createEnrollment(course.id, couponCode);
          finishEnrollment(course.id);
          return;
        }

        const intent = await createCheckoutIntent(course.id, couponCode);
        if (!intent.requires_payment) {
          await createEnrollment(course.id, couponCode);
          finishEnrollment(course.id);
          return;
        }

        if (!intent.client_secret || !intent.payment_intent_id) {
          setError('Could not start checkout. Please try again.');
          return;
        }

        clearBuyParam();
        setCheckout(intent);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to enroll in course';
        setError(msg);
        console.error('[enrollment-panel] enroll error:', err);
      } finally {
        setProcessing(false);
      }
    },
    [course, courseId, clearBuyParam, finishEnrollment, isAuthenticated, processing, router]
  );

  useEffect(() => {
    if (
      !open ||
      !courseId ||
      !course ||
      !isAuthenticated ||
      isEnrolled ||
      checkingEnrollment ||
      processing ||
      checkout ||
      searchParams.get('buy') !== '1' ||
      autoBuyAttempted.current
    ) {
      return;
    }

    if (isFreePrice(course.price)) {
      clearBuyParam();
      return;
    }

    autoBuyAttempted.current = true;
    void handleEnroll();
  }, [
    open,
    courseId,
    course,
    isAuthenticated,
    isEnrolled,
    checkingEnrollment,
    processing,
    checkout,
    searchParams,
    handleEnroll,
    clearBuyParam,
  ]);

  const handlePaymentSuccess = async (paymentIntentId: string) => {
    if (!course) return;

    setProcessing(true);
    setError('');
    try {
      await completeCheckout(paymentIntentId);
      finishEnrollment(course.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Payment succeeded but enrollment failed';
      setError(msg);
      console.error('[enrollment-panel] complete checkout error:', err);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <Sheet open={sheetOpen} onOpenChange={handleSheetOpenChange}>
      <SheetContent
        side="right"
        className="!w-full !max-w-none border-surface-variant bg-background p-0 sm:!max-w-[min(96vw,80rem)] overflow-y-auto overflow-x-hidden"
      >
        <SheetTitle className="sr-only">
          {course?.title ? `Enroll in ${course.title}` : 'Course enrollment'}
        </SheetTitle>
        <SheetDescription className="sr-only">
          Course details, curriculum preview, and enrollment options.
        </SheetDescription>
        <div className="min-w-0 px-4 pb-8 pt-14 md:px-margin-page md:pb-10 pb-safe max-w-full">
          {loading ? (
            <CourseEnrollmentSkeleton />
          ) : !course || !courseId ? (
            <Alert variant="destructive">
              <AlertDescription>{error || 'Course not found'}</AlertDescription>
            </Alert>
          ) : (
            <CourseEnrollmentView
              course={course}
              courseId={courseId}
              isEnrolled={isEnrolled}
              processing={processing}
              checkingEnrollment={checkingEnrollment}
              error={error}
              checkout={checkout}
              onEnroll={handleEnroll}
              onCheckoutCancel={() => setCheckout(null)}
              onPaymentSuccess={handlePaymentSuccess}
              onPaymentError={setError}
              initialAvailableCoupons={course.available_coupons}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
