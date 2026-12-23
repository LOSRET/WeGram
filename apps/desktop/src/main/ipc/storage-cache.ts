import type { StorageState } from '@wegram/protocol'

/**
 * Short-lived cache for 数据与存储's exact storage statistics.
 *
 * `getStorageStatistics` walks the cache TDLib keeps for this account, so the
 * same question asked again a moment later should not trigger another walk.
 * Entries are scoped to one handler table (one active account): switching
 * accounts rebuilds the handlers and with them this cache.
 */
export interface StorageStateCache {
  /** Answer from memory while the TTL is fresh, coalescing concurrent loads. */
  read: (load: () => Promise<StorageState>) => Promise<StorageState>
  /** A write is starting: drop the answer and ignore reads that began before it. */
  invalidate: () => void
  /** A write's fresh answer replaces the cache. */
  seed: (state: StorageState) => void
}

export function createStorageStateCache(
  ttlMs: number,
  now: () => number = Date.now,
): StorageStateCache {
  let entry: { state: StorageState; at: number } | null = null
  let inflight: Promise<StorageState> | null = null
  /** Bumped by invalidate/seed so an older in-flight read cannot cache. */
  let epoch = 0

  return {
    read(load) {
      if (entry && now() - entry.at < ttlMs) return Promise.resolve(entry.state)
      if (inflight) return inflight
      const started = epoch
      const promise = load()
        .then((state) => {
          if (started === epoch) entry = { state, at: now() }
          return state
        })
        .finally(() => {
          if (inflight === promise) inflight = null
        })
      inflight = promise
      return promise
    },
    invalidate() {
      epoch += 1
      inflight = null
      entry = null
    },
    seed(state) {
      epoch += 1
      inflight = null
      entry = { state, at: now() }
    },
  }
}
