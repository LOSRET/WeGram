import { BrowserWindow, Notification } from 'electron'

import { createLogger } from './util'

const logger = createLogger('notifications')

export interface NotificationTarget {
  /** 多账号: which account raised it; its click switches to that account first. */
  accountId: number
  /** The account's name, so two accounts' toasts are told apart. */
  accountLabel: string
  chatId: number
  messageId: number
  /** 话题 the message belongs to; the click opens it first. */
  topicId?: number
  title: string
  text: string
  isSilent: boolean
  date: number
}

export interface NotificationCenterOptions {
  /** The shell window, if it currently exists. */
  getShellWindow: () => BrowserWindow | null
  /**
   * Raise the shell and open the chat at the message the reader clicked. The
   * account comes along: the shell shows one account, so the click may have to
   * switch before it can locate the chat.
   */
  onOpen: (target: {
    accountId: number
    chatId: number
    messageId: number
    topicId?: number
  }) => void
  /**
   * 桌面通知's local switch (设置 → 消息通知). Read at delivery time, so turning it
   * off takes effect on the next message instead of the next restart.
   */
  enabled: () => boolean
}

/** Newest-first cap: a burst must not leave a stack of stale toasts behind. */
const MAX_LIVE = 5

/**
 * Desktop notifications, driven by TDLib's own notification stream.
 *
 * Deriving them from `updateNewMessage` was the tempting shortcut and the wrong
 * one: TDLib already applies the chat's mute settings, mention rules and preview
 * privacy, and a hand-rolled filter drifts from the official client. The adapter
 * forwards `notificationTypeNewMessage` objects, and this class owns the OS part.
 *
 * Suppression: a notification for the conversation the reader is looking at, in a
 * focused window, is noise — the transcript already shows it and the read marker
 * moves on its own. Everywhere else (another chat, minimized, behind another app)
 * it is announced, and the window flashes until it gets focus.
 */
export class NotificationCenter {
  /**
   * The conversation the shell shows, reported by the renderer. It belongs to one
   * account: a chat id is only unique inside an account, so suppressing on the id
   * alone would swallow a background account's toast for "its" chat 42.
   */
  private active: { accountId: number; chatId: number } | null = null
  private readonly live = new Set<Notification>()

  constructor(private readonly options: NotificationCenterOptions) {}

  setActiveChat(accountId: number, chatId: number | null): void {
    this.active = chatId === null ? null : { accountId, chatId }
  }

  /** 切换账号: the previous account's conversation is not "shown" any more. */
  clearActiveChat(): void {
    this.active = null
  }

  notify(target: NotificationTarget): void {
    if (!this.options.enabled()) return
    if (!target.title && !target.text) return
    const shell = this.options.getShellWindow()
    const shellReady = shell !== null && !shell.isDestroyed()
    const focused =
      shellReady && shell.isFocused() && shell.isVisible() && !shell.isMinimized()
    if (
      focused &&
      this.active?.accountId === target.accountId &&
      this.active.chatId === target.chatId
    ) {
      return
    }

    // The taskbar is the fallback signal on a machine where toasts are disabled.
    if (shellReady && !focused) shell.flashFrame(true)

    if (!Notification.isSupported()) return
    const title = target.title || 'WeGram'
    const notification = new Notification({
      // 多账号: Windows toasts show only a title and a body, so the account goes
      // on the title line beside the sender.
      title: target.accountLabel ? `${title} · ${target.accountLabel}` : title,
      body: target.text,
      silent: target.isSilent,
    })
    this.live.add(notification)
    while (this.live.size > MAX_LIVE) {
      const oldest = this.live.values().next().value
      if (!oldest) break
      this.live.delete(oldest)
      oldest.close()
    }
    notification.on('click', () => {
      this.live.delete(notification)
      this.options.onOpen({
        accountId: target.accountId,
        chatId: target.chatId,
        messageId: target.messageId,
        ...(target.topicId === undefined ? {} : { topicId: target.topicId }),
      })
    })
    notification.on('close', () => this.live.delete(notification))
    notification.on('failed', (_event, error) => {
      this.live.delete(notification)
      logger.warn('notification failed:', error)
    })
    notification.show()
  }

  dispose(): void {
    for (const notification of this.live) notification.close()
    this.live.clear()
  }
}
