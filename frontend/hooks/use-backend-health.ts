'use client';

import { useCallback, useEffect, useState } from 'react';
import { BackendHealth, checkBackendHealth } from '@/lib/backend-health';

export function useBackendHealth(pollMs = 15000) {
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [checking, setChecking] = useState(true);

  const refresh = useCallback(async () => {
    setChecking(true);
    const result = await checkBackendHealth();
    setHealth(result);
    setChecking(false);
    return result;
  }, []);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => {
      void refresh();
    }, pollMs);
    return () => window.clearInterval(id);
  }, [pollMs, refresh]);

  return { health, checking, refresh, online: health?.ok ?? false };
}
