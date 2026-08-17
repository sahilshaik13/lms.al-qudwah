'use client';

import { AnalyticsPeriod } from '@/lib/types';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const PERIOD_LABELS: Record<AnalyticsPeriod, string> = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  half_yearly: 'Half-yearly',
  annual: 'Annual',
};

interface AnalyticsPeriodSelectorProps {
  value: AnalyticsPeriod;
  onChange: (period: AnalyticsPeriod) => void;
  className?: string;
}

export function AnalyticsPeriodSelector({
  value,
  onChange,
  className,
}: AnalyticsPeriodSelectorProps) {
  return (
    <Tabs
      value={value}
      onValueChange={(v) => onChange(v as AnalyticsPeriod)}
      className={className}
    >
      <TabsList className="h-auto flex-wrap">
        {(Object.keys(PERIOD_LABELS) as AnalyticsPeriod[]).map((period) => (
          <TabsTrigger key={period} value={period} className="text-xs sm:text-sm">
            {PERIOD_LABELS[period]}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
