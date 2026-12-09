import { z } from 'zod'

/**
 * 登录设备 (design doc §9.11.3): the sessions Telegram says are signed in.
 *
 * A session is TDLib's own shape narrowed to what the list draws: the device
 * name, the app and system it runs, where it connected from, and when it was last
 * active. The id is an opaque string and is never parsed — it goes back verbatim
 * to `terminateSession`.
 */

export const sessionKindSchema = z.enum(['phone', 'tablet', 'desktop', 'web', 'other'])
export type SessionKind = z.infer<typeof sessionKindSchema>

export const sessionDeviceSchema = z.object({
  id: z.string().min(1),
  /** The session this client is using; it can never be terminated from here. */
  current: z.boolean(),
  /** Not confirmed from another session yet (TDLib shows a confirmation hint). */
  unconfirmed: z.boolean(),
  /** The device model, or the application name when TDLib has none. */
  name: z.string().min(1),
  /** "WeGram 0.1.2", "Telegram iOS 11.11" — application name plus version. */
  application: z.string(),
  /** "Windows 11", "iOS 18.2" — platform plus system version. */
  platform: z.string(),
  kind: sessionKindSchema,
  /** A human-readable place, or an empty string when the IP has no location. */
  location: z.string(),
  ip: z.string(),
  /** Unix seconds; 0 means TDLib never saw it active. */
  lastActiveAt: z.number().int().nonnegative(),
  loggedInAt: z.number().int().nonnegative(),
})
export type SessionDevice = z.infer<typeof sessionDeviceSchema>

export const sessionsStateSchema = z.object({
  /** TDLib's order, which the official clients keep: current session first. */
  sessions: z.array(sessionDeviceSchema),
  /** Days of inactivity before Telegram ends a session (1–366). */
  inactiveTtlDays: z.number().int().nonnegative(),
})
export type SessionsState = z.infer<typeof sessionsStateSchema>

/**
 * `sessions:terminateOthers` maps to TDLib's `terminateAllOtherSessions`: the
 * official client's 退出所有其他设备. The current session is never included.
 */
export const sessionInvokeChannels = [
  'sessions:list',
  'sessions:terminate',
  'sessions:terminateOthers',
] as const

export const sessionInvokeSchemas = {
  'sessions:list': { request: z.void(), response: sessionsStateSchema },
  'sessions:terminate': {
    request: z.object({ id: z.string().min(1) }),
    response: z.void(),
  },
  'sessions:terminateOthers': { request: z.void(), response: z.void() },
}
