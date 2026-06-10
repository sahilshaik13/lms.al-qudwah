import { Suspense } from 'react';
import { CourseDetailRedirectClient } from './course-detail-redirect-client';

export default function CourseDetailRedirectPage() {
  return (
    <Suspense fallback={null}>
      <CourseDetailRedirectClient />
    </Suspense>
  );
}
