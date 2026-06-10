'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { AdminShell } from '@/components/lms/admin-shell';
import { CourseCatalogView } from '@/components/lms/course-catalog-view';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminCourses } from '@/hooks/use-admin-courses';

export default function AdminCoursesPage() {
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const { courses, loading, syncing, fromCache, error } = useAdminCourses(user?.id);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated || user?.role !== 'admin') {
      router.push('/auth/login');
    }
  }, [authLoading, isAuthenticated, user, router]);

  const errorMessage = error
    ? `${error}${fromCache ? ' Showing cached data from your last successful load.' : ''}`
    : null;

  if (authLoading || (loading && courses.length === 0)) {
    return (
      <AdminShell pageTitle="Catalogue Manager" activeNav="/admin/courses">
        <Skeleton className="h-[300px] w-full rounded-xl mb-stack-lg" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-grid">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-96 rounded-xl" />
          ))}
        </div>
      </AdminShell>
    );
  }

  return (
    <AdminShell pageTitle="Catalogue Manager" activeNav="/admin/courses">
      <CourseCatalogView
        variant="admin"
        courses={courses}
        loading={loading}
        syncing={syncing}
        error={errorMessage}
        publishedOnly={false}
      />
    </AdminShell>
  );
}
