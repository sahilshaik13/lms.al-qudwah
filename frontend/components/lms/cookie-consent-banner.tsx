'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { MaterialIcon } from '@/components/lms/material-icon';
import { Switch } from '@/components/ui/switch';
import {
  COOKIE_CONSENT_VERSION,
  DEFAULT_ACCEPT_ALL,
  DEFAULT_ESSENTIAL_ONLY,
  hydrateCookieConsentFromServer,
  persistCookieConsent,
  readCookieConsent,
  type CookieConsentPreferences,
} from '@/lib/cookie-consent';
import { cookiePolicySections } from '@/lib/legal-content';
import { cn } from '@/lib/utils';

const COOKIE_CATEGORIES = [
  { key: 'essential', icon: 'lock', label: 'Essential', alwaysOn: true },
  { key: 'functional', icon: 'tune', label: 'Functional', alwaysOn: false },
  { key: 'analytics', icon: 'insights', label: 'Analytics', alwaysOn: false },
] as const;

function CategoryToggle({
  icon,
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  icon: string;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (value: boolean) => void;
}) {
  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-xl border p-4 transition-colors',
        disabled
          ? 'border-primary/20 bg-primary/5'
          : checked
            ? 'border-primary/30 bg-surface-container'
            : 'border-surface-variant bg-surface-container-low'
      )}
    >
      <div
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg',
          disabled ? 'bg-primary/15 text-primary' : 'bg-surface-container-high text-on-surface-variant'
        )}
      >
        <MaterialIcon name={icon} size={18} />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-3">
          <p className="font-semibold text-on-surface">{title}</p>
          {disabled ? (
            <span className="shrink-0 rounded-full bg-primary/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">
              Required
            </span>
          ) : (
            <Switch checked={checked} onCheckedChange={onChange} aria-label={`Toggle ${title}`} />
          )}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">{description}</p>
      </div>
    </div>
  );
}

export function CookieConsentBanner() {
  const [hydrated, setHydrated] = useState(false);
  const [visible, setVisible] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [functional, setFunctional] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [saving, setSaving] = useState(false);

  const applyPreferences = useCallback(async (prefs: CookieConsentPreferences) => {
    setSaving(true);
    try {
      await persistCookieConsent(prefs);
      setVisible(false);
      setShowSettings(false);
    } finally {
      setSaving(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void hydrateCookieConsentFromServer().then((hasChoice) => {
      if (cancelled) return;
      setVisible(!hasChoice);
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const openSettings = () => {
      const current = readCookieConsent();
      setFunctional(current?.functional ?? false);
      setAnalytics(current?.analytics ?? false);
      setShowSettings(true);
      setVisible(true);
    };

    const onDocClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-open-cookie-preferences]')) {
        event.preventDefault();
        openSettings();
      }
    };

    window.addEventListener('lms:open-cookie-preferences', openSettings);
    document.addEventListener('click', onDocClick);
    return () => {
      window.removeEventListener('lms:open-cookie-preferences', openSettings);
      document.removeEventListener('click', onDocClick);
    };
  }, []);

  if (!hydrated || !visible) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center p-4 sm:p-6">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" aria-hidden />

      <div
        className={cn(
          'relative w-full animate-in fade-in slide-in-from-bottom-4 duration-300',
          showSettings ? 'max-w-lg' : 'max-w-2xl'
        )}
        role="dialog"
        aria-modal="true"
        aria-label={showSettings ? 'Cookie preferences' : 'Cookie consent'}
      >
        <div className="overflow-hidden rounded-2xl border border-outline-variant/60 bg-surface-container-high shadow-[0_24px_80px_rgba(0,0,0,0.55)] ring-1 ring-primary/10">
          {!showSettings ? (
            <div className="p-5 sm:p-6">
              {/* Header */}
              <div className="flex gap-4">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/20">
                  <MaterialIcon name="cookie" size={22} />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-base font-semibold tracking-tight text-on-surface sm:text-lg">
                    Cookies on Al-Qudwah
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-on-surface-variant">
                    We use essential cookies for secure login. With your permission we also use optional
                    cookies for UI preferences and privacy-friendly analytics.
                  </p>
                </div>
              </div>

              {/* Category preview */}
              <div className="mt-4 flex flex-wrap gap-2">
                {COOKIE_CATEGORIES.map((cat) => (
                  <span
                    key={cat.key}
                    className="inline-flex items-center gap-1.5 rounded-full border border-surface-variant bg-surface-container-low px-2.5 py-1 text-[11px] font-medium text-on-surface-variant"
                  >
                    <MaterialIcon name={cat.icon} size={13} className="text-primary/80" />
                    {cat.label}
                    {cat.alwaysOn && (
                      <span className="text-[9px] uppercase tracking-wider text-primary">· on</span>
                    )}
                  </span>
                ))}
              </div>

              <p className="mt-3 text-xs text-on-surface-variant/80">
                Read our{' '}
                <Link href="/privacy" className="font-medium text-primary underline-offset-2 hover:underline">
                  Privacy Policy
                </Link>{' '}
                and{' '}
                <Link href="/cookies" className="font-medium text-primary underline-offset-2 hover:underline">
                  Cookie Policy
                </Link>
                .
              </p>

              {/* Actions */}
              <div className="mt-5 flex flex-col-reverse gap-2 border-t border-surface-variant/80 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void applyPreferences(DEFAULT_ESSENTIAL_ONLY)}
                  className="px-1 py-2.5 text-center text-sm font-medium text-on-surface-variant transition-colors hover:text-on-surface disabled:opacity-50 sm:text-left"
                >
                  Essential only
                </button>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => {
                      setFunctional(true);
                      setAnalytics(false);
                      setShowSettings(true);
                    }}
                    className="inline-flex items-center justify-center rounded-full border border-surface-variant bg-surface-container px-5 py-2.5 text-sm font-semibold text-on-surface transition-colors hover:border-primary/40 hover:bg-surface-container-low"
                  >
                    <MaterialIcon name="tune" size={16} className="me-1.5 opacity-70" />
                    Customize
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void applyPreferences(DEFAULT_ACCEPT_ALL)}
                    className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary shadow-[0_0_20px_rgba(126,217,158,0.25)] transition-all hover:bg-primary-fixed-dim hover:shadow-[0_0_28px_rgba(126,217,158,0.35)] disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : 'Allow all cookies'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold tracking-tight text-on-surface sm:text-lg">
                    Cookie preferences
                  </h2>
                  <p className="mt-1 text-xs text-on-surface-variant">
                    Choose which optional cookies we may use. Essential cookies cannot be disabled.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface"
                  aria-label="Back to summary"
                >
                  <MaterialIcon name="close" size={18} />
                </button>
              </div>

              <div className="mt-4 space-y-2.5">
                <CategoryToggle
                  icon="lock"
                  title="Essential"
                  description={cookiePolicySections[1]?.paragraphs[0] ?? 'Required for login and security.'}
                  checked
                  disabled
                />
                <CategoryToggle
                  icon="tune"
                  title="Functional"
                  description={cookiePolicySections[2]?.paragraphs[0] ?? 'UI preferences and admin drafts.'}
                  checked={functional}
                  onChange={setFunctional}
                />
                <CategoryToggle
                  icon="insights"
                  title="Analytics"
                  description={cookiePolicySections[3]?.paragraphs[0] ?? 'Aggregated usage metrics.'}
                  checked={analytics}
                  onChange={setAnalytics}
                />
              </div>

              <div className="mt-5 flex flex-col-reverse gap-2 border-t border-surface-variant/80 pt-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void applyPreferences({
                      version: COOKIE_CONSENT_VERSION,
                      essential: true,
                      functional: false,
                      analytics: false,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="inline-flex items-center justify-center rounded-full border border-surface-variant px-5 py-2.5 text-sm font-semibold text-on-surface-variant transition-colors hover:border-primary/30 hover:text-on-surface disabled:opacity-50"
                >
                  Essential only
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void applyPreferences({
                      version: COOKIE_CONSENT_VERSION,
                      essential: true,
                      functional,
                      analytics,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary shadow-[0_0_20px_rgba(126,217,158,0.25)] transition-all hover:bg-primary-fixed-dim disabled:opacity-50"
                >
                  {saving ? 'Saving…' : 'Save preferences'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
