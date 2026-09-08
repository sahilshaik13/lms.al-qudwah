'use client';

import { useEffect, useState } from 'react';
import type { LmsPublicRuntimeConfig } from '@/lib/lms-global-config';
import { fetchPublicRuntimeConfig } from '@/lib/runtime-config-client';

export function useRuntimeConfig() {
  const [config, setConfig] = useState<LmsPublicRuntimeConfig | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    void fetchPublicRuntimeConfig()
      .then((value) => {
        if (active) setConfig(value);
      })
      .catch(() => {
        if (active) setConfig(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return { config, loading };
}
