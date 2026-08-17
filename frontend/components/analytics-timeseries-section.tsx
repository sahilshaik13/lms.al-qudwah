'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AnalyticsPeriod } from '@/lib/types';
import { AnalyticsPeriodSelector } from '@/components/analytics-period-selector';
import { TimeseriesCharts } from '@/components/timeseries-charts';
import { Button } from '@/components/ui/button';
import { useAnalyticsTimeseries } from '@/hooks/use-analytics-timeseries';
import { TimeseriesScope } from '@/lib/analytics-cache';

interface AnalyticsTimeseriesSectionProps {
  scope: TimeseriesScope;
  title?: string;
  compact?: boolean;
  showViewAllLink?: boolean;
  instructorId?: string;
}

export function AnalyticsTimeseriesSection({
  scope,
  title = 'Analytics trends',
  compact = false,
  showViewAllLink = false,
  instructorId,
}: AnalyticsTimeseriesSectionProps) {
  const [period, setPeriod] = useState<AnalyticsPeriod>('monthly');
  const { data, loading, syncing } = useAnalyticsTimeseries(scope, period, instructorId);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className={`font-semibold ${compact ? 'text-lg' : 'text-xl'}`}>{title}</h2>
          {syncing && <span className="text-xs text-muted-foreground">Updating…</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AnalyticsPeriodSelector value={period} onChange={setPeriod} />
          {showViewAllLink && (
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/analytics">Detailed analytics</Link>
            </Button>
          )}
        </div>
      </div>
      <TimeseriesCharts data={data} loading={loading} compact={compact} />
    </div>
  );
}
