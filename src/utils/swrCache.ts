interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const memoryCache = new Map<string, CacheEntry<any>>();
const inflightRequests = new Map<string, Promise<any>>();

export function getCachedValue<T>(key: string, maxAgeMs = 30_000): T | undefined {
  const entry = memoryCache.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.updatedAt > maxAgeMs) return undefined;
  return entry.data as T;
}

export function setCachedValue<T>(key: string, data: T): void {
  if (memoryCache.size > 200) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, { data, updatedAt: Date.now() });
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of Array.from(memoryCache.keys())) {
    if (key.startsWith(prefix)) memoryCache.delete(key);
  }
}

/** Stale-while-revalidate deduplicated fetch helper (coalesces concurrent identical reads). */
export async function swrFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: { ttlMs?: number; force?: boolean } = {}
): Promise<T> {
  const { ttlMs = 10_000, force = false } = options;
  if (!force) {
    const fresh = getCachedValue<T>(key, ttlMs);
    if (fresh !== undefined) return fresh;
  }

  const existing = inflightRequests.get(key);
  if (existing) return existing as Promise<T>;

  const p = fetcher()
    .then((data) => {
      setCachedValue(key, data);
      return data;
    })
    .finally(() => {
      inflightRequests.delete(key);
    });

  inflightRequests.set(key, p);
  return p;
}
