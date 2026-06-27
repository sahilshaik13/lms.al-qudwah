'use client';

import { isAnalyticsAllowed } from '@/lib/cookie-consent';

const ANALYTICS_BUFFER_KEY = 'lms:analytics-buffer';
const MAX_BUFFER_SIZE = 50;

export interface AnalyticsEvent {
  type: 'page_view' | 'interaction' | 'course_view' | 'lesson_start' | 'lesson_complete';
  path: string;
  timestamp: string;
  meta?: Record<string, string | number | boolean>;
}

function readBuffer(): AnalyticsEvent[] {
  try {
    const raw = localStorage.getItem(ANALYTICS_BUFFER_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as AnalyticsEvent[];
  } catch {
    return [];
  }
}

function writeBuffer(events: AnalyticsEvent[]): void {
  const trimmed = events.slice(-MAX_BUFFER_SIZE);
  localStorage.setItem(ANALYTICS_BUFFER_KEY, JSON.stringify(trimmed));
}

export function trackEvent(event: Omit<AnalyticsEvent, 'timestamp'>): void {
  if (typeof window === 'undefined') return;
  if (!isAnalyticsAllowed()) return;

  const fullEvent: AnalyticsEvent = {
    ...event,
    timestamp: new Date().toISOString(),
  };

  const buffer = readBuffer();
  buffer.push(fullEvent);
  writeBuffer(buffer);
}

export function trackPageView(path?: string): void {
  trackEvent({
    type: 'page_view',
    path: path || window.location.pathname,
  });
}

export function trackInteraction(action: string, meta?: Record<string, string | number | boolean>): void {
  trackEvent({
    type: 'interaction',
    path: window.location.pathname,
    meta: { action, ...meta },
  });
}

export function flushAnalyticsBuffer(): AnalyticsEvent[] {
  if (typeof window === 'undefined') return [];
  const events = readBuffer();
  localStorage.removeItem(ANALYTICS_BUFFER_KEY);
  return events;
}

export function getAnalyticsSummary(): {
  totalPageViews: number;
  totalInteractions: number;
  uniquePaths: number;
  lastActivity: string | null;
} {
  const events = readBuffer();
  const pageViews = events.filter((e) => e.type === 'page_view').length;
  const interactions = events.filter((e) => e.type === 'interaction').length;
  const paths = new Set(events.map((e) => e.path));
  const last = events.length > 0 ? events[events.length - 1].timestamp : null;

  return {
    totalPageViews: pageViews,
    totalInteractions: interactions,
    uniquePaths: paths.size,
    lastActivity: last,
  };
}

export function clearAnalyticsBuffer(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(ANALYTICS_BUFFER_KEY);
}
