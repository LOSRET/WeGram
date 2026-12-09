import { z } from 'zod'

/**
 * 账号与安全 → 编辑资料 (design doc §9.11.3): this account's own name, username and
 * bio, plus its profile photo.
 *
 * `Self` is the read-only identity the shell seeds its header from; this DTO is
 * the editable surface the settings window paints. They are separate because the
 * header needs three fields and the editor needs five, and a patch type would make
 * every header read look like a profile write.
 */

export const selfProfileSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  /** The active username without the leading `@`; empty when the account has none. */
  username: z.string(),
  /** TDLib's bio text; empty when the account has none. */
  bio: z.string(),
  phone: z.string().optional(),
  /** `wx-media://` URL of the profile photo; absent until it is downloaded. */
  avatarUrl: z.string().optional(),
})
export type SelfProfile = z.infer<typeof selfProfileSchema>

/**
 * What 编辑资料 writes. The panel sends every field it shows, so clearing the bio
 * or the username is an ordinary empty string — TDLib's own convention — rather
 * than a missing field that would mean "leave it alone".
 */
export const profileWriteSchema = z.object({
  firstName: z.string().min(1).max(64),
  lastName: z.string().max(64),
  /** 4–32 letters, digits or underscores; empty removes the username. */
  username: z
    .string()
    .max(32)
    .refine((value) => value === '' || /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(value), {
      message: '用户名需以字母开头，4–32 位字母、数字或下划线',
    }),
  /** TDLib rejects line feeds; 70 is the service's usual limit. */
  bio: z.string().max(255),
})
export type ProfileWrite = z.infer<typeof profileWriteSchema>

export const profileInvokeChannels = ['profile:get', 'profile:set', 'profile:pickPhoto'] as const

export const profileInvokeSchemas = {
  'profile:get': { request: z.void(), response: selfProfileSchema },
  'profile:set': { request: profileWriteSchema, response: selfProfileSchema },
  /**
   * 更换头像 opens main's image picker and applies the choice. A cancelled dialog
   * answers `profile: null` and leaves the current photo alone; the renderer never
   * sees a filesystem path.
   */
  'profile:pickPhoto': {
    request: z.void(),
    response: z.object({ profile: selfProfileSchema.nullable() }),
  },
}
