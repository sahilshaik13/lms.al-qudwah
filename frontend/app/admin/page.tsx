'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Header } from '@/components/header';
import { Users, BookOpen, DollarSign } from 'lucide-react';
import { useAdminAnalytics } from '@/hooks/use-admin-analytics';
import { AnalyticsTimeseriesSection } from '@/components/analytics-timeseries-section';

export default function AdminDashboardPage() {
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const { analytics, loading, syncing, error } = useAdminAnalytics(user?.id);

  useEffect(() => {
    if (authLoading) return;

    if (!isAuthenticated || user?.role !== 'admin') {
      router.push('/auth/login');
    }
  }, [authLoading, isAuthenticated, user, router]);

  const showSkeleton = authLoading || (loading && analytics.total_courses === 0 && !error);

  if (showSkeleton) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto max-w-screen-2xl px-4 py-12">
          <div className="space-y-6">
            <Skeleton className="w-48 h-8" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-40" />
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
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-4xl font-bold tracking-tight">Admin Dashboard</h1>
              {syncing && (
                <span className="text-xs text-muted-foreground">Updating…</span>
              )}
            </div>
            <p className="text-lg text-muted-foreground">
              Manage your courses and view analytics.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Link href="/admin/courses">
              <Card className="p-6 space-y-2 transition-shadow hover:shadow-md cursor-pointer">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-blue-600" />
                  <span className="text-sm font-medium text-muted-foreground">Total Courses</span>
                </div>
                <div className="text-3xl font-bold">{analytics.total_courses}</div>
              </Card>
            </Link>

            <Card className="p-6 space-y-2">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-cyan-600" />
                <span className="text-sm font-medium text-muted-foreground">Total Students</span>
              </div>
              <div className="text-3xl font-bold">{analytics.total_students}</div>
            </Card>

            <Card className="p-6 space-y-2">
              <div className="flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-green-600" />
                <span className="text-sm font-medium text-muted-foreground">Total Revenue</span>
              </div>
              <div className="text-3xl font-bold">${analytics.total_revenue.toFixed(2)}</div>
            </Card>
          </div>

          <AnalyticsTimeseriesSection
            scope={{ type: 'overall' }}
            title="Overall analytics"
            compact
            showViewAllLink
            instructorId={user?.id}
          />

          <div className="space-y-4">
            <div className="flex gap-4">
              <Button asChild className="bg-blue-600 hover:bg-blue-700">
                <Link href="/admin/courses">Manage Courses</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/admin/create-course">Create New Course</Link>
              </Button>
            </div>
          </div>

          <Card className="p-6">
            <div className="space-y-4">
              <h2 className="text-xl font-bold">Getting Started</h2>
              <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
                <li>Create courses in the &quot;Create New Course&quot; section</li>
                <li>Add sections to organize your course content</li>
                <li>Upload lesson videos with Bunny Stream</li>
                <li>Publish your course to make it visible to students</li>
                <li>Monitor student progress and revenue in the dashboard</li>
              </ol>
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}
