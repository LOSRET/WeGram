import { app, Menu, nativeImage, Tray } from 'electron'
import type { NativeImage } from 'electron'

import { withUnreadDot } from './tray-badge'
import { TRAY_ICON_DATA_URL } from './tray-icon'
import { createLogger } from './util'

const logger = createLogger('tray')

let tray: Tray | null = null
/** The plain icon and its unread twin, built once (see tray-badge.ts). */
let icons: { base: NativeImage; unread: NativeImage } | null = null

/**
 * Builds the two icon variants from the inline PNG. Windows' notification area
 * has no badge API, so "unread" is a red dot drawn into the bitmap itself; both
 * variants are made once and swapped, never redrawn per message.
 */
function trayIcons(): { base: NativeImage; unread: NativeImage } | null {
  if (icons) return icons
  const base = nativeImage.createFromDataURL(TRAY_ICON_DATA_URL)
  if (base.isEmpty()) return null
  const { width, height } = base.getSize()
  const badged = withUnreadDot({ data: base.toBitmap(), width, height })
  icons = {
    base,
    unread: nativeImage.createFromBitmap(badged.data, { width, height }),
  }
  return icons
}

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
  const images = trayIcons()
  if (!images) {
    logger.warn('tray icon could not be decoded; running without a tray icon')
    return
  }
  try {
    const next = new Tray(images.base)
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
    logger.warn('tray icon unavailable:', error instanceof Error ? error.message : String(error))
  }
}

/**
 * 多账号: the tooltip is the one place that summarizes the whole app without a
 * window — which account is showing and how much is unread across all of them.
 * The icon carries the red dot for "anything unread"; the number stays in the
 * tooltip, because 16 px of notification area cannot show a legible count.
 */
export function setTraySummary(summary: {
  accounts: number
  unread: number
  activeName: string
  /** 角标未读数: when false the tooltip still counts, the icon stays plain. */
  badge: boolean
}): void {
  if (!tray) return
  const parts = ['WeGram']
  if (summary.activeName) parts.push(summary.activeName)
  if (summary.accounts > 1) parts.push(`${summary.accounts} 个账号`)
  if (summary.unread > 0) parts.push(`${summary.unread} 条未读`)
  tray.setToolTip(parts.join(' · '))

  const images = trayIcons()
  if (images) tray.setImage(summary.badge && summary.unread > 0 ? images.unread : images.base)
}

export function destroyTray(): void {
  tray?.destroy()
  tray = null
  icons = null
}
