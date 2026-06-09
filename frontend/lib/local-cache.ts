export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;

export interface CacheEntry<T> {
  data: T;
  cachedAt: number;
}

export interface CacheReadResult<T> {
  data: T;
  stale: boolean;
}

export function readLocalCache<T>(
  key: string,
  ttlMs: number = DEFAULT_CACHE_TTL_MS
): CacheReadResult<T> | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as CacheEntry<T>;
    return {
      data: parsed.data,
      stale: Date.now() - parsed.cachedAt > ttlMs,
    };
  } catch {
    return null;
  }
}

export function writeLocalCache<T>(key: string, data: T): void {
  if (typeof window === 'undefined') return;

  const payload: CacheEntry<T> = {
    data,
    cachedAt: Date.now(),
  };

  localStorage.setItem(key, JSON.stringify(payload));
}

export function removeLocalCache(key: string): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(key);
}
