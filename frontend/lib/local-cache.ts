export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;

export interface CacheEntry<T> {
  data: T;
  cachedAt: number;
}

export interface CacheReadResult<T> {
  data: T;
  stale: boolean;
}

/** Session-scoped in-memory cache (not persisted — avoids localStorage XSS reads). */
const memoryStore = new Map<string, CacheEntry<unknown>>();

export function readLocalCache<T>(
  key: string,
  ttlMs: number = DEFAULT_CACHE_TTL_MS
): CacheReadResult<T> | null {
  const entry = memoryStore.get(key);
  if (!entry) return null;

  return {
    data: entry.data as T,
    stale: Date.now() - entry.cachedAt > ttlMs,
  };
}

export function writeLocalCache<T>(key: string, data: T): void {
  memoryStore.set(key, {
    data,
    cachedAt: Date.now(),
  });
}

export function removeLocalCache(key: string): void {
  memoryStore.delete(key);
}

export function removeLocalCacheByPrefix(prefix: string): void {
  for (const key of memoryStore.keys()) {
    if (key.startsWith(prefix)) {
      memoryStore.delete(key);
    }
  }
}

export function clearMemoryCache(): void {
  memoryStore.clear();
}
