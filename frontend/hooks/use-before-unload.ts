import { useEffect } from 'react';

const DEFAULT_MESSAGE =
  'A video upload is in progress. If you leave now, the upload may be interrupted.';

/**
 * Shows the browser leave confirmation when `active` is true (tab close, refresh, or navigate away).
 * Modern browsers display a generic message; custom text may be ignored.
 */
export function useBeforeUnload(active: boolean, message = DEFAULT_MESSAGE) {
  useEffect(() => {
    if (!active || typeof window === 'undefined') return;

    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = message;
      return message;
    };

    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [active, message]);
}
