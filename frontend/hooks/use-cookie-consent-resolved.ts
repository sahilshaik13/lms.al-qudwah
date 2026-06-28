'use client';

import { useEffect, useState } from 'react';
import { hasCookieConsentChoice } from '@/lib/cookie-consent';

/** True once the visitor has saved a cookie consent choice (guests included). */
export function useCookieConsentResolved(): boolean {
  const [resolved, setResolved] = useState(false);

  useEffect(() => {
    const sync = () => setResolved(hasCookieConsentChoice());
    sync();
    window.addEventListener('lms:cookie-consent-changed', sync);
    return () => window.removeEventListener('lms:cookie-consent-changed', sync);
  }, []);

  return resolved;
}
