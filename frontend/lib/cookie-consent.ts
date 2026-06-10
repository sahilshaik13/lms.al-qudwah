import { getApiBaseUrl } from '@/lib/backend-health';

export const COOKIE_CONSENT_STORAGE_KEY = 'lms:cookie-consent';
export const DEVICE_ID_STORAGE_KEY = 'lms:device-id';
export const DEVICE_ID_COOKIE = 'lms_device_id';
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

function normalizePreferences(raw: Partial<CookieConsentPreferences> | null): CookieConsentPreferences | null {
  if (!raw || raw.version !== COOKIE_CONSENT_VERSION || raw.essential !== true) {
    return null;
  }
  return {
    version: COOKIE_CONSENT_VERSION,
    essential: true,
    functional: Boolean(raw.functional),
    analytics: Boolean(raw.analytics),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

function readDeviceIdCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${DEVICE_ID_COOKIE}=`));
  if (!match) return null;
  const value = decodeURIComponent(match.slice(DEVICE_ID_COOKIE.length + 1));
  return value || null;
}

function writeDeviceIdCookie(deviceId: string): void {
  if (typeof document === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${DEVICE_ID_COOKIE}=${encodeURIComponent(deviceId)}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax${secure}`;
}

/** Stable per-browser identifier used to recall cookie consent from the database. */
export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return '';

  const fromStorage = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (fromStorage) {
    writeDeviceIdCookie(fromStorage);
    return fromStorage;
  }

  const fromCookie = readDeviceIdCookie();
  if (fromCookie) {
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, fromCookie);
    return fromCookie;
  }

  const created =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

  localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
  writeDeviceIdCookie(created);
  return created;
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

function writeCookieConsentLocal(prefs: CookieConsentPreferences): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(prefs));
  window.dispatchEvent(new CustomEvent('lms:cookie-consent-changed', { detail: prefs }));
}

async function fetchConsentFromServer(deviceId: string): Promise<CookieConsentPreferences | null> {
  try {
    const params = new URLSearchParams({ device_id: deviceId });
    const res = await fetch(`${getApiBaseUrl()}/consent?${params.toString()}`, {
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as CookieConsentPreferences | null;
    if (!data) return null;
    return normalizePreferences({
      version: data.version,
      essential: true,
      functional: data.functional,
      analytics: data.analytics,
      updatedAt: data.updatedAt ?? (data as { updated_at?: string }).updated_at,
    });
  } catch {
    return null;
  }
}

async function saveConsentToServer(prefs: CookieConsentPreferences): Promise<void> {
  const deviceId = getOrCreateDeviceId();
  if (!deviceId) return;

  await fetch(`${getApiBaseUrl()}/consent`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      device_id: deviceId,
      version: prefs.version,
      functional: prefs.functional,
      analytics: prefs.analytics,
    }),
  });
}

/** Load consent from DB (by device id) into local storage. Returns true if a choice exists. */
export async function hydrateCookieConsentFromServer(): Promise<boolean> {
  if (typeof window === 'undefined') return hasCookieConsentChoice();

  if (hasCookieConsentChoice()) {
    return true;
  }

  getOrCreateDeviceId();
  const remote = await fetchConsentFromServer(getOrCreateDeviceId());
  if (!remote) {
    return false;
  }

  writeCookieConsentLocal(remote);
  return true;
}

export function writeCookieConsent(
  prefs: CookieConsentPreferences,
  options?: { skipServerSync?: boolean }
): void {
  writeCookieConsentLocal(prefs);
  if (!options?.skipServerSync) {
    void saveConsentToServer(prefs).catch(() => {
      // Local consent still applies if the API is offline.
    });
  }
}

export async function persistCookieConsent(prefs: CookieConsentPreferences): Promise<void> {
  writeCookieConsentLocal(prefs);
  try {
    await saveConsentToServer(prefs);
  } catch {
    // Keep local choice even when offline.
  }
}

/** Re-save current local consent (e.g. after login) to attach the user account. */
export async function syncCookieConsentWithServer(): Promise<void> {
  const prefs = readCookieConsent();
  if (!prefs) return;
  try {
    await saveConsentToServer(prefs);
  } catch {
    // ignore
  }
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
