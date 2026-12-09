import { z } from 'zod'

/**
 * 两步验证 (design doc §9.11.3): the account's Telegram cloud password.
 *
 * TDLib calls it a password; the UI calls it 两步验证 because that is what it guards
 * — a second factor after the login code. The value is **write-only** across IPC:
 * the renderer sends a new password once, and every answer carries only what a
 * panel may paint (whether one is set, its hint, whether a recovery email exists).
 * Never add the password to a response "for convenience": it would end up in a
 * renderer heap and in every devtools screenshot of the panel.
 */

export const passwordStateSchema = z.object({
  /** True while a 2-step verification password is set. */
  hasPassword: z.boolean(),
  /** The hint the account stored; may be empty. */
  hint: z.string(),
  /** Whether a recovery email is configured (the address itself stays private). */
  hasRecoveryEmail: z.boolean(),
  /**
   * Unix seconds after which Telegram allows an immediate reset instead of
   * waiting out the recovery delay; 0 while no reset is pending.
   */
  pendingResetDate: z.number().int().nonnegative(),
})
export type PasswordState = z.infer<typeof passwordStateSchema>

/**
 * The 两步验证 channels. 设置 (set), 修改 (change) and 关闭 (remove) are one call:
 * TDLib's setPassword takes the old password, the new one and the hint, and an
 * empty new password removes it.
 */
export const passwordInvokeChannels = ['password:get', 'password:set'] as const

export const passwordInvokeSchemas = {
  'password:get': { request: z.void(), response: passwordStateSchema },
  'password:set': {
    request: z.object({
      /** TDLib's old_password; required to change or remove an existing password. */
      currentPassword: z.string().max(256).optional(),
      /** TDLib's new_password; an empty string removes 两步验证. */
      newPassword: z.string().max(256),
      hint: z.string().max(256).optional(),
    }),
    response: passwordStateSchema,
  },
}
