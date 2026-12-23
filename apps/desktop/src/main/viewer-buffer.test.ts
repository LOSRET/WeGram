import { describe, expect, it } from 'vitest'

import { ViewerBufferedCache } from './viewer-buffer'

describe('ViewerBufferedCache', () => {
  it('returns copies of the runs remembered for a file', () => {
    const cache = new ViewerBufferedCache()
    const source = [{ start: 0.1, end: 0.4 }]
    cache.set(7, source)
    const original = source[0]
    if (original) original.start = 0.9

    const first = cache.get(7)
    expect(first).toEqual([{ start: 0.1, end: 0.4 }])
    const returned = first[0]
    if (returned) returned.end = 0.8
    expect(cache.get(7)).toEqual([{ start: 0.1, end: 0.4 }])
  })

  it('deletes a file entry when nothing is buffered', () => {
    const cache = new ViewerBufferedCache()
    cache.set(7, [{ start: 0, end: 0.5 }])
    cache.set(7, [])
    expect(cache.get(7)).toEqual([])
  })

  it('keeps only the most recently used files', () => {
    const cache = new ViewerBufferedCache(2)
    cache.set(1, [{ start: 0, end: 0.2 }])
    cache.set(2, [{ start: 0, end: 0.3 }])
    expect(cache.get(1)).toHaveLength(1)
    cache.set(3, [{ start: 0, end: 0.4 }])
    expect(cache.get(2)).toEqual([])
    expect(cache.get(1)).toHaveLength(1)
    expect(cache.get(3)).toHaveLength(1)
  })

  it('forgets every file when the media cache is dropped', () => {
    const cache = new ViewerBufferedCache()
    cache.set(1, [{ start: 0, end: 0.2 }])
    cache.set(2, [{ start: 0.5, end: 0.6 }])
    cache.clear()
    expect(cache.get(1)).toEqual([])
    expect(cache.get(2)).toEqual([])
  })
})
