'use client';

import { useEffect } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';

/** Legacy route — open enrollment side panel on the catalog page. */
export default function CourseDetailRedirectPage() {
  const { id: courseId } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!courseId) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set('enroll', courseId);
    router.replace(`/courses?${params.toString()}`);
  }, [courseId, router, searchParams]);

  return null;
}
