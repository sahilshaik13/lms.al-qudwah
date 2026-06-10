'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { AdminShell } from '@/components/lms/admin-shell';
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
    <AdminShell pageTitle="Financials & Analytics" activeNav="/admin/analytics">
      <div className="mb-stack-lg">
        <h2 className="font-text-3xl text-text-3xl text-on-surface">Platform Analytics</h2>
        <p className="font-text-sm text-text-sm text-on-surface-variant mt-1">
          Overall, course, and per-video trends - monthly, quarterly, half-yearly, and annual.
        </p>
      </div>

      <div className="bg-[#0F0F0F] border border-[#262626] rounded-xl p-padding-card mb-stack-lg">
        <AnalyticsTimeseriesSection
          scope={{ type: 'overall' }}
          title="Overall platform trends"
          instructorId={user?.id}
        />
      </div>

      <div className="bg-[#0F0F0F] border border-[#262626] rounded-xl p-padding-card">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h2 className="font-text-xl text-text-xl font-semibold text-on-surface">
            Per-video summary (lifetime)
          </h2>
          {syncing && (
            <span className="font-text-xs text-text-xs text-on-surface-variant">Updating...</span>
          )}
        </div>
        {videosLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : videos.length === 0 ? (
          <p className="font-text-sm text-text-sm text-on-surface-variant">
            No videos with analytics yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full font-text-sm text-text-sm">
              <thead>
                <tr className="border-b border-surface-variant text-left text-on-surface-variant">
                  <th className="pb-2 pr-4 font-medium">Course</th>
                  <th className="pb-2 pr-4 font-medium">Video</th>
                  <th className="pb-2 pr-4 font-medium">Viewers</th>
                  <th className="pb-2 pr-4 font-medium">Watch time</th>
                  <th className="pb-2 pr-4 font-medium">Completed</th>
                  <th className="pb-2 pr-4 font-medium">Likes</th>
                  <th className="pb-2 font-medium">Comments</th>
                </tr>
              </thead>
              <tbody className="text-on-surface">
                {videos.map((v) => (
                  <tr key={v.lesson_id} className="border-b border-surface-variant last:border-0">
                    <td className="py-3 pr-4">{v.course_title}</td>
                    <td className="py-3 pr-4">
                      <Link
                        href={`/admin/courses/${v.course_id}/view`}
                        className="font-medium text-primary hover:underline"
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
      </div>
    </AdminShell>
  );
}
