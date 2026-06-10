import { Suspense } from 'react';
import { CourseViewerSkeleton } from '@/components/lms/course-viewer-skeleton';
import { CoursePlayerPageClient } from './course-player-page-client';

export default function CoursePlayerPage() {
  return (
    <Suspense fallback={<CourseViewerSkeleton mode="student" />}>
      <CoursePlayerPageClient />
    </Suspense>
  );
}
