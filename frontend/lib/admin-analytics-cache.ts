import { RealtimeChannel } from '@supabase/supabase-js';
import { AdminAnalytics, getAdminAnalytics } from './data-api';
import {
  ANALYTICS_WATCH_POLL_MS,
  subscribeToAnalyticsRealtime,
} from './analytics-cache';
import {
  DEFAULT_CACHE_TTL_MS,
  readLocalCache,
  removeLocalCache,
  writeLocalCache,
} from './local-cache';

const CACHE_PREFIX = 'lms:admin-analytics:';

export function readAdminAnalyticsCacheEntry(instructorId: string) {
  return readLocalCache<AdminAnalytics>(`${CACHE_PREFIX}${instructorId}`, DEFAULT_CACHE_TTL_MS);
}

export function readAdminAnalyticsCache(instructorId: string): AdminAnalytics | null {
  return readAdminAnalyticsCacheEntry(instructorId)?.data ?? null;
}

export function writeAdminAnalyticsCache(instructorId: string, data: AdminAnalytics): void {
  writeLocalCache(`${CACHE_PREFIX}${instructorId}`, data);
}

export function invalidateAdminAnalyticsCache(instructorId: string): void {
  removeLocalCache(`${CACHE_PREFIX}${instructorId}`);
}

export async function loadAdminAnalytics(instructorId: string): Promise<AdminAnalytics> {
  const analytics = await getAdminAnalytics();
  writeAdminAnalyticsCache(instructorId, analytics);
  return analytics;
}

export function subscribeToAdminAnalytics(
  instructorId: string,
  accessToken: string,
  onChange: () => void
): RealtimeChannel | null {
  return subscribeToAnalyticsRealtime(accessToken, onChange, {
    instructorId,
    channelSuffix: `summary:${instructorId}`,
  });
}

export { ANALYTICS_WATCH_POLL_MS };
