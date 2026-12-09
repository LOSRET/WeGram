import { z } from 'zod'

/**
 * 数据与存储's 自动下载 and 保存位置 (design doc §9.11.3).
 *
 * TDLib owns the download policy (getAutoDownloadSettingsPresets /
 * setAutoDownloadSettings) but exposes no way to read back which preset a
 * network type is set to — the official clients keep their own choice. We do the
 * same: the chosen preset per network lives in ui.db and is applied to TDLib on
 * change and once per signed-in session, so the panel can paint a value it really
 * wrote instead of guessing.
 */

export const autoDownloadNetworkSchema = z.enum(['wifi', 'mobile', 'roaming'])
export type AutoDownloadNetwork = z.infer<typeof autoDownloadNetworkSchema>

export const autoDownloadPresetSchema = z.enum(['off', 'low', 'medium', 'high'])
export type AutoDownloadPreset = z.infer<typeof autoDownloadPresetSchema>

/**
 * One choice per network type. The defaults are TDLib's documented expectation
 * (high on Wi-Fi, medium on mobile, low while roaming), so an install that never
 * touches the group behaves like the official client.
 */
export const DEFAULT_AUTO_DOWNLOAD = {
  wifi: 'high',
  mobile: 'medium',
  roaming: 'low',
} as const

export const autoDownloadStateSchema = z.object({
  wifi: autoDownloadPresetSchema,
  mobile: autoDownloadPresetSchema,
  roaming: autoDownloadPresetSchema,
})
export type AutoDownloadState = z.infer<typeof autoDownloadStateSchema>

/** What 数据与存储 reads: the three presets plus where 保存 starts. */
export const downloadsStateSchema = z.object({
  auto: autoDownloadStateSchema,
  /** The folder save dialogs start in; null means the OS default. */
  savePath: z.string().nullable(),
})
export type DownloadsState = z.infer<typeof downloadsStateSchema>

/**
 * 保存位置 is a folder picker, so the path is chosen in main and only shown here:
 * the renderer never gets a free-form filesystem input. A canceled dialog answers
 * path: null and leaves the stored folder alone.
 */
export const downloadsInvokeChannels = [
  'downloads:get',
  'downloads:setAuto',
  'downloads:pickPath',
  'downloads:clearPath',
] as const

export const downloadsInvokeSchemas = {
  'downloads:get': { request: z.void(), response: downloadsStateSchema },
  'downloads:setAuto': {
    request: z.object({
      network: autoDownloadNetworkSchema,
      preset: autoDownloadPresetSchema,
    }),
    /** The state after the write, so the three rows repaint together. */
    response: downloadsStateSchema,
  },
  'downloads:pickPath': {
    request: z.void(),
    response: z.object({ path: z.string().nullable() }),
  },
  /** Back to the OS default folder (the row's 默认 button). */
  'downloads:clearPath': { request: z.void(), response: downloadsStateSchema },
}
