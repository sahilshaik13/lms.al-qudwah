'use client';

import { useEffect, useState } from 'react';
import { Analytics } from '@vercel/analytics/next';
import { isAnalyticsAllowed } from '@/lib/cookie-consent';
import { usePageAnalytics } from '@/hooks/use-page-analytics';

export function ConditionalAnalytics() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const sync = () => setEnabled(isAnalyticsAllowed());
    sync();
    window.addEventListener('lms:cookie-consent-changed', sync);
    return () => window.removeEventListener('lms:cookie-consent-changed', sync);
  }, []);

  usePageAnalytics();

  if (!enabled || process.env.NODE_ENV !== 'production') return null;
  if (process.env.NEXT_PUBLIC_VERCEL_WEB_ANALYTICS !== 'true') return null;
  return <Analytics />;
}
