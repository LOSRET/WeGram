import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  powerMonitor: {
    on: vi.fn(),
    removeListener: vi.fn(),
    getSystemIdleTime: vi.fn(() => 0),
  },
}))

import { createLockController } from './lock-controller'
import type { LockController } from './lock-controller'
import { UiDatabase } from './store/ui-db'

let dir = ''
let db: UiDatabase
let controller: LockController

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'wegram-lock-'))
  db = new UiDatabase(join(dir, 'ui.db'))
  db.open()
  controller = createLockController({
    uiDb: db,
    publish: vi.fn(),
    onLocked: vi.fn(),
  })
})

afterEach(() => {
  controller.dispose()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('local lock PIN attempts', () => {
  it('counts failed lock:set currentPin checks toward the same limit as unlock', () => {
    controller.set({ enabled: true, pin: '1234' })
    controller.lock()

    // Two wrong unlock attempts and three wrong lock:set attempts hit the limit.
    expect(() => controller.unlock('0000')).toThrow(/还可以尝试 4 次/)
    expect(() => controller.unlock('0000')).toThrow(/还可以尝试 3 次/)
    expect(() => controller.set({ enabled: false, currentPin: '0000' })).toThrow(/还可以尝试 2 次/)
    expect(() => controller.set({ enabled: true, pin: '9999', currentPin: '0000' })).toThrow(
      /还可以尝试 1 次/,
    )
    expect(() => controller.set({ enabled: false, currentPin: '0000' })).toThrow(/尝试次数过多/)

    // Even the right PIN is refused while blocked, and the lock stays on.
    expect(() => controller.set({ enabled: false, currentPin: '1234' })).toThrow(/尝试次数过多/)
    expect(controller.state()).toMatchObject({ enabled: true, locked: true })
  })

  it('answers rate_limited with a retry delay on the fifth failure', () => {
    controller.set({ enabled: true, pin: '1234' })
    controller.lock()
    for (let attempt = 0; attempt < 4; attempt += 1) {
      expect(() => controller.set({ enabled: false, currentPin: '0000' })).toThrow()
    }
    try {
      controller.set({ enabled: false, currentPin: '0000' })
      throw new Error('expected the fifth attempt to be rate limited')
    } catch (error) {
      expect(error).toMatchObject({ code: 'rate_limited', retryAfter: 30 })
    }
  })
})
