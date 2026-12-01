/**
 * In-Memory High-Performance Cache Utility for SVVV_Notes
 *
 * Provides sub-millisecond in-memory caching for read-heavy, slow, or aggregate queries
 * (such as homepage active subjects, latest notes, and sitemap XML).
 * Includes safe automatic TTL expiration, memory eviction limits, and pattern invalidation.
 */

class MemoryCache {
  constructor(maxEntries = 1000) {
    this.store = new Map();
    this.pending = new Map();
    this.maxEntries = maxEntries;
  }

  /**
   * Retrieve a value from the cache.
   * Returns undefined if key is missing or expired.
   */
  get(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;

    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    return entry.value;
  }

  /**
   * Set a key-value pair in cache with an optional TTL in seconds.
   */
  set(key, value, ttlSeconds = 300) {
    // Evict oldest entry if size limit reached
    if (this.store.size >= this.maxEntries) {
      const firstKey = this.store.keys().next().value;
      if (firstKey) this.store.delete(firstKey);
    }

    const expiresAt = ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
    this.pending.delete(key);
    this.store.set(key, { value, expiresAt });
  }

  /**
   * Delete a specific key.
   */
  del(key) {
    const wasPending = this.pending.delete(key);
    return this.store.delete(key) || wasPending;
  }

  /**
   * Invalidate all keys matching a prefix or wildcard pattern (e.g. "home:*", "notes:*").
   */
  invalidate(pattern) {
    if (!pattern) return;
    const regexPattern = new RegExp("^" + pattern.replace(/\*/g, ".*"));
    for (const entries of [this.store, this.pending]) {
      for (const key of entries.keys()) {
        if (regexPattern.test(key)) entries.delete(key);
      }
    }
  }

  /**
   * Clear all cached items.
   */
  clear() {
    this.store.clear();
    this.pending.clear();
  }

  /**
   * Cache-aside helper: returns cached value or executes fn(), caches the result, and returns it.
   */
  async wrap(key, ttlSeconds, fn) {
    const cached = this.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const existing = this.pending.get(key);
    if (existing) return existing;

    const request = Promise.resolve()
      .then(fn)
      .then((result) => {
        // Invalidation can discard a query while it is still running.
        if (this.pending.get(key) === request) this.set(key, result, ttlSeconds);
        return result;
      })
      .finally(() => {
        if (this.pending.get(key) === request) this.pending.delete(key);
      });

    this.pending.set(key, request);
    return request;
  }
}

const cache = new MemoryCache(500);

module.exports = cache;
