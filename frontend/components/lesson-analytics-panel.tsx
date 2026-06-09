'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '@/components/ui/card';
import { LessonAnalytics } from '@/lib/types';
import { ThumbsDown, ThumbsUp, MessageSquare, Users, Clock, CheckCircle2 } from 'lucide-react';
import { AnalyticsTimeseriesSection } from '@/components/analytics-timeseries-section';

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatWatchTime(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

interface LessonAnalyticsPanelProps {
  analytics: LessonAnalytics | null;
  loading?: boolean;
  syncing?: boolean;
  courseId?: string;
  lessonId?: string;
  instructorId?: string;
}

export function LessonAnalyticsPanel({
  analytics,
  loading,
  syncing,
  courseId,
  lessonId,
  instructorId,
}: LessonAnalyticsPanelProps) {
  if (loading) {
    return (
      <div className="space-y-6">
        <Card className="p-6">
          <p className="text-sm text-muted-foreground">Loading analytics...</p>
        </Card>
        {courseId && lessonId && (
          <AnalyticsTimeseriesSection
            scope={{ type: 'lesson', courseId, lessonId }}
            title="Video trends over time"
            compact
            instructorId={instructorId}
          />
        )}
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="space-y-6">
        <Card className="p-6">
          <p className="text-sm text-muted-foreground">No analytics available yet.</p>
        </Card>
        {courseId && lessonId && (
          <AnalyticsTimeseriesSection
            scope={{ type: 'lesson', courseId, lessonId }}
            title="Video trends over time"
            compact
            instructorId={instructorId}
          />
        )}
      </div>
    );
  }

  const chartData = analytics.retention.map((bucket) => ({
    time: formatDuration(bucket.start_seconds),
    views: bucket.view_count,
    start_seconds: bucket.start_seconds,
  }));

  const peakLabel =
    analytics.peak_seconds != null ? formatDuration(analytics.peak_seconds) : '—';

  const dropOffLabel =
    analytics.peak_drop_off_seconds != null
      ? formatDuration(analytics.peak_drop_off_seconds)
      : '—';

  const skipForwardData = (analytics.skip_forward ?? []).map((bucket) => ({
    time: formatDuration(bucket.start_seconds),
    count: bucket.view_count,
  }));

  const dropOffData = (analytics.drop_offs ?? []).map((bucket) => ({
    time: formatDuration(bucket.start_seconds),
    count: bucket.view_count,
  }));

  const skipBackwardData = (analytics.skip_backward ?? []).map((bucket) => ({
    time: formatDuration(bucket.start_seconds),
    count: bucket.view_count,
  }));

  return (
    <div className="space-y-6">
      {syncing && (
        <p className="text-xs text-muted-foreground">Updating analytics…</p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <Users className="h-5 w-5 text-blue-600" />
            <div>
              <p className="text-sm text-muted-foreground">Unique viewers</p>
              <p className="text-2xl font-bold">{analytics.unique_viewers}</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <Clock className="h-5 w-5 text-blue-600" />
            <div>
              <p className="text-sm text-muted-foreground">Total watch time</p>
              <p className="text-2xl font-bold">{formatWatchTime(analytics.total_watch_seconds)}</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-green-600" />
            <div>
              <p className="text-sm text-muted-foreground">Completed</p>
              <p className="text-2xl font-bold">{analytics.completed_count}</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <ThumbsUp className="h-5 w-5 text-green-600" />
            <div>
              <p className="text-sm text-muted-foreground">Likes</p>
              <p className="text-2xl font-bold">{analytics.likes}</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <ThumbsDown className="h-5 w-5 text-red-600" />
            <div>
              <p className="text-sm text-muted-foreground">Dislikes</p>
              <p className="text-2xl font-bold">{analytics.dislikes}</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <MessageSquare className="h-5 w-5 text-blue-600" />
            <div>
              <p className="text-sm text-muted-foreground">Comments</p>
              <p className="text-2xl font-bold">{analytics.comments_count}</p>
            </div>
          </div>
        </Card>
      </div>

      <Card className="p-6">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-semibold">Audience retention</h3>
            <p className="text-sm text-muted-foreground">
              Where viewers stay engaged — peak interest at{' '}
              <span className="font-medium text-foreground">{peakLabel}</span>
            </p>
          </div>
        </div>

        {chartData.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No watch data yet. Retention appears after students watch this video.
          </p>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis
                  dataKey="time"
                  tick={{ fontSize: 11 }}
                  interval="preserveStartEnd"
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
                <Tooltip
                  formatter={(value: number) => [value, 'Views']}
                  labelFormatter={(label) => `At ${label}`}
                />
                <Bar dataKey="views" fill="hsl(221 83% 53%)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card className="p-6">
        <div className="mb-4">
          <h3 className="text-lg font-semibold">Skips &amp; drop-offs</h3>
          <p className="text-sm text-muted-foreground">
            Detected when students seek forward/backward or drag the progress bar.
            Most viewers skip away from{' '}
            <span className="font-medium text-foreground">{dropOffLabel}</span>.
          </p>
        </div>

        {skipForwardData.length === 0 && dropOffData.length === 0 && skipBackwardData.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No skip data yet — appears when students seek through the video.
          </p>
        ) : (
          <div className="grid gap-8 lg:grid-cols-2">
            {skipForwardData.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium">Skip forward (landed at)</p>
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={skipForwardData}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="time" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} width={28} tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(v: number) => [v, 'Skips']} />
                      <Bar dataKey="count" fill="hsl(25 95% 53%)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
            {dropOffData.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium">Drop-offs (skipped from)</p>
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dropOffData}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="time" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} width={28} tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(v: number) => [v, 'Drop-offs']} />
                      <Bar dataKey="count" fill="hsl(0 72% 51%)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
            {skipBackwardData.length > 0 && (
              <div className="lg:col-span-2">
                <p className="mb-2 text-sm font-medium">Rewinds (landed at)</p>
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={skipBackwardData}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="time" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} width={28} tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(v: number) => [v, 'Rewinds']} />
                      <Bar dataKey="count" fill="hsl(142 71% 45%)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      <Card className="p-6">
        <h3 className="mb-4 text-lg font-semibold">Comments</h3>
        {analytics.comments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No comments yet.</p>
        ) : (
          <ul className="space-y-4">
            {analytics.comments.map((comment) => (
              <li key={comment.id} className="border-b border-border pb-4 last:border-0 last:pb-0">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="font-medium">{comment.user_name}</span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(comment.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">{comment.body}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {courseId && lessonId && (
        <AnalyticsTimeseriesSection
          scope={{ type: 'lesson', courseId, lessonId }}
          title="Video trends over time"
          compact
          instructorId={instructorId}
        />
      )}
    </div>
  );
}
