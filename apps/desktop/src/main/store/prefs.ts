import {
  autoDownloadPresetSchema,
  cacheLimitSchema,
  DEFAULT_AUTO_DOWNLOAD,
  DEFAULT_SCREENSHOT_SHORTCUT,
  DEFAULT_SUMMON_SHORTCUT,
  messageTextSizeSchema,
} from '@wegram/protocol'
import type {
  AutoDownloadNetwork,
  AutoDownloadPreset,
  AutoDownloadState,
  CacheLimit,
  MessageTextSize,
} from '@wegram/protocol'

import type { UiDatabase } from './ui-db'

/**
 * The shell-level preferences the settings window owns (design doc §9.11.3).
 *
 * They live in `ui.db` because they are only needed once a window exists, and they
 * are read on demand (at close time, at send time) rather than cached: a second
 * cache is how "I changed it but it still behaves the old way" happens.
 */

/** ui.db key holding the close behaviour; its value is a {@link CloseBehavior}. */
const CLOSE_BEHAVIOR_KEY = 'closeBehavior'
/** ui.db key holding the send rule; its value is a {@link SendKey}. */
const SEND_KEY = 'sendKey'
/** ui.db key holding 桌面通知; 'off' means the OS shows no toast at all. */
const DESKTOP_NOTIFICATIONS = 'notifications.desktop'
/** ui.db key holding 消息字号; its value is a {@link MessageTextSize}. */
const MESSAGE_TEXT_SIZE = 'messageTextSize'
/** ui.db key holding 缓存上限; its value is a {@link CacheLimit}. */
const CACHE_LIMIT = 'cacheLimit'
/** ui.db key holding 角标未读数; 'off' hides the tray icon's red dot. */
const BADGE_NOTIFICATIONS = 'notifications.badge'
/** ui.db key holding 保存位置; empty means the OS default folder. */
const DOWNLOAD_PATH = 'downloads.savePath'
/** One ui.db key per network type for 自动下载's preset. */
const AUTO_DOWNLOAD_KEYS: Record<AutoDownloadNetwork, string> = {
  wifi: 'autoDownload.wifi',
  mobile: 'autoDownload.mobile',
  roaming: 'autoDownload.roaming',
}
/** ui.db key holding 唤出主窗口's accelerator; 'off' means disabled. */
const SUMMON_SHORTCUT = 'shortcuts.summon'
/** ui.db key holding 截图's accelerator; 'off' means disabled. */
const SCREENSHOT_SHORTCUT = 'shortcuts.screenshot'

export type CloseBehavior = 'tray' | 'quit'
export type SendKey = 'enter' | 'ctrlEnter'

/**
 * 关闭主窗口: hide into the tray or quit. The default keeps the historical
 * behaviour (× quits), so an existing install does not start surviving its own
 * close button after an update.
 */
export function getCloseBehavior(uiDb: UiDatabase | null): CloseBehavior {
  return uiDb?.getSetting(CLOSE_BEHAVIOR_KEY) === 'tray' ? 'tray' : 'quit'
}

export function setCloseBehavior(uiDb: UiDatabase, value: CloseBehavior): void {
  uiDb.setSetting(CLOSE_BEHAVIOR_KEY, value)
}

/** 发送消息: Enter sends, or Ctrl+Enter does (Shift+Enter always breaks the line). */
export function getSendKey(uiDb: UiDatabase | null): SendKey {
  return uiDb?.getSetting(SEND_KEY) === 'ctrlEnter' ? 'ctrlEnter' : 'enter'
}

export function setSendKey(uiDb: UiDatabase, value: SendKey): void {
  uiDb.setSetting(SEND_KEY, value)
}

/**
 * 桌面通知: whether this installation pops OS toasts. Local rather than account
 * state (§9.11.3's 归属规则): the same account may want toasts on a desktop and none
 * on a laptop. Default on, like the client; an absent row is therefore "on".
 *
 * Read at notification time, not cached — turning it off must stop the next toast,
 * not the one after a restart.
 */
export function getDesktopNotifications(uiDb: UiDatabase | null): boolean {
  return uiDb?.getSetting(DESKTOP_NOTIFICATIONS) !== 'off'
}

export function setDesktopNotifications(uiDb: UiDatabase, enabled: boolean): void {
  uiDb.setSetting(DESKTOP_NOTIFICATIONS, enabled ? 'on' : 'off')
}

/**
 * 角标未读数: whether the tray icon carries the unread dot. Local, default on,
 * and independent of 桌面通知 — a reader may want the dot without toasts or the
 * other way round.
 */
export function getBadgeNotifications(uiDb: UiDatabase | null): boolean {
  return uiDb?.getSetting(BADGE_NOTIFICATIONS) !== 'off'
}

export function setBadgeNotifications(uiDb: UiDatabase, enabled: boolean): void {
  uiDb.setSetting(BADGE_NOTIFICATIONS, enabled ? 'on' : 'off')
}

/**
 * 消息字号: four steps, and an absent row means 标准 — the size every existing
 * install already had, so an update never changes a transcript's metrics.
 *
 * The row is parsed rather than trusted: it is a string from a file another
 * build may have written, and an unknown step would otherwise reach the shell as
 * a `data-msg-size` value the stylesheet does not know.
 */
export function getMessageTextSize(uiDb: UiDatabase | null): MessageTextSize {
  const parsed = messageTextSizeSchema.safeParse(uiDb?.getSetting(MESSAGE_TEXT_SIZE))
  return parsed.success ? parsed.data : 'standard'
}

export function setMessageTextSize(uiDb: UiDatabase, value: MessageTextSize): void {
  uiDb.setSetting(MESSAGE_TEXT_SIZE, value)
}

/**
 * 缓存上限: how much disk the downloaded-media cache may take. Local rather than
 * account state (§9.11.3's 归属规则): the same account may allow a desktop 5 GB and
 * a laptop 512 MB. An absent or unreadable row is 不限制, which is what every
 * install had before the group existed — an update must not start deleting.
 */
export function getCacheLimit(uiDb: UiDatabase | null): CacheLimit {
  const parsed = cacheLimitSchema.safeParse(uiDb?.getSetting(CACHE_LIMIT))
  return parsed.success ? parsed.data : 'unlimited'
}

export function setCacheLimit(uiDb: UiDatabase, value: CacheLimit): void {
  uiDb.setSetting(CACHE_LIMIT, value)
}

/**
 * 自动下载's three presets. An absent key keeps TDLib's documented default for
 * that network (high / medium / low), and a corrupt row falls back to it instead
 * of making the whole group unreadable.
 */
export function getAutoDownload(uiDb: UiDatabase | null): AutoDownloadState {
  const read = (network: AutoDownloadNetwork): AutoDownloadPreset => {
    const parsed = autoDownloadPresetSchema.safeParse(uiDb?.getSetting(AUTO_DOWNLOAD_KEYS[network]))
    return parsed.success ? parsed.data : DEFAULT_AUTO_DOWNLOAD[network]
  }
  return { wifi: read('wifi'), mobile: read('mobile'), roaming: read('roaming') }
}

export function setAutoDownloadPreset(
  uiDb: UiDatabase,
  network: AutoDownloadNetwork,
  preset: AutoDownloadPreset,
): void {
  uiDb.setSetting(AUTO_DOWNLOAD_KEYS[network], preset)
}

/**
 * Whether the reader ever changed 自动下载. TDLib applies its own defaults until
 * then, so a startup write would only overwrite a value another device set.
 */
export function hasAutoDownloadSettings(uiDb: UiDatabase | null): boolean {
  return Object.values(AUTO_DOWNLOAD_KEYS).some((key) => uiDb?.getSetting(key) !== null)
}

/** 保存位置: the folder save dialogs start in; `null` is the OS default. */
export function getDownloadPath(uiDb: UiDatabase | null): string | null {
  const value = uiDb?.getSetting(DOWNLOAD_PATH)?.trim()
  return value ? value : null
}

export function setDownloadPath(uiDb: UiDatabase, path: string | null): void {
  uiDb.setSetting(DOWNLOAD_PATH, path?.trim() ?? '')
}

/**
 * 唤出主窗口's accelerator. An absent row is the default shortcut; 'off' is the
 * reader having turned it off (there is no UI for that yet, but the value must
 * round-trip without becoming "the default" again).
 */
export function getSummonShortcut(uiDb: UiDatabase | null): string | null {
  const stored = uiDb?.getSetting(SUMMON_SHORTCUT)
  if (stored === 'off') return null
  const trimmed = stored?.trim()
  return trimmed ? trimmed : DEFAULT_SUMMON_SHORTCUT
}

export function setSummonShortcut(uiDb: UiDatabase, accelerator: string | null): void {
  uiDb.setSetting(SUMMON_SHORTCUT, accelerator ?? 'off')
}

/**
 * 截图's accelerator: the same rules as 唤出主窗口 — an absent row is the default,
 * 'off' means the reader (or a failed registration) turned it off.
 */
export function getScreenshotShortcut(uiDb: UiDatabase | null): string | null {
  const stored = uiDb?.getSetting(SCREENSHOT_SHORTCUT)
  if (stored === 'off') return null
  const trimmed = stored?.trim()
  return trimmed ? trimmed : DEFAULT_SCREENSHOT_SHORTCUT
}

export function setScreenshotShortcut(uiDb: UiDatabase, accelerator: string | null): void {
  uiDb.setSetting(SCREENSHOT_SHORTCUT, accelerator ?? 'off')
}
