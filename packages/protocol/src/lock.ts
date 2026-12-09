import { z } from 'zod'

/**
 * 本地锁 (design doc §9.11.3): a PIN this installation asks for before it shows the
 * account.
 *
 * It is local state, not account state — the same account on a work laptop and a
 * home desktop should not share a lock — so it lives in `ui.db` with a scrypt
 * hash and never leaves this machine. TDLib knows nothing about it, and it is not
 * a substitute for 两步验证: the session behind it is still signed in.
 */

/** The auto-lock choices, in minutes; 0 means 「只在手动锁定和启动时」. */
export const lockAutoMinutesSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(5),
  z.literal(15),
  z.literal(30),
])
export type LockAutoMinutes = z.infer<typeof lockAutoMinutesSchema>

export const DEFAULT_LOCK_AUTO_MINUTES: LockAutoMinutes = 5

export const lockStateSchema = z.object({
  enabled: z.boolean(),
  autoLockMinutes: lockAutoMinutesSchema,
  /** The shell is behind its lock screen right now. */
  locked: z.boolean(),
})
export type LockState = z.infer<typeof lockStateSchema>

/**
 * The lock channels. `lock:set` covers all four writes — enable, change the PIN,
 * disable and change the idle delay — because they share one validation step
 * (a disable and a PIN change both need the current PIN).
 */
export const lockInvokeChannels = ['lock:get', 'lock:set', 'lock:unlock', 'lock:lock'] as const

/** A PIN is 4–8 digits: long enough to matter, short enough to type on a lock screen. */
export const lockPinSchema = z.string().regex(/^\d{4,8}$/)

export const lockInvokeSchemas = {
  'lock:get': { request: z.void(), response: lockStateSchema },
  'lock:set': {
    request: z.object({
      enabled: z.boolean(),
      /** The new PIN; required when turning the lock on or changing it. */
      pin: lockPinSchema.optional(),
      /** The PIN in force; required to turn the lock off or replace the PIN. */
      currentPin: z.string().max(32).optional(),
      autoLockMinutes: lockAutoMinutesSchema.optional(),
    }),
    response: lockStateSchema,
  },
  'lock:unlock': {
    request: z.object({ pin: z.string().max(32) }),
    response: lockStateSchema,
  },
  'lock:lock': { request: z.void(), response: lockStateSchema },
}
