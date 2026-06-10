import { Suspense } from 'react';
import { StudentShell } from '@/components/lms/student-shell';
import { CourseCatalogView } from '@/components/lms/course-catalog-view';
import { CoursesPageClient } from './courses-page-client';

function CoursesPageFallback() {
  return (
    <StudentShell activeNav="/courses">
      <CourseCatalogView
        variant="student"
        courses={[]}
        loading
        syncing={false}
        publishedOnly
        enrolledCourseIds={new Set()}
      />
    </StudentShell>
  );
}

export default function CoursesPage() {
  return (
    <Suspense fallback={<CoursesPageFallback />}>
      <CoursesPageClient />
    </Suspense>
  );
}
