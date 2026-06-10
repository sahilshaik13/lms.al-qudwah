'use client';

import { useEffect, useState } from 'react';
import { Analytics } from '@vercel/analytics/next';
import { isAnalyticsAllowed } from '@/lib/cookie-consent';

export function ConditionalAnalytics() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const sync = () => setEnabled(isAnalyticsAllowed());
    sync();
    window.addEventListener('lms:cookie-consent-changed', sync);
    return () => window.removeEventListener('lms:cookie-consent-changed', sync);
  }, []);

  if (!enabled || process.env.NODE_ENV !== 'production') return null;
  return <Analytics />;
}
