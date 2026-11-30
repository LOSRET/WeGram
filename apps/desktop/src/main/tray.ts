import { app, Menu, nativeImage, Tray } from 'electron'

import { TRAY_ICON_DATA_URL } from './tray-icon'
import { createLogger } from './util'

const logger = createLogger('tray')

let tray: Tray | null = null

export interface TrayOptions {
  /** Brings the app forward: the shell if it exists, the login window otherwise. */
  onOpen: () => void
}

/**
 * Windows notification-area icon.
 *
 * Closing the shell still quits the app (unchanged in this batch), so the tray is
 * a shortcut back to a minimized window rather than a "keep running" switch: 打开
 * WeGram raises whatever window the app lives in, 退出 quits like File → Exit.
 */
export function createTray(options: TrayOptions): void {
  if (tray) return
  const image = nativeImage.createFromDataURL(TRAY_ICON_DATA_URL)
  if (image.isEmpty()) {
    logger.warn('tray icon could not be decoded; running without a tray icon')
    return
  }
  try {
    const next = new Tray(image)
    next.setToolTip('WeGram')
    next.setContextMenu(
      Menu.buildFromTemplate([
        { label: '打开 WeGram', click: options.onOpen },
        { type: 'separator' },
        { label: '退出', click: () => app.quit() },
      ]),
    )
    next.on('click', options.onOpen)
    next.on('double-click', options.onOpen)
    tray = next
  } catch (error) {
    // Some Windows sessions have no notification area for the process (a service
    // window station, a locked desktop). A missing tray must not keep the app
    // from starting — the shell is still reachable.
    logger.warn(
      'tray icon unavailable:',
      error instanceof Error ? error.message : String(error),
    )
  }
}

/**
 * 多账号: the tooltip is the one place that summarizes the whole app without a
 * window — which account is showing and how much is unread across all of them.
 */
export function setTraySummary(summary: {
  accounts: number
  unread: number
  activeName: string
}): void {
  if (!tray) return
  const parts = ['WeGram']
  if (summary.activeName) parts.push(summary.activeName)
  if (summary.accounts > 1) parts.push(`${summary.accounts} 个账号`)
  if (summary.unread > 0) parts.push(`${summary.unread} 条未读`)
  tray.setToolTip(parts.join(' · '))
}

export function destroyTray(): void {
  tray?.destroy()
  tray = null
}
