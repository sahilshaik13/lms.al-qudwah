'use client';

import { useMemo } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import {
  buildHeatmapWeeks,
  HEATMAP_LEVEL_CLASS,
  heatmapCellTitle,
} from '@/lib/heatmap-grid';
import { LearningHeatmapResponse } from '@/lib/data-api';
import { cn } from '@/lib/utils';

const DAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', ''] as const;

function HeatmapSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading learning activity">
      <Skeleton className="h-3 w-40" />
      <div className="flex gap-1 overflow-hidden">
        <div className="flex w-6 shrink-0 flex-col gap-[3px] pt-0">
          {DAY_LABELS.map((_, i) => (
            <Skeleton key={i} className="h-[11px] w-4" />
          ))}
        </div>
        <div className="flex gap-[3px]">
          {Array.from({ length: 20 }).map((_, week) => (
            <div key={week} className="flex flex-col gap-[3px]">
              {Array.from({ length: 7 }).map((_, day) => (
                <Skeleton key={day} className="h-[11px] w-[11px] rounded-[2px]" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface LearningHeatmapProps {
  data: LearningHeatmapResponse | null;
  loading?: boolean;
}

/** GitHub-style contribution heatmap — login days, intensity = overall course completion % */
export function LearningHeatmap({ data, loading }: LearningHeatmapProps) {
  const { weeks, monthLabels } = useMemo(() => {
    if (!data?.start_date || !data.days.length) {
      return { weeks: [] as ReturnType<typeof buildHeatmapWeeks>['weeks'], monthLabels: [] };
    }
    return buildHeatmapWeeks(data.start_date, data.end_date, data.days);
  }, [data]);

  const rangeLabel = data?.start_date
    ? `${data.start_date} → ${data.end_date}`
    : 'Enroll in a course to start';

  return (
    <div className="bg-surface-container rounded-xl border border-surface-variant p-padding-card">
      <div className="flex flex-wrap justify-between items-start gap-2 mb-4">
        <div>
          <h3 className="font-text-xl text-text-xl text-on-surface">Learning Activity</h3>
          <p className="font-text-xs text-text-xs text-on-surface-variant mt-1">
            Active learning days since enrollment · darker green = higher completion
          </p>
        </div>
        {data && data.start_date && (
          <span className="font-text-mono text-text-xs text-on-surface-variant">
            {Math.round(data.overall_completion_pct)}% overall
          </span>
        )}
      </div>

      {loading ? (
        <HeatmapSkeleton />
      ) : !data?.start_date || weeks.length === 0 ? (
        <p className="font-text-sm text-text-sm text-on-surface-variant py-8 text-center">
          {rangeLabel}
        </p>
      ) : (
        <div className="overflow-x-auto pb-1">
          <div className="inline-block min-w-full">
            {/* Month labels */}
            <div className="flex pl-7 mb-1">
              <div className="flex gap-[3px]">
                {weeks.map((_, weekIndex) => {
                  const label = monthLabels.find((m) => m.weekIndex === weekIndex);
                  return (
                    <div
                      key={weekIndex}
                      className="w-[11px] font-text-xs text-[10px] text-on-surface-variant leading-none relative"
                    >
                      {label ? (
                        <span className="absolute left-0 whitespace-nowrap">{label.label}</span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-1">
              {/* Day-of-week labels (GitHub style) */}
              <div className="flex flex-col gap-[3px] w-6 shrink-0 pt-0">
                {DAY_LABELS.map((label, i) => (
                  <span
                    key={i}
                    className="h-[11px] text-[10px] leading-[11px] text-on-surface-variant"
                  >
                    {label}
                  </span>
                ))}
              </div>

              {/* Week columns */}
              <div className="flex gap-[3px]">
                {weeks.map((week, weekIndex) => (
                  <div key={weekIndex} className="flex flex-col gap-[3px]">
                    {week.map((cell, dayIndex) => (
                      <div
                        key={`${weekIndex}-${dayIndex}`}
                        title={heatmapCellTitle(cell)}
                        className={cn(
                          'w-[11px] h-[11px] rounded-[2px]',
                          cell.date ? HEATMAP_LEVEL_CLASS[cell.level] ?? HEATMAP_LEVEL_CLASS[0] : 'bg-transparent'
                        )}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {!loading && (
        <div className="mt-4 flex justify-end items-center gap-[3px] font-text-xs text-[10px] text-on-surface-variant">
          <span className="mr-1">Less</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <div
              key={level}
              className={cn('w-[11px] h-[11px] rounded-[2px]', HEATMAP_LEVEL_CLASS[level])}
            />
          ))}
          <span className="ml-1">More</span>
        </div>
      )}
    </div>
  );
}
