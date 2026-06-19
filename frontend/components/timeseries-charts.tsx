'use client';

import { useState, useCallback, useRef } from 'react';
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
  const [active, setActive] = useState(0);
  const startX = useRef<number | null>(null);

  const prev = useCallback(() => setActive((i) => Math.max(0, i - 1)), []);
  const nextSlide = useCallback(
    (total: number) => setActive((i) => Math.min(total - 1, i + 1)),
    [],
  );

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

  const height = compact ? 200 : 260;

  const charts: { key: string; label: string; node: React.ReactNode }[] = [
    {
      key: 'revenue',
      label: 'Revenue & enrollments',
      node: (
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
      ),
    },
    {
      key: 'watch',
      label: 'Watch time & viewers',
      node: (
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
      ),
    },
    ...(showEngagement
      ? [
          {
            key: 'completions',
            label: 'Completions',
            node: (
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
            ),
          },
        ]
      : []),
  ];

  const total = charts.length;
  const idx = Math.min(active, total - 1);

  return (
    <div className="flex flex-col gap-3">
      {/* Slide track */}
      <Card className="p-4 overflow-hidden">
        {/* Header row: title + arrows */}
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold truncate">{charts[idx].label}</h3>
          <div className="flex items-center gap-1 shrink-0 ml-2">
            <button
              onClick={prev}
              disabled={idx === 0}
              aria-label="Previous chart"
              className="p-1 rounded-md border border-surface-variant text-on-surface-variant disabled:opacity-25 hover:border-primary hover:text-primary transition-colors"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M9 11L5 7l4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <span className="text-xs text-muted-foreground w-8 text-center tabular-nums">
              {idx + 1}/{total}
            </span>
            <button
              onClick={() => nextSlide(total)}
              disabled={idx === total - 1}
              aria-label="Next chart"
              className="p-1 rounded-md border border-surface-variant text-on-surface-variant disabled:opacity-25 hover:border-primary hover:text-primary transition-colors"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M5 3l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>

        {/* Chart content — touch-swipe support */}
        <div
          onTouchStart={(e) => { startX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (startX.current === null) return;
            const dx = startX.current - e.changedTouches[0].clientX;
            if (dx > 40) nextSlide(total);
            else if (dx < -40) prev();
            startX.current = null;
          }}
        >
          {charts[idx].node}
        </div>
      </Card>

      {/* Dot indicators */}
      <div className="flex items-center justify-center gap-1.5">
        {charts.map((c, i) => (
          <button
            key={c.key}
            onClick={() => setActive(i)}
            aria-label={c.label}
            className={`h-1.5 rounded-full transition-all duration-200 ${
              i === idx
                ? 'w-6 bg-primary'
                : 'w-1.5 bg-surface-variant hover:bg-on-surface-variant'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
