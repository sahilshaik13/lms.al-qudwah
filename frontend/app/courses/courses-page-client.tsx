'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { StudentShell } from '@/components/lms/student-shell';
import { CourseCatalogView } from '@/components/lms/course-catalog-view';
import { CourseEnrollmentPanel } from '@/components/lms/course-enrollment-panel';
import { usePublicCourses } from '@/hooks/use-public-courses';
import { useStudentEnrollments } from '@/hooks/use-student-enrollments';
import { useCookieConsentResolved } from '@/hooks/use-cookie-consent-resolved';

export function CoursesPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isCatalogPreview = searchParams.get('preview') === '1';
  const enrollCourseId = searchParams.get('enroll');
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const { courses, loading, syncing } = usePublicCourses();
  const { enrollments, refresh: refreshEnrollments } = useStudentEnrollments(user?.id);
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setEnrolledIds(new Set(enrollments.map((e) => e.course_id)));
  }, [enrollments]);

  useEffect(() => {
    if (authLoading) return;
    if (isAuthenticated && user?.role === 'admin' && !isCatalogPreview) {
      router.replace('/admin/courses');
    }
  }, [authLoading, isAuthenticated, user, router, isCatalogPreview]);

  const openCourse = useCallback(
    (courseId: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set('enroll', courseId);
      router.push(`/courses?${params.toString()}`, { scroll: false });
    },
    [router, searchParams]
  );

  const closeCourse = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('enroll');
    params.delete('buy');
    const query = params.toString();
    router.replace(query ? `/courses?${query}` : '/courses', { scroll: false });
  }, [router, searchParams]);

  const handleEnrolled = useCallback(
    (courseId: string) => {
      setEnrolledIds((prev) => new Set(prev).add(courseId));
      void refreshEnrollments({ silent: true });
    },
    [refreshEnrollments]
  );

  const consentResolved = useCookieConsentResolved();
  const panelOpen = Boolean(enrollCourseId) && consentResolved;
  const signInReturnPath = enrollCourseId ? `/courses?enroll=${enrollCourseId}` : undefined;

  return (
    <StudentShell activeNav="/courses" signInReturnPath={signInReturnPath}>
      <CourseCatalogView
        variant="student"
        courses={courses}
        loading={loading}
        syncing={syncing}
        publishedOnly
        enrolledCourseIds={enrolledIds}
        onOpenCourse={openCourse}
      />
      <CourseEnrollmentPanel
        courseId={enrollCourseId}
        open={panelOpen}
        onClose={closeCourse}
        enrolledCourseIds={enrolledIds}
        onEnrolled={handleEnrolled}
      />
    </StudentShell>
  );
}
