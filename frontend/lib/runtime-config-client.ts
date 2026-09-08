import type { LmsPublicRuntimeConfig } from '@/lib/lms-global-config';

const CACHE_VERSION_KEY = 'lms:global-config:cache-version';

let memoryConfig: LmsPublicRuntimeConfig | null = null;
let memoryFetchedAt = 0;
const MEMORY_TTL_MS = 60_000;

export async function fetchPublicRuntimeConfig(): Promise<LmsPublicRuntimeConfig> {
  const now = Date.now();
  if (memoryConfig && now - memoryFetchedAt < MEMORY_TTL_MS) {
    return memoryConfig;
  }

  const response = await fetch('/api/runtime-config', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error('Failed to load runtime config');
  }

  const config = (await response.json()) as LmsPublicRuntimeConfig;
  memoryConfig = config;
  memoryFetchedAt = now;
  return config;
}

/** Bump catalog_cache_version in Global Config to invalidate client caches instantly. */
export async function syncCatalogCacheVersion(
  invalidate: () => void
): Promise<LmsPublicRuntimeConfig> {
  const config = await fetchPublicRuntimeConfig();
  if (typeof window === 'undefined') {
    return config;
  }

  try {
    const stored = sessionStorage.getItem(CACHE_VERSION_KEY);
    if (stored && stored !== config.catalog_cache_version) {
      invalidate();
    }
    sessionStorage.setItem(CACHE_VERSION_KEY, config.catalog_cache_version);
  } catch {
    // Private mode / quota — skip version tracking.
  }

  return config;
}
