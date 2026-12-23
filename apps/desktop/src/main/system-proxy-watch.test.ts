import { afterEach, describe, expect, it, vi } from 'vitest'

import { createProxyChangeDetector, watchSystemProxy } from './system-proxy-watch'
import type { Logger } from './util'

const logger: Logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
}

describe('createProxyChangeDetector', () => {
  it('uses the first successful reading as the baseline', () => {
    const onChange = vi.fn()
    const observe = createProxyChangeDetector(onChange)
    observe('ProxyEnable REG_DWORD 0x1')
    expect(onChange).not.toHaveBeenCalled()
    observe('ProxyEnable REG_DWORD 0x1')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('fires only when the reading differs from the previous one', () => {
    const onChange = vi.fn()
    const observe = createProxyChangeDetector(onChange)
    observe('A')
    observe('B')
    observe('B')
    observe('A')
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('ignores failed reads without moving the baseline', () => {
    const onChange = vi.fn()
    const observe = createProxyChangeDetector(onChange)
    observe(null)
    observe('A')
    observe(null)
    observe('A')
    expect(onChange).not.toHaveBeenCalled()
    observe('B')
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})

describe('watchSystemProxy', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('fires when the registry answer changes', async () => {
    vi.useFakeTimers()
    const readings = ['A', 'A', 'B', 'B']
    let index = 0
    const read = vi.fn(async (): Promise<string | null> => readings[Math.min(index++, readings.length - 1)] ?? null)
    const onChange = vi.fn()
    const stop = watchSystemProxy({ read, enabled: () => true, onChange, logger, pollMs: 2000 })

    await vi.advanceTimersByTimeAsync(2000)
    expect(read).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(2000)
    expect(onChange).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(2000)
    expect(onChange).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(2000)
    expect(onChange).toHaveBeenCalledTimes(1)
    stop()
  })

  it('does not read while disabled and stops after dispose', async () => {
    vi.useFakeTimers()
    let enabled = false
    const read = vi.fn(async (): Promise<string | null> => 'A')
    const onChange = vi.fn()
    const stop = watchSystemProxy({ read, enabled: () => enabled, onChange, logger, pollMs: 2000 })

    await vi.advanceTimersByTimeAsync(6000)
    expect(read).not.toHaveBeenCalled()

    enabled = true
    await vi.advanceTimersByTimeAsync(2000)
    expect(read).toHaveBeenCalledTimes(1)

    stop()
    await vi.advanceTimersByTimeAsync(10000)
    expect(read).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()
  })
})
