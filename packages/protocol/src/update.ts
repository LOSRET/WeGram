import { z } from 'zod'

/**
 * 关于 → 检查更新 (design doc §9.11.3).
 *
 * The app has no updater of its own: the release workflow publishes an NSIS
 * installer on GitHub, so 检查更新 only compares the running version with the
 * latest published tag and points at the release page. Downloading and running an
 * installer is deliberately left to the reader (and to the browser).
 */

export const updateCheckSchema = z.object({
  /** The version this build runs, from `app.getVersion()`. */
  currentVersion: z.string(),
  /** The newest published tag, without its leading `v`; null when none exists. */
  latestVersion: z.string().nullable(),
  /** `latestVersion` is newer than `currentVersion`. */
  available: z.boolean(),
  /** The release page to open; null when the check found no release. */
  url: z.string().nullable(),
  /** The release notes, trimmed for the panel; null when the release has none. */
  notes: z.string().nullable(),
  /** Unix seconds; the panel prints when it last asked. */
  checkedAt: z.number().int(),
})
export type UpdateCheck = z.infer<typeof updateCheckSchema>

export const updateInvokeChannels = ['update:check', 'update:open'] as const

export const updateInvokeSchemas = {
  'update:check': { request: z.void(), response: updateCheckSchema },
  /** 打开发布页: the browser opens GitHub Releases; nothing is downloaded here. */
  'update:open': { request: z.void(), response: z.void() },
}
