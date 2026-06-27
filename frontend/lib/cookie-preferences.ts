'use client';

import { isFunctionalAllowed } from '@/lib/cookie-consent';

const PREFERENCES_KEY = 'lms:user-preferences';

export interface UserPreferences {
  sidebarOpen: boolean;
  theme: 'dark' | 'light' | 'system';
  locale: string;
  videoQuality: 'auto' | '720' | '1080';
  autoplayNext: boolean;
}

const DEFAULTS: UserPreferences = {
  sidebarOpen: true,
  theme: 'dark',
  locale: 'en',
  videoQuality: 'auto',
  autoplayNext: true,
};

export function readPreferences(): UserPreferences {
  if (typeof window === 'undefined') return { ...DEFAULTS };
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writePreference<K extends keyof UserPreferences>(
  key: K,
  value: UserPreferences[K]
): void {
  if (typeof window === 'undefined') return;
  if (!isFunctionalAllowed()) return;

  const current = readPreferences();
  current[key] = value;
  localStorage.setItem(PREFERENCES_KEY, JSON.stringify(current));
}

export function writePreferences(partial: Partial<UserPreferences>): void {
  if (typeof window === 'undefined') return;
  if (!isFunctionalAllowed()) return;

  const current = readPreferences();
  Object.assign(current, partial);
  localStorage.setItem(PREFERENCES_KEY, JSON.stringify(current));
}

export function clearPreferences(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(PREFERENCES_KEY);
}
