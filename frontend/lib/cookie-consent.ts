export const COOKIE_CONSENT_STORAGE_KEY = 'lms:cookie-consent';
export const COOKIE_CONSENT_VERSION = 1;

export type CookieCategory = 'essential' | 'functional' | 'analytics';

export interface CookieConsentPreferences {
  version: number;
  essential: true;
  functional: boolean;
  analytics: boolean;
  updatedAt: string;
}

export const DEFAULT_ESSENTIAL_ONLY: CookieConsentPreferences = {
  version: COOKIE_CONSENT_VERSION,
  essential: true,
  functional: false,
  analytics: false,
  updatedAt: new Date().toISOString(),
};

export const DEFAULT_ACCEPT_ALL: CookieConsentPreferences = {
  version: COOKIE_CONSENT_VERSION,
  essential: true,
  functional: true,
  analytics: true,
  updatedAt: new Date().toISOString(),
};

export function readCookieConsent(): CookieConsentPreferences | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CookieConsentPreferences;
    if (parsed.version !== COOKIE_CONSENT_VERSION) return null;
    if (parsed.essential !== true) return null;
    return {
      version: COOKIE_CONSENT_VERSION,
      essential: true,
      functional: Boolean(parsed.functional),
      analytics: Boolean(parsed.analytics),
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeCookieConsent(prefs: CookieConsentPreferences): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(prefs));
  window.dispatchEvent(new CustomEvent('lms:cookie-consent-changed', { detail: prefs }));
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
