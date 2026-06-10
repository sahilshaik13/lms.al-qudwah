/** GitHub-style contribution grid from enrollment start through today. */

export interface HeatmapDay {
  date: string;
  logged_in: boolean;
  completion_pct: number;
  level: number;
}

export interface HeatmapWeekCell {
  date: string | null;
  level: number;
  logged_in: boolean;
  completion_pct: number;
}

export interface HeatmapMonthLabel {
  weekIndex: number;
  label: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseUtcDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addUtcDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function buildHeatmapWeeks(
  startDate: string,
  endDate: string,
  days: HeatmapDay[]
): { weeks: HeatmapWeekCell[][]; monthLabels: HeatmapMonthLabel[] } {
  const dayMap = new Map(days.map((d) => [d.date, d]));
  const start = parseUtcDate(startDate);
  const end = parseUtcDate(endDate);

  const weeks: HeatmapWeekCell[][] = [];
  let week: HeatmapWeekCell[] = [];
  let cursor = start;

  const startDow = start.getUTCDay();
  for (let i = 0; i < startDow; i++) {
    week.push({ date: null, level: 0, logged_in: false, completion_pct: 0 });
  }

  while (cursor <= end) {
    const key = formatUtcDate(cursor);
    const cell = dayMap.get(key);
    week.push({
      date: key,
      level: cell?.level ?? 0,
      logged_in: cell?.logged_in ?? false,
      completion_pct: cell?.completion_pct ?? 0,
    });

    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
    cursor = addUtcDays(cursor, 1);
  }

  if (week.length > 0) {
    while (week.length < 7) {
      week.push({ date: null, level: 0, logged_in: false, completion_pct: 0 });
    }
    weeks.push(week);
  }

  const monthLabels: HeatmapMonthLabel[] = [];
  let lastMonth = -1;
  weeks.forEach((w, weekIndex) => {
    const firstInWeek = w.find((c) => c.date);
    if (!firstInWeek?.date) return;
    const month = parseUtcDate(firstInWeek.date).getUTCMonth();
    if (month !== lastMonth) {
      monthLabels.push({ weekIndex, label: MONTHS[month] });
      lastMonth = month;
    }
  });

  return { weeks, monthLabels };
}

/** GitHub dark-theme green levels */
export const HEATMAP_LEVEL_CLASS: Record<number, string> = {
  0: 'bg-[#161b22]',
  1: 'bg-[#0e4429]',
  2: 'bg-[#006d32]',
  3: 'bg-[#26a641]',
  4: 'bg-[#39d353]',
};

export function heatmapCellTitle(cell: HeatmapWeekCell): string {
  if (!cell.date) return '';
  if (!cell.logged_in) return `${cell.date}: No activity`;
  return `${cell.date}: ${Math.round(cell.completion_pct)}% course progress`;
}
