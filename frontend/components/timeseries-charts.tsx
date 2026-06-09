'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '@/components/ui/card';
import { TimeseriesResponse } from '@/lib/types';

function formatWatchMinutes(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

interface TimeseriesChartsProps {
  data: TimeseriesResponse | null;
  loading?: boolean;
  compact?: boolean;
  showEngagement?: boolean;
}

export function TimeseriesCharts({
  data,
  loading,
  compact = false,
  showEngagement = true,
}: TimeseriesChartsProps) {
  if (loading) {
    return (
      <Card className="p-6">
        <p className="text-sm text-muted-foreground">Loading charts...</p>
      </Card>
    );
  }

  if (!data?.points?.length) {
    return (
      <Card className="p-6">
        <p className="text-sm text-muted-foreground">
          No trend data yet. Charts populate as students enroll, watch, and engage.
        </p>
      </Card>
    );
  }

  const chartData = data.points.map((p) => ({
    ...p,
    watch_minutes: Math.round(p.watch_seconds / 60),
  }));

  const height = compact ? 200 : 280;

  return (
    <div className={`grid gap-6 ${compact ? 'md:grid-cols-2' : 'lg:grid-cols-2'}`}>
      <Card className="p-4">
        <h3 className="mb-3 text-sm font-semibold">Revenue & enrollments</h3>
        <div style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
              <YAxis yAxisId="left" tick={{ fontSize: 10 }} width={36} />
              <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} width={40} />
              <Tooltip />
              <Legend />
              <Bar yAxisId="left" dataKey="enrollments" name="Enrollments" fill="hsl(199 89% 48%)" radius={[4, 4, 0, 0]} />
              <Bar yAxisId="right" dataKey="revenue" name="Revenue ($)" fill="hsl(142 71% 45%)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="p-4">
        <h3 className="mb-3 text-sm font-semibold">Watch time & viewers</h3>
        <div style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
              <YAxis yAxisId="left" tick={{ fontSize: 10 }} width={40} />
              <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} width={36} />
              <Tooltip
                formatter={(value: number, name: string) => {
                  if (name === 'Watch (min)') return [`${value} min`, name];
                  return [value, name];
                }}
              />
              <Legend />
              <Line yAxisId="left" type="monotone" dataKey="watch_minutes" name="Watch (min)" stroke="hsl(221 83% 53%)" strokeWidth={2} dot={false} />
              <Line yAxisId="right" type="monotone" dataKey="unique_viewers" name="Viewers" stroke="hsl(25 95% 53%)" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {showEngagement && (
        <>
          <Card className="p-4">
            <h3 className="mb-3 text-sm font-semibold">Completions</h3>
            <div style={{ height: compact ? 160 : 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={32} />
                  <Tooltip />
                  <Bar dataKey="completions" name="Completed" fill="hsl(142 71% 45%)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-4">
            <h3 className="mb-3 text-sm font-semibold">Likes & comments</h3>
            <div style={{ height: compact ? 160 : 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={32} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="likes" name="Likes" fill="hsl(221 83% 53%)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="comments" name="Comments" fill="hsl(280 65% 55%)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
