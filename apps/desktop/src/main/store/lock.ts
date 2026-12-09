import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

import { DEFAULT_LOCK_AUTO_MINUTES, lockAutoMinutesSchema } from '@wegram/protocol'
import type { LockAutoMinutes } from '@wegram/protocol'

import type { UiDatabase } from './ui-db'

/**
 * 本地锁 (design doc §9.11.3): the PIN this installation asks for before it shows
 * the account.
 *
 * Only a scrypt hash is stored — never the PIN — and the hash lives in `ui.db`
 * beside the other local preferences. A lost PIN is not recoverable, which is the
 * point: it guards a signed-in session, and a reset would be a way around it.
 */

const ENABLED_KEY = 'lock.enabled'
const PIN_KEY = 'lock.pin'
const AUTO_KEY = 'lock.autoMinutes'
const SALT_BYTES = 16
const KEY_BYTES = 32

/** Hash format: `scrypt$<salt hex>$<key hex>`; the salt travels with the hash. */
export function hashPin(pin: string, salt = randomBytes(SALT_BYTES).toString('hex')): string {
  const key = scryptSync(pin, salt, KEY_BYTES).toString('hex')
  return `scrypt$${salt}$${key}`
}

/**
 * Constant-time comparison of a typed PIN against a stored hash. A malformed or
 * missing hash answers false instead of throwing: a corrupt row must show the lock
 * screen, not crash the window that asks.
 */
export function verifyPinHash(pin: string, stored: string): boolean {
  const [scheme, salt, expected] = stored.split('$')
  if (scheme !== 'scrypt' || !salt || !expected) return false
  let actual: Buffer
  try {
    actual = scryptSync(pin, salt, KEY_BYTES)
  } catch {
    return false
  }
  const expectedBytes = Buffer.from(expected, 'hex')
  if (expectedBytes.length !== actual.length) return false
  return timingSafeEqual(actual, expectedBytes)
}

export interface LockPrefs {
  enabled: boolean
  autoLockMinutes: LockAutoMinutes
}

/**
 * The stored preference. `enabled` also requires a hash: a row that says "on"
 * without one would paint a switch the reader can never get past.
 */
/**
 * The stored 自动锁定 row. An absent row means "never chosen" and must fall back to
 * the default: reading it through `Number(null)` turned it into 0, which is the
 * 「不自动锁定」 option, so a fresh lock painted itself as never auto-locking.
 */
export function storedAutoLock(raw: string | null | undefined): LockAutoMinutes {
  if (raw === null || raw === undefined || raw.trim() === '') return DEFAULT_LOCK_AUTO_MINUTES
  const parsed = lockAutoMinutesSchema.safeParse(Number(raw))
  return parsed.success ? parsed.data : DEFAULT_LOCK_AUTO_MINUTES
}

export function getLockPrefs(uiDb: UiDatabase | null): LockPrefs {
  return {
    enabled: uiDb?.getSetting(ENABLED_KEY) === 'on' && Boolean(uiDb?.getSetting(PIN_KEY)),
    autoLockMinutes: storedAutoLock(uiDb?.getSetting(AUTO_KEY)),
  }
}

export function getPinHash(uiDb: UiDatabase | null): string {
  return uiDb?.getSetting(PIN_KEY) ?? ''
}

export function setPinHash(uiDb: UiDatabase, hash: string): void {
  uiDb.setSetting(PIN_KEY, hash)
}

export function setLockEnabled(uiDb: UiDatabase, enabled: boolean): void {
  uiDb.setSetting(ENABLED_KEY, enabled ? 'on' : 'off')
}

export function clearLockPin(uiDb: UiDatabase): void {
  uiDb.setSetting(PIN_KEY, '')
}

export function setAutoLockMinutes(uiDb: UiDatabase, minutes: LockAutoMinutes): void {
  uiDb.setSetting(AUTO_KEY, String(minutes))
}
