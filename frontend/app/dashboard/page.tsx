'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useStudentEnrollments } from '@/hooks/use-student-enrollments';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Header } from '@/components/header';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription } from '@/components/ui/alert';

export default function DashboardPage() {
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const { enrollments, loading, fromCache, error } = useStudentEnrollments(user?.id);

  useEffect(() => {
    if (authLoading) return;

    if (!isAuthenticated) {
      router.push('/auth/login');
      return;
    }

    if (user?.role === 'admin') {
      router.push('/admin');
    }
  }, [isAuthenticated, authLoading, user, router]);

  if (authLoading || (loading && enrollments.length === 0)) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto max-w-screen-2xl px-4 py-12">
          <div className="space-y-6">
            <Skeleton className="w-48 h-8" />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-64" />
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />

      <main className="container mx-auto max-w-screen-2xl px-4 py-12">
        <div className="space-y-8">
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tight">My Learning</h1>
            <p className="text-lg text-muted-foreground">
              Welcome back, {user?.full_name}! Continue your learning journey.
            </p>
            {fromCache && loading && (
              <p className="text-sm text-muted-foreground">Refreshing your courses...</p>
            )}
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col sm:flex-row gap-4">
            <Button asChild className="bg-blue-600 hover:bg-blue-700">
              <Link href="/courses">Explore More Courses</Link>
            </Button>
          </div>

          {enrollments.length === 0 ? (
            <Card className="p-12 text-center">
              <div className="space-y-4">
                <h3 className="text-2xl font-bold">No courses yet</h3>
                <p className="text-muted-foreground">
                  You haven&apos;t enrolled in any courses. Start learning today!
                </p>
                <Button asChild className="bg-blue-600 hover:bg-blue-700">
                  <Link href="/courses">Browse Courses</Link>
                </Button>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {enrollments.map((enrollment) => {
                const pct = Math.round(enrollment.progress_percentage ?? 0);
                const started = !!enrollment.last_watched_at;
                const completed = pct >= 100;
                return (
                <Link
                  key={enrollment.id}
                  href={`/dashboard/course/${enrollment.course_id}`}
                  data-testid={`enrollment-card-${enrollment.course_id}`}
                >
                  <Card className="group overflow-hidden hover:shadow-lg transition-shadow h-full cursor-pointer">
                    <div className="relative h-40 bg-gradient-to-br from-blue-500 to-cyan-600 flex items-center justify-center">
                      <div className="text-white text-center p-4">
                        <h3 className="font-semibold text-lg group-hover:brightness-110 transition-all">
                          {enrollment.courses?.title}
                        </h3>
                      </div>
                      {completed && (
                        <span className="absolute top-3 right-3 rounded-full bg-green-600 px-2.5 py-1 text-xs font-semibold text-white">
                          Completed
                        </span>
                      )}
                    </div>

                    <div className="p-4 space-y-4">
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Progress</span>
                          <span className="font-semibold" data-testid={`enrollment-progress-${enrollment.course_id}`}>
                            {pct}%
                          </span>
                        </div>
                        <Progress value={pct} className="h-2" />
                      </div>

                      <div className="space-y-1">
                        <p className="text-sm text-muted-foreground line-clamp-2">
                          {enrollment.courses?.description}
                        </p>
                      </div>

                      <Button
                        className="w-full bg-blue-600 hover:bg-blue-700"
                        size="sm"
                        data-testid={`resume-button-${enrollment.course_id}`}
                      >
                        {completed ? 'Review Course' : started ? 'Resume' : 'Start Learning'}
                      </Button>
                    </div>
                  </Card>
                </Link>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
