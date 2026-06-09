'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Header } from '@/components/header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AnalyticsTimeseriesSection } from '@/components/analytics-timeseries-section';
import { useVideoAnalyticsList } from '@/hooks/use-video-analytics-list';

function formatWatchTime(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export default function AdminAnalyticsPage() {
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const { videos, loading: videosLoading, syncing } = useVideoAnalyticsList(user?.id);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated || user?.role !== 'admin') {
      router.replace('/auth/login');
    }
  }, [authLoading, isAuthenticated, user, router]);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-screen-2xl space-y-10 px-4 py-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold">Analytics</h1>
            <p className="text-muted-foreground">
              Overall, course, and per-video trends — monthly, quarterly, half-yearly, and annual.
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link href="/admin">Back to dashboard</Link>
          </Button>
        </div>

        <AnalyticsTimeseriesSection
          scope={{ type: 'overall' }}
          title="Overall platform trends"
          instructorId={user?.id}
        />

        <Card className="p-6">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">Per-video summary (lifetime)</h2>
            {syncing && <span className="text-xs text-muted-foreground">Updating…</span>}
          </div>
          {videosLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : videos.length === 0 ? (
            <p className="text-sm text-muted-foreground">No videos with analytics yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-2 pr-4 font-medium">Course</th>
                    <th className="pb-2 pr-4 font-medium">Video</th>
                    <th className="pb-2 pr-4 font-medium">Viewers</th>
                    <th className="pb-2 pr-4 font-medium">Watch time</th>
                    <th className="pb-2 pr-4 font-medium">Completed</th>
                    <th className="pb-2 pr-4 font-medium">Likes</th>
                    <th className="pb-2 font-medium">Comments</th>
                  </tr>
                </thead>
                <tbody>
                  {videos.map((v) => (
                    <tr key={v.lesson_id} className="border-b last:border-0">
                      <td className="py-3 pr-4">{v.course_title}</td>
                      <td className="py-3 pr-4">
                        <Link
                          href={`/admin/courses/${v.course_id}/view`}
                          className="font-medium text-blue-600 hover:underline"
                        >
                          {v.lesson_title}
                        </Link>
                      </td>
                      <td className="py-3 pr-4">{v.unique_viewers}</td>
                      <td className="py-3 pr-4">{formatWatchTime(v.total_watch_seconds)}</td>
                      <td className="py-3 pr-4">{v.completed_count}</td>
                      <td className="py-3 pr-4">{v.likes}</td>
                      <td className="py-3">{v.comments_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
