import type { StorageState } from '@wegram/protocol'
import { describe, expect, it } from 'vitest'

import { createStorageStateCache } from './storage-cache'

function state(bytes: number): StorageState {
  return {
    usage: {
      mediaSize: bytes,
      mediaCount: bytes > 0 ? 1 : 0,
      databaseSize: 0,
      buckets: bytes > 0 ? [{ kind: 'photo', size: bytes, count: 1 }] : [],
    },
    limit: 'unlimited',
  }
}

describe('createStorageStateCache', () => {
  it('answers from memory until the TTL expires', async () => {
    let now = 1000
    let loads = 0
    const cache = createStorageStateCache(30_000, () => now)
    const load = async (): Promise<StorageState> => {
      loads += 1
      return state(loads)
    }

    expect(await cache.read(load)).toEqual(state(1))
    now += 29_999
    expect(await cache.read(load)).toEqual(state(1))
    expect(loads).toBe(1)

    now += 1
    expect(await cache.read(load)).toEqual(state(2))
    expect(loads).toBe(2)
  })

  it('coalesces concurrent reads into one load', async () => {
    let loads = 0
    const pending: { resolve?: (value: StorageState) => void } = {}
    const cache = createStorageStateCache(30_000, () => 0)
    const load = (): Promise<StorageState> => {
      loads += 1
      return new Promise<StorageState>((resolve) => {
        pending.resolve = resolve
      })
    }

    const first = cache.read(load)
    const second = cache.read(load)
    expect(loads).toBe(1)
    pending.resolve?.(state(7))
    expect(await first).toEqual(state(7))
    expect(await second).toEqual(state(7))
  })

  it('drops the entry on invalidate and lets a write seed a fresh one', async () => {
    let loads = 0
    const cache = createStorageStateCache(30_000, () => 0)
    const load = async (): Promise<StorageState> => {
      loads += 1
      return state(loads)
    }

    await cache.read(load)
    cache.invalidate()
    await cache.read(load)
    expect(loads).toBe(2)

    cache.seed(state(99))
    expect(await cache.read(load)).toEqual(state(99))
    expect(loads).toBe(2)
  })

  it('does not let a read that began before a write overwrite the write state', async () => {
    const pending: { resolve?: (value: StorageState) => void } = {}
    const cache = createStorageStateCache(30_000, () => 0)
    const slow = cache.read(
      () =>
        new Promise<StorageState>((resolve) => {
          pending.resolve = resolve
        }),
    )

    cache.invalidate()
    cache.seed(state(5))
    expect(await cache.read(async () => state(6))).toEqual(state(5))

    pending.resolve?.(state(1))
    await slow
    expect(await cache.read(async () => state(6))).toEqual(state(5))
  })
})
