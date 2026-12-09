import { z } from 'zod'

/**
 * 截图 (design doc §9.11.3, batch C): a global shortcut freezes the screen under the
 * pointer, the reader drags a rectangle, and the crop lands on the clipboard and in
 * 保存位置.
 *
 * The capture preview is a whole-display PNG because Electron's desktopCapturer
 * answers one bitmap per screen and nothing finer. The renderer owns the selection
 * and does the crop on a canvas — a nativeImage.crop would have to negotiate DIP
 * versus physical pixels, which is exactly the arithmetic that goes wrong on a
 * 125 % display.
 */

export const screenshotStateSchema = z.object({
  /** The frozen screen as a `data:image/png` URL, at physical pixel size. */
  image: z.string().min(1),
  /** The image's natural size; the renderer scales its overlay from these. */
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})
export type ScreenshotState = z.infer<typeof screenshotStateSchema>

export const screenshotInvokeChannels = [
  'screenshot:state',
  'screenshot:capture',
  'screenshot:cancel',
] as const

export const screenshotInvokeSchemas = {
  /** What the overlay draws; asked once when its window loads. */
  'screenshot:state': { request: z.void(), response: screenshotStateSchema },
  /**
   * The selection, already cropped and encoded by the renderer (base64 PNG).
   * Main writes it next to 保存位置 and puts it on the clipboard.
   */
  'screenshot:capture': {
    request: z.object({ png: z.string().min(1).max(40_000_000) }),
    response: z.object({ copied: z.boolean(), saved: z.boolean() }),
  },
  'screenshot:cancel': { request: z.void(), response: z.void() },
}
