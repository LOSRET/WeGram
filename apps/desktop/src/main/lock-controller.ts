import { powerMonitor } from 'electron'

import { AppError } from '@wegram/protocol'
import type { LockAutoMinutes, LockState } from '@wegram/protocol'

import {
  clearLockPin,
  getLockPrefs,
  getPinHash,
  hashPin,
  setAutoLockMinutes,
  setLockEnabled,
  setPinHash,
  verifyPinHash,
} from './store/lock'
import type { UiDatabase } from './store/ui-db'

/**
 * 本地锁's live half (design doc §9.11.3): whether the shell is behind its lock
 * screen, the auto-lock clock and the attempt rate limit.
 *
 * The PIN itself is never kept here: `unlock` compares against the scrypt hash in
 * `ui.db`, so this object holds no secret a memory dump could turn into a key.
 * Locking closes the auxiliary windows (settings, viewer, Mini App, 举报) through
 * `onLocked` — they would otherwise keep showing the account the lock covers.
 */

const MAX_ATTEMPTS = 5
const BLOCK_MS = 30_000
const IDLE_TICK_MS = 30_000
const PIN_PATTERN = /^\d{4,8}$/

export interface LockController {
  state(): LockState
  set(input: {
    enabled: boolean
    pin?: string
    currentPin?: string
    autoLockMinutes?: LockAutoMinutes
  }): LockState
  unlock(pin: string): LockState
  lock(): LockState
  isLocked(): boolean
  dispose(): void
}

export function createLockController(deps: {
  uiDb: UiDatabase
  /** Broadcasts the new state; the shell's overlay follows it. */
  publish: (locked: boolean) => void
  /** Closes every window that shows the account the lock now covers. */
  onLocked: () => void
}): LockController {
  const initial = getLockPrefs(deps.uiDb)
  /** A locked app starts locked; the reader unlocks once per run. */
  let locked = initial.enabled
  let attempts = 0
  let blockedUntil = 0

  const state = (): LockState => {
    const prefs = getLockPrefs(deps.uiDb)
    return {
      enabled: prefs.enabled,
      autoLockMinutes: prefs.autoLockMinutes,
      locked: prefs.enabled && locked,
    }
  }

  const assertNotBlocked = (now: number): void => {
    if (now < blockedUntil) {
      const seconds = Math.max(1, Math.ceil((blockedUntil - now) / 1000))
      throw new AppError('rate_limited', `尝试次数过多，${seconds} 秒后再试`, seconds)
    }
  }

  const failAttempt = (now: number, message: string): never => {
    attempts += 1
    if (attempts >= MAX_ATTEMPTS) {
      attempts = 0
      blockedUntil = now + BLOCK_MS
      throw new AppError('rate_limited', '尝试次数过多，请 30 秒后再试', 30)
    }
    throw new AppError('invalid_payload', `${message}，还可以尝试 ${MAX_ATTEMPTS - attempts} 次`)
  }

  /**
   * Verifies a PIN against the stored hash and shares the attempt budget between
   * `unlock` and `lock:set` — otherwise changing or disabling the lock would be an
   * unlimited oracle for guessing the PIN.
   */
  const checkPin = (pin: string | undefined, message: string): void => {
    const now = Date.now()
    assertNotBlocked(now)
    const hash = getPinHash(deps.uiDb)
    if (!pin || !hash || !verifyPinHash(pin, hash)) failAttempt(now, message)
    attempts = 0
    blockedUntil = 0
  }

  const lock = (): LockState => {
    const prefs = getLockPrefs(deps.uiDb)
    if (!prefs.enabled || locked) return state()
    locked = true
    attempts = 0
    deps.onLocked()
    deps.publish(true)
    return state()
  }

  const unlock = (pin: string): LockState => {
    const prefs = getLockPrefs(deps.uiDb)
    if (!prefs.enabled) {
      locked = false
      return state()
    }
    if (!locked) return state()
    checkPin(pin, '密码不正确')
    locked = false
    deps.publish(false)
    return state()
  }

  const set = (input: {
    enabled: boolean
    pin?: string
    currentPin?: string
    autoLockMinutes?: LockAutoMinutes
  }): LockState => {
    const prefs = getLockPrefs(deps.uiDb)
    if (input.enabled) {
      if (!prefs.enabled) {
        if (!input.pin || !PIN_PATTERN.test(input.pin)) {
          throw new AppError('invalid_payload', '请设置 4–8 位数字密码')
        }
        setPinHash(deps.uiDb, hashPin(input.pin))
        setLockEnabled(deps.uiDb, true)
      } else if (input.pin !== undefined) {
        checkPin(input.currentPin, '当前密码不正确')
        if (!PIN_PATTERN.test(input.pin)) {
          throw new AppError('invalid_payload', '请设置 4–8 位数字密码')
        }
        setPinHash(deps.uiDb, hashPin(input.pin))
      }
    } else if (prefs.enabled) {
      checkPin(input.currentPin, '当前密码不正确')
      clearLockPin(deps.uiDb)
      setLockEnabled(deps.uiDb, false)
      locked = false
      attempts = 0
      blockedUntil = 0
      deps.publish(false)
    }
    if (input.autoLockMinutes !== undefined) {
      setAutoLockMinutes(deps.uiDb, input.autoLockMinutes)
    }
    return state()
  }

  /**
   * 离开后自动锁定. TDLib has no idea about this; the OS's idle clock is the only
   * honest source, and it also drives 「离开电脑」 on a locked workstation. The tick
   * is coarse on purpose: a lock screen does not need to appear within a second.
   */
  const timer = setInterval(() => {
    const prefs = getLockPrefs(deps.uiDb)
    if (!prefs.enabled || locked || prefs.autoLockMinutes === 0) return
    if (powerMonitor.getSystemIdleTime() >= prefs.autoLockMinutes * 60) lock()
  }, IDLE_TICK_MS)
  timer.unref?.()

  const onScreenLock = (): void => {
    lock()
  }
  powerMonitor.on('lock-screen', onScreenLock)
  powerMonitor.on('suspend', onScreenLock)

  return {
    state,
    set,
    unlock,
    lock,
    isLocked: () => state().locked,
    dispose: () => {
      clearInterval(timer)
      powerMonitor.removeListener('lock-screen', onScreenLock)
      powerMonitor.removeListener('suspend', onScreenLock)
    },
  }
}
