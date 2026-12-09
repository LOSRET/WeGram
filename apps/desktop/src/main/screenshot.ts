import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { AppError } from '@wegram/protocol'
import type { ScreenshotState } from '@wegram/protocol'
import {
  BrowserWindow,
  clipboard,
  ClipboardItem,
  desktopCapturer,
  nativeImage,
  screen,
} from 'electron'

import { createAppWindow, showWhenReady } from './app-window'
import { screenshotFileName } from './screenshot-name'
import { createLogger } from './util'

const logger = createLogger('screenshot')

/**
 * 截图 (design doc §9.11.3): the global shortcut freezes the display under the
 * pointer in a full-screen overlay; the reader drags a rectangle, and the crop is
 * written to 保存位置 and put on the clipboard.
 *
 * The overlay is one window over one display, because desktopCapturer answers one
 * bitmap per screen. The crop itself happens in the renderer's canvas: a
 * nativeImage.crop would have to convert DIP to physical pixels, and that is the
 * arithmetic that goes wrong on a 125 % display. Main receives a finished PNG, so
 * it can neither pick the wrong rectangle nor the wrong scale.
 */

let shotWindow: BrowserWindow | null = null
let shotState: ScreenshotState | null = null
let shotDir = ''

/** 截图: capture the display under the cursor and show the selection overlay. */
export async function startScreenshot(options: { saveDir: string }): Promise<void> {
  closeScreenshot()
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const width = Math.max(1, Math.round(display.size.width * display.scaleFactor))
  const height = Math.max(1, Math.round(display.size.height * display.scaleFactor))

  let sources: Electron.DesktopCapturerSource[]
  try {
    sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width, height },
    })
  } catch (error) {
    logger.warn(
      'screen capture failed:',
      error instanceof Error ? error.message : String(error),
    )
    return
  }
  const source =
    sources.find((candidate) => candidate.display_id === String(display.id)) ?? sources[0]
  if (!source || source.thumbnail.isEmpty()) {
    logger.warn('screen capture answered no usable source')
    return
  }
  const size = source.thumbnail.getSize()
  shotState = {
    image: source.thumbnail.toDataURL(),
    width: Math.max(1, size.width),
    height: Math.max(1, size.height),
  }
  shotDir = options.saveDir

  const win = createAppWindow({
    width: display.bounds.width,
    height: display.bounds.height,
    frameless: true,
    backgroundColor: '#000000',
    title: '截图',
    hash: 'screenshot',
  })
  shotWindow = win
  win.setBounds(display.bounds)
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setSkipTaskbar(true)
  win.setResizable(false)
  win.setMovable(false)
  win.setFullScreenable(false)
  win.setMenuBarVisibility(false)
  win.on('closed', () => {
    if (shotWindow === win) {
      shotWindow = null
      shotState = null
    }
  })
  showWhenReady(win, { raise: true, focus: true })
}

/** What the overlay draws. Its window exists only while a capture is in flight. */
export function screenshotState(): ScreenshotState {
  if (!shotState) throw new AppError('invalid_payload', '没有正在进行的截图')
  return shotState
}

/**
 * The finished crop: base64 PNG from the overlay's canvas. Both destinations are
 * attempted; a clipboard failure must not lose the file, and a save failure still
 * leaves the picture pasted-able.
 */
export async function saveScreenshot(pngBase64: string): Promise<{
  copied: boolean
  saved: boolean
}> {
  const image = nativeImage.createFromBuffer(Buffer.from(pngBase64, 'base64'))
  if (image.isEmpty()) throw new AppError('invalid_payload', '截图数据无法解码')
  const buffer = image.toPNG()

  let copied = false
  try {
    await clipboard.write([
      new ClipboardItem({ 'image/png': new Blob([buffer], { type: 'image/png' }) }),
    ])
    copied = true
  } catch (error) {
    logger.warn('clipboard write failed:', error instanceof Error ? error.message : String(error))
  }

  let saved = false
  try {
    await mkdir(shotDir, { recursive: true })
    const base = screenshotFileName(new Date())
    // `wx` fails on an existing name, so two captures in the same second get
    // distinct files instead of overwriting each other.
    for (let attempt = 0; attempt < 50 && !saved; attempt += 1) {
      const path = join(shotDir, attempt === 0 ? base : base.replace(/\.png$/, `-${attempt + 1}.png`))
      try {
        await writeFile(path, buffer, { flag: 'wx' })
        saved = true
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      }
    }
  } catch (error) {
    logger.warn('screenshot save failed:', error instanceof Error ? error.message : String(error))
  }

  // Close after the reply: destroying the sender inside its own invoke leaves the
  // renderer's promise rejected with a disposed frame instead of this answer.
  setImmediate(closeScreenshot)
  return { copied, saved }
}

export function closeScreenshot(): void {
  if (shotWindow && !shotWindow.isDestroyed()) shotWindow.close()
  shotWindow = null
  shotState = null
}
