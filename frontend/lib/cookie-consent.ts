'use client';

export const COOKIE_CONSENT_STORAGE_KEY = 'lms:cookie-consent';
export const COOKIE_CONSENT_VERSION = 2;

export type CookieCategory = 'essential' | 'functional' | 'analytics';

export interface CookieConsentPreferences {
  version: number;
  essential: true;
  functional: boolean;
  analytics: boolean;
  acceptedAt: string;
}

export const DEFAULT_ESSENTIAL_ONLY: CookieConsentPreferences = {
  version: COOKIE_CONSENT_VERSION,
  essential: true,
  functional: false,
  analytics: false,
  acceptedAt: new Date().toISOString(),
};

export const DEFAULT_ACCEPT_ALL: CookieConsentPreferences = {
  version: COOKIE_CONSENT_VERSION,
  essential: true,
  functional: true,
  analytics: true,
  acceptedAt: new Date().toISOString(),
};

function normalizePreferences(raw: Partial<CookieConsentPreferences> | null): CookieConsentPreferences | null {
  if (!raw || raw.version !== COOKIE_CONSENT_VERSION || raw.essential !== true) {
    return null;
  }
  return {
    version: COOKIE_CONSENT_VERSION,
    essential: true,
    functional: Boolean(raw.functional),
    analytics: Boolean(raw.analytics),
    acceptedAt: raw.acceptedAt || new Date().toISOString(),
  };
}

export function readCookieConsent(): CookieConsentPreferences | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    return normalizePreferences(JSON.parse(raw) as CookieConsentPreferences);
  } catch {
    return null;
  }
}

export function writeCookieConsent(prefs: CookieConsentPreferences): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(prefs));
  window.dispatchEvent(new CustomEvent('lms:cookie-consent-changed', { detail: prefs }));
}

export function clearCookieConsent(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(COOKIE_CONSENT_STORAGE_KEY);
  window.dispatchEvent(new CustomEvent('lms:cookie-consent-changed', { detail: null }));
}

export function hasCookieConsentChoice(): boolean {
  return readCookieConsent() !== null;
}

export function isAnalyticsAllowed(): boolean {
  return readCookieConsent()?.analytics ?? false;
}

export function isFunctionalAllowed(): boolean {
  return readCookieConsent()?.functional ?? false;
}
