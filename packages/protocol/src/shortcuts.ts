import { z } from 'zod'

/**
 * 快捷键 (design doc §9.11.3).
 *
 * Two global accelerators, registered through Electron's globalShortcut: 唤出主窗口
 * raises the shell (or the login window while signed out) and 截图 starts the
 * screen capture. The values are Electron accelerator strings ("Control+Alt+W");
 * null means that shortcut is off, which is what the panel shows when another
 * program owns the default.
 *
 * 恢复默认 is one row and one call: both shortcuts go back to their defaults
 * together, so a reader who broke one of them does not have to fix the other by
 * hand.
 */

export const DEFAULT_SUMMON_SHORTCUT = 'Control+Alt+W'
/** WeChat's own screenshot key; it is also the one readers already know. */
export const DEFAULT_SCREENSHOT_SHORTCUT = 'Alt+A'

export const shortcutsStateSchema = z.object({
  summon: z.string().nullable(),
  screenshot: z.string().nullable(),
})
export type ShortcutsState = z.infer<typeof shortcutsStateSchema>

export const shortcutInvokeChannels = ['shortcuts:get', 'shortcuts:set', 'shortcuts:reset'] as const

export const shortcutInvokeSchemas = {
  'shortcuts:get': { request: z.void(), response: shortcutsStateSchema },
  /**
   * Registers first, then persists: a shortcut another program already owns must
   * come back as an error with the old one still working. A missing field is left
   * as it is; null turns that shortcut off.
   */
  'shortcuts:set': {
    request: z
      .object({
        summon: z.string().min(1).nullable().optional(),
        screenshot: z.string().min(1).nullable().optional(),
      })
      .refine((value) => value.summon !== undefined || value.screenshot !== undefined, {
        message: '没有要修改的快捷键',
      }),
    response: shortcutsStateSchema,
  },
  /** Both shortcuts back to their defaults. */
  'shortcuts:reset': { request: z.void(), response: shortcutsStateSchema },
}
