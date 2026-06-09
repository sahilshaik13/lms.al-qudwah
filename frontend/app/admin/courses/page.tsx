'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Header } from '@/components/header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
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

  if (authLoading || (loading && courses.length === 0)) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto max-w-screen-2xl px-4 py-12">
          <Skeleton className="h-10 w-48" />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-screen-2xl space-y-8 px-4 py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-bold">Manage Courses</h1>
              {syncing && (
                <span className="text-xs text-muted-foreground">Updating…</span>
              )}
            </div>
            <p className="text-muted-foreground">
              Create courses with a single video or a playlist. Changes sync in realtime.
            </p>
          </div>
          <Button asChild className="bg-blue-600 hover:bg-blue-700">
            <Link href="/admin/create-course">Create New Course</Link>
          </Button>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>
              {error}
              {fromCache ? ' Showing cached data from your last successful load.' : ''}
            </AlertDescription>
          </Alert>
        )}

        {courses.length === 0 ? (
          <Card className="p-10 text-center">
            <p className="text-muted-foreground mb-4">No courses yet.</p>
            <Button asChild>
              <Link href="/admin/create-course">Create your first course</Link>
            </Button>
          </Card>
        ) : (
          <div className="grid gap-4">
            {courses.map((course) => (
              <Card
                key={course.id}
                className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between"
              >
                <Link
                  href={`/admin/courses/${course.id}/view`}
                  className="min-w-0 flex-1 space-y-1 transition-opacity hover:opacity-80"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-semibold">{course.title}</h2>
                    <Badge variant={course.status === 'published' ? 'default' : 'secondary'}>
                      {course.status}
                    </Badge>
                    <Badge variant="outline">{course.video_mode ?? 'single'}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {course.description || 'No description'}
                  </p>
                </Link>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="default" className="bg-blue-600 hover:bg-blue-700">
                    <Link href={`/admin/courses/${course.id}/view`}>View</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href={`/admin/courses/${course.id}`}>Edit</Link>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
