import { copyFile, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

import {
  AppError,
  DEFAULT_SCREENSHOT_SHORTCUT,
  DEFAULT_SUMMON_SHORTCUT,
  RECENT_EMOJI_LIMIT,
} from '@wegram/protocol'
import type {
  AppInfo,
  ConnectionState,
  MessageTextSize,
  SendKey,
  ShortcutsState,
  StorageState,
} from '@wegram/protocol'
import { app, BrowserWindow, clipboard, ClipboardItem, dialog, nativeImage, shell } from 'electron'

import { canLaunchAtLogin, getLaunchAtLogin, setLaunchAtLogin } from '../autostart'
import { closeLoginWindow } from '../login-window'
import { drop, hold } from '../media/leases'
import { registerStreamFile } from '../media/registry'
import { writeVoiceNote } from '../media/voice-file'
import { createMiniAppBiometry } from '../mini-app-biometry'
import { resolveProxySecrets, toStoredProxy } from '../proxy'
import type { ProxyController } from '../proxy-controller'
import { closeQrWindow, getQrWindow, openQrWindow, qrTarget } from '../qr-window'
import { closeReportWindow, openReportWindow, reportWindowState } from '../report-window'
import { instantViewWindowState, openInstantViewWindow } from '../instant-view-window'
import {
  miniAppMenuState,
  miniAppWindowState,
  openMiniAppWindow,
  pickMiniAppMenu,
  pressMiniAppControl,
  reloadMiniApp,
  requestMiniAppClose,
  showMiniAppMenu,
} from '../mini-app-window'
import { MAX_ACCOUNTS } from '../accounts/manager'
import type { AccountManager, AccountRuntime } from '../accounts/manager'
import type { SettingsStore } from '../store/settings'
import type { UiDatabase } from '../store/ui-db'
import type { TelegramAdapter } from '../telegram/adapter'
import {
  closeViewer,
  getViewerBuffered,
  getViewerWindow,
  isViewerWindow,
  openViewer,
  setViewerBuffered,
  setViewerPin,
  viewerChatId,
  viewerItem,
  viewerState,
} from '../viewer'
import { closeSettingsWindow, openSettingsWindow } from '../settings-window'
import { closeScreenshot, saveScreenshot, screenshotState } from '../screenshot'
import { checkForUpdate, openReleasePage } from '../update'
import type { LockController } from '../lock-controller'
import { cacheLimitBytes } from '../storage-usage'
import {
  getAutoDownload,
  getBadgeNotifications,
  getCacheLimit,
  getCloseBehavior,
  getDesktopNotifications,
  getDownloadPath,
  getMessageTextSize,
  getScreenshotShortcut,
  getSendKey,
  getSummonShortcut,
  setAutoDownloadPreset,
  setBadgeNotifications,
  setCacheLimit,
  setCloseBehavior,
  setDesktopNotifications,
  setDownloadPath,
  setMessageTextSize,
  setScreenshotShortcut,
  setSendKey,
  setSummonShortcut,
} from '../store/prefs'
import { resolveTheme, storedTheme, themePreference } from '../windows'
import type { IpcHandlerMap } from './router'
import { createStorageStateCache } from './storage-cache'

export interface HandlerDeps {
  adapter: TelegramAdapter
  /** 多账号: the account list and the rows the switcher paints. */
  accounts: AccountManager
  /**
   * The account the shell shows changed. Main rebinds the IPC handlers to the new
   * client, switches the windows and republishes `evt:auth` / `evt:accounts`.
   */
  onActiveChanged?: (runtime: AccountRuntime) => void
  /** An account row changed without the activation changing (logout, remove). */
  onAccountsChanged?: () => void
  /** A freshly added account needs its own login window. */
  onOpenLoginFor?: (accountId: number) => void
  /**
   * 多账号: which account a window's auth calls belong to. The login window is
   * bound to the account it signs in; every other window uses the active one.
   */
  accountForSender?: (senderId: number) => number | undefined
  store: SettingsStore
  uiDb: UiDatabase
  info: AppInfo
  /** §6.4: the one place that decides which proxy is in force. */
  proxyController: ProxyController
  /** TDLib's state right now; the shell seeds its header from it (`network:connection`). */
  connection: () => ConnectionState
  /** Lets the shell repaint the native window-controls overlay on theme change. */
  onThemeChange?: (theme: 'light' | 'dark') => void
  /**
   * 发送消息 or 消息字号 changed: the shell follows them through evt:settings, so
   * the change applies to the open transcript without a restart.
   */
  onSettingsChange?: (settings: { sendKey: SendKey; messageTextSize: MessageTextSize }) => void
  /** 角标未读数 changed: repaint the tray summary (the dot is drawn in main). */
  onBadgeChange?: () => void
  /**
   * 快捷键 → 唤出主窗口 / 截图. Registers both accelerators through Electron's
   * globalShortcut as one step and throws when another program owns one of them;
   * the handler persists only after this returned, so a rejected change leaves the
   * old pair working.
   */
  applyShortcuts: (next: ShortcutsState) => void
  /** 本地锁: the live lock state, its writes and the unlock attempt limit. */
  lock: LockController
  /**
   * Opens the shell window and dismisses the login window. Called by the login
   * window's 进入 button; the caller guards that authorization finished.
   */
  onLoginEnter: (accountId: number) => void
  /**
   * Marks that this run's sign-in was user-driven. The shell opens by itself
   * when such a login completes; only a session restored at startup stops on
   * the profile step (see index.ts `syncWindowsToAuth`).
   */
  onAuthInteraction: () => void
  /**
   * 定位到聊天位置: raises the shell above the viewer (which stays open) and tells
   * the renderer to open that conversation on that message.
   */
  onLocate: (target: { chatId: number; messageId: number; topicId?: number }) => void
  /**
   * Which conversation the shell shows (or null). Main uses it to suppress a
   * desktop notification for the chat the reader is already looking at.
   */
  setActiveChat: (chatId: number | null) => void
  /**
   * 数据与存储 deleted cached files: the `wx-media://` URLs the shell and the
   * viewer cached may point into files that no longer exist. Main publishes
   * `evt:mediaCleared` and reloads the viewer, whose strip is its own window.
   */
  onMediaCleared?: () => void
}

/**
 * Every channel from `invokeChannels` is wired here. The router validated the
 * payload against the channel's zod schema, so `payload` already carries the
 * protocol's type — no cast, and a field renamed in the protocol breaks this file
 * at compile time instead of at runtime.
 */
export function createHandlers({
  adapter,
  accounts,
  onActiveChanged,
  onAccountsChanged,
  onOpenLoginFor,
  accountForSender,
  store,
  uiDb,
  info,
  proxyController,
  connection,
  onThemeChange,
  onSettingsChange,
  onBadgeChange,
  applyShortcuts,
  lock,
  onLoginEnter,
  onAuthInteraction,
  onLocate,
  setActiveChat,
  onMediaCleared,
}: HandlerDeps): IpcHandlerMap {
  const biometry = createMiniAppBiometry(uiDb)
  /** 自动下载 + 保存位置, read from `ui.db` on every call (no cache to go stale). */
  const downloadsState = () => ({ auto: getAutoDownload(uiDb), savePath: getDownloadPath(uiDb) })
  /**
   * 数据与存储: exact statistics walk every cached file, so a fresh answer is kept
   * for a short while. The cache lives with this handler table and is therefore
   * replaced when the active account changes; writes replace it with their own
   * exact read.
   */
  const storageCache = createStorageStateCache(30_000)
  const loadStorageState = async (): Promise<StorageState> => {
    const usage = await adapter.storageUsage()
    return { usage, limit: getCacheLimit(uiDb) }
  }
  /** The account a window's `auth:*` calls answer for (see HandlerDeps). */
  const accountIdFor = (senderId: number): number =>
    accountForSender?.(senderId) ?? accounts.activeIdValue()
  const adapterFor = (senderId: number): TelegramAdapter =>
    accounts.find(accountIdFor(senderId))?.adapter ?? adapter
  /**
   * The viewer's own downloads (open / save / copy / reveal) outrank the
   * transcript's background fetches, so the file the reader is acting on wins.
   */
  const VIEWER_DOWNLOAD_PRIORITY = 32
  /** Video playback: above the transcript, below a save the reader asked for. */
  const STREAM_DOWNLOAD_PRIORITY = 28
  /** Unique holder for a request main starts on its own (保存, 复制, 在文件夹中显示). */
  let systemOwner = 0

  /**
   * A download the reader asked for. It holds the file while it runs so a bubble
   * scrolling out of view (and cancelling its own interest in that photo) can
   * never stop it.
   */
  const localFile = async (fileId: number): Promise<string> => {
    systemOwner += 1
    const owner = `system-${systemOwner}`
    hold(fileId, owner)
    try {
      const { path } = await adapter.downloadFile({
        fileId,
        priority: VIEWER_DOWNLOAD_PRIORITY,
        owner,
      })
      return path
    } finally {
      drop(fileId, owner)
    }
  }

  return {
    'app:info': () => info,

    /**
     * The login window owns the whole sign-in flow; the shell window does not
     * exist until this lands. A stale click (authorization lost in the meantime)
     * is refused rather than opening an empty shell.
     */
    'login:enter': (_payload, context) => {
      const accountId = accountIdFor(context.senderId)
      if (adapterFor(context.senderId).getAuthState().kind !== 'ready') {
        throw new AppError('auth_required', '还没有完成登录')
      }
      onLoginEnter(accountId)
    },
    'login:close': () => {
      closeLoginWindow()
    },

    /*
     * 多账号: the auth block answers for the calling window's account. A login
     * window is bound to the account it signs in (accounts/add opens one), so
     * 添加账号 never has to make the new client active — the shell keeps showing
     * the account the reader was on.
     */
    'auth:state': (_payload, context) => adapterFor(context.senderId).getAuthState(),
    'boot:state': (_payload, context) => adapterFor(context.senderId).getBootState(),
    'auth:start': (payload, context) => {
      onAuthInteraction()
      return adapterFor(context.senderId).submitPhone(payload.phone)
    },
    'auth:code': (payload, context) => {
      onAuthInteraction()
      return adapterFor(context.senderId).submitCode(payload.code)
    },
    'auth:password': (payload, context) => {
      onAuthInteraction()
      return adapterFor(context.senderId).submitPassword(payload.password)
    },
    'auth:signup': (payload, context) => {
      onAuthInteraction()
      return adapterFor(context.senderId).signUp(payload)
    },
    'auth:qr': (_payload, context) => {
      onAuthInteraction()
      return adapterFor(context.senderId).requestQrCode()
    },
    'auth:reset': (_payload, context) => {
      onAuthInteraction()
      return adapterFor(context.senderId).restartAuth()
    },
    'auth:logout': async (_payload, context) => {
      // 设置 draws the account that is leaving; it must not stay up showing an
      // identity that no longer exists (design doc §9.11.5).
      closeSettingsWindow()
      await adapterFor(context.senderId).logout()
    },
    'auth:me': (_payload, context) => adapterFor(context.senderId).me(),

    'accounts:list': () => accounts.views(),
    /**
     * 切换账号 is a pointer move, not a login: the target client stays alive, so
     * the answer is its authorization snapshot plus the refreshed list. Main
     * rebinds the handlers first, because every channel below `adapter` must now
     * answer for the new account.
     */
    'accounts:switch': (payload) => {
      const target = accounts.find(payload.id)
      if (!target) throw new AppError('internal', '账号不存在')
      // A row whose login never finished has no shell to show; 添加账号 owns that
      // path (its window is bound to the account), so a switch refuses instead of
      // landing the shell on an idle client.
      if (target.auth.kind !== 'ready') {
        throw new AppError('internal', '该账号还没有完成登录')
      }
      const runtime = accounts.activate(payload.id)
      onActiveChanged?.(runtime)
      return { auth: runtime.auth, accounts: accounts.views() }
    },
    /**
     * 添加账号: a new row and its client, with a login window bound to it. The
     * account is *not* activated — the shell keeps showing the one the reader is
     * on, and 进入 in that window switches to the new account.
     */
    'accounts:add': async () => {
      if (accounts.all().length >= MAX_ACCOUNTS) {
        throw new AppError('internal', `最多只能同时登录 ${MAX_ACCOUNTS} 个账号`)
      }
      const runtime = await accounts.add()
      onOpenLoginFor?.(runtime.account.id)
      return { id: runtime.account.id }
    },
    /**
     * 退出该账号: moves the shell to another account *before* tearing this client
     * down, so the `closed` that `logOut` produces belongs to a background
     * account and cannot replace the window that now shows someone else. The row
     * stays, because the same account can sign in again.
     */
    'accounts:logout': async (payload) => {
      const runtime = accounts.find(payload.id)
      if (!runtime) throw new AppError('internal', '账号不存在')
      const fallback = accounts.isActive(payload.id) ? accounts.firstOther(payload.id) : undefined
      if (fallback) {
        accounts.activate(fallback.account.id)
        onActiveChanged?.(fallback)
      }
      await runtime.adapter.logout()
      onAccountsChanged?.()
      return { auth: accounts.active().auth, accounts: accounts.views() }
    },
    /**
     * Drops a row whose login never finished (an abandoned 添加账号). A signed-in
     * account has a TDLib session on disk, so it is only removable through
     * 退出该账号 — deleting the row first would orphan that session.
     */
    'accounts:remove': async (payload) => {
      const runtime = accounts.find(payload.id)
      if (!runtime) return accounts.views()
      if (accounts.isActive(payload.id)) throw new AppError('internal', '不能删除正在使用的账号')
      if (runtime.auth.kind === 'ready') {
        throw new AppError('internal', '已登录的账号请先退出再删除')
      }
      await runtime.adapter.stop()
      accounts.remove(payload.id)
      return accounts.views()
    },

    'chats:list': (payload) => adapter.listChats(payload),
    'chats:prefetchAvatars': (payload) => adapter.prefetchChatAvatars(payload.chatIds),
    'chats:get': (payload) => adapter.getChat(payload.chatId),
    'chats:open': (payload) => adapter.openChat(payload.chatId),
    'chats:openPrivate': (payload) => adapter.openPrivateChat(payload.userId),
    'chats:openUsername': (payload) => adapter.openUsernameChat(payload.username),
    'chats:canPost': (payload) => adapter.canPost(payload.chatId),
    'chats:canGetMembers': (payload) => adapter.canGetMembers(payload.chatId),
    'chats:joinState': (payload) => adapter.chatJoinState(payload.chatId),
    'chats:join': (payload) => adapter.joinChannel(payload.chatId),
    'chats:setMuted': (payload) => adapter.setChatMuted(payload.chatId, payload.muted),
    'chats:setPinned': (payload) => adapter.setChatPinned(payload.chatId, payload.pinned),
    'chats:setArchived': (payload) => adapter.setChatArchived(payload.chatId, payload.archived),
    'chats:clearHistory': (payload) => adapter.clearHistory(payload.chatId),
    'chats:delete': (payload) => adapter.deleteChat(payload.chatId),
    'chats:setUnread': (payload) => adapter.setChatUnread(payload.chatId, payload.unread),
    'chats:members': (payload) =>
      adapter.chatMembers(payload.chatId, payload.limit ?? 12, payload.query),
    'chats:setTitle': (payload) => adapter.setChatTitle(payload.chatId, payload.title),
    'chats:leave': (payload) => adapter.leaveChat(payload.chatId),
    'chats:pinned': (payload) => adapter.pinnedMessage(payload.chatId, payload.topicId),
    'chats:pinnedMessages': (payload) => adapter.pinnedMessages(payload),
    'chats:setPinnedMessage': (payload) =>
      adapter.setPinnedMessage(payload.chatId, payload.messageId, payload.topicId),
    'chats:addMember': (payload) => adapter.addChatMember(payload.chatId, payload.username),
    'chats:inviteLink': (payload) => adapter.inviteLink(payload.chatId, payload.temporary),
    /** 话题 (design doc §9.12): the list, its cursor and the management calls. */
    'chats:topics': (payload) => adapter.topics(payload),
    'chats:topicCreate': (payload) => adapter.createTopic(payload),
    'chats:topicEdit': (payload) => adapter.editTopic(payload),
    'chats:topicSetPinned': (payload) =>
      adapter.setTopicPinned(payload.chatId, payload.topicId, payload.pinned),
    'chats:topicSetClosed': (payload) =>
      adapter.setTopicClosed(payload.chatId, payload.topicId, payload.closed),
    'chats:topicSetMuted': (payload) =>
      adapter.setTopicMuted(payload.chatId, payload.topicId, payload.muted),
    /** 话题图标: the same set every client offers (Premium may use any emoji). */
    'chats:topicIcons': async () => ({ icons: await adapter.topicIcons() }),
    'chats:forumLayout': async (payload) => ({
      layout: await adapter.forumLayout(payload.chatId),
    }),
    'chats:topicDelete': (payload) => adapter.deleteTopic(payload.chatId, payload.topicId),
    'chats:topicLink': (payload) => adapter.topicLink(payload.chatId, payload.topicId),
    'chats:setViewAsTopics': (payload) =>
      adapter.setViewAsTopics(payload.chatId, payload.viewAsTopics),
    'contacts:list': () => adapter.listContacts(),
    'users:status': (payload) => adapter.userStatus(payload.userId),
    'users:profile': (payload) => adapter.userProfile(payload.userId),
    'users:setNote': (payload) => adapter.setUserNote(payload.userId, payload.note),
    'users:setContact': (payload) =>
      adapter.setUserContact(payload.userId, payload.contact, payload.sharePhone),
    'users:setBlocked': (payload) => adapter.setUserBlocked(payload.userId, payload.blocked),
    'users:commonChats': (payload) => adapter.commonChats(payload),
    /** Bots: the "/" command list of a bot chat, and pressing an inline button. */
    'bots:commands': (payload) => adapter.botCommands(payload.chatId),
    'bots:callback': (payload) => adapter.pressCallback(payload),
    'bots:inlineQuery': (payload) => adapter.inlineQuery(payload),
    'bots:inlineSend': (payload) => adapter.sendInlineResult(payload),
    /**
     * Mini Apps (§9.4): resolve the signed URL, then hand it to the window in
     * main. The renderer only names the surface that was pressed, and never
     * sees the signed URL.
     */
    'miniapp:open': async (payload) => {
      const theme = storedTheme(uiDb)
      const auth = adapter.getAuthState()
      if (auth.kind !== 'ready') throw new AppError('internal', '登录完成后才能打开小程序')
      const launch = await adapter.openMiniApp(payload, theme)
      openMiniAppWindow(
        {
          title: launch.title,
          url: launch.url,
          botUserId: launch.botUserId,
          userId: auth.me.id,
          ...(launch.launchId === undefined ? {} : { launchId: launch.launchId }),
          buttonText: 'buttonText' in payload ? payload.buttonText : '',
        },
        {
          theme,
          releaseLaunch: (launchId) => adapter.closeMiniApp(launchId),
          sendData: (input) => adapter.sendMiniAppData(input),
          invokeCustomMethod: (input) => adapter.invokeWebAppCustomRequest(input),
          biometry,
        },
      )
    },
    'miniapp:init': () => miniAppWindowState(),
    'miniapp:menu': (payload) => showMiniAppMenu(payload),
    'miniapp:menuState': () => miniAppMenuState(),
    'miniapp:menuPick': (payload) => pickMiniAppMenu(payload.id),
    'miniapp:reload': () => reloadMiniApp(),
    'miniapp:close': () => requestMiniAppClose(),
    'miniapp:press': (payload) => pressMiniAppControl(payload.target),
    /** 即时预览: the reader window's target, and the page it draws (design doc §8.9). */
    'web:open': (payload) => {
      openInstantViewWindow(payload, BrowserWindow.getFocusedWindow())
    },
    'web:state': () => instantViewWindowState(),
    'web:instantView': (payload) => adapter.instantView(payload.url),
    'users:report': (payload) =>
      adapter.reportUser(payload.userId, {
        ...(payload.optionId === undefined ? {} : { optionId: payload.optionId }),
        ...(payload.text === undefined ? {} : { text: payload.text }),
      }),
    'ui:setActiveChat': (payload) => setActiveChat(payload.chatId),

    'messages:history': (payload) => adapter.history(payload),
    'messages:around': (payload) => adapter.historyAround(payload),
    'messages:newer': (payload) => adapter.historyNewer(payload),
    'messages:comments': (payload) => adapter.comments(payload),
    'messages:commentInfo': (payload) => adapter.commentInfo(payload),
    'messages:joinCommentGroup': (payload) => adapter.joinCommentGroup(payload),
    'messages:sendComment': (payload) => adapter.sendComment(payload),
    'messages:send': (payload) => adapter.sendText(payload),
    'messages:edit': (payload) => adapter.editText(payload),
    'messages:editCaption': (payload) => adapter.editCaption(payload),
    'messages:delete': (payload) => adapter.deleteMessages(payload),
    'messages:properties': (payload) => adapter.messageProperties(payload),
    'messages:transcribe': (payload) => adapter.transcribeMessage(payload),
    'messages:report': (payload) => adapter.reportMessage(payload),
    'messages:forward': (payload) => adapter.forwardMessages(payload),
    'messages:read': (payload) => adapter.markRead(payload),
    'messages:typing': (payload) =>
      adapter.sendTyping(payload.chatId, payload.typing, payload.action, payload.topicId),
    'messages:resend': (payload) => adapter.resendMessages(payload.chatId, payload.messageIds),
    'messages:cancelSend': (payload) => adapter.cancelSend(payload),
    'messages:vote': (payload) => adapter.votePoll(payload),
    'messages:addPollOption': (payload) => adapter.addPollOption(payload),
    'messages:refreshPoll': (payload) => adapter.refreshPoll(payload),

    'search:global': (payload) => adapter.searchGlobal(payload),
    'search:inChat': (payload) => adapter.searchInChat(payload),
    'search:messages': (payload) => adapter.searchMessages(payload),

    'media:pick': async (payload) => {
      const owner = BrowserWindow.getFocusedWindow()
      const options: Electron.OpenDialogOptions = {
        properties: ['openFile', 'multiSelections'],
        ...(payload.kind === 'media'
          ? {
              filters: [
                {
                  name: '图片和视频',
                  extensions: [
                    'jpg',
                    'jpeg',
                    'png',
                    'webp',
                    'gif',
                    'mp4',
                    'm4v',
                    'mov',
                    'webm',
                    'mkv',
                  ],
                },
              ],
            }
          : {}),
      }
      const result = owner
        ? await dialog.showOpenDialog(owner, options)
        : await dialog.showOpenDialog(options)
      return { paths: result.canceled ? [] : result.filePaths }
    },
    /**
     * One share of a file's transfer. The holder is dropped as soon as the call
     * settles, so a late `media:cancel` from the same renderer cannot stop a
     * download somebody else has taken over (the lease answers that itself).
     */
    'media:download': async (payload) => {
      hold(payload.fileId, payload.owner)
      try {
        return await adapter.downloadFile(payload)
      } finally {
        drop(payload.fileId, payload.owner)
      }
    },
    /** The reader (or their bubble) stopped waiting: stop only if nobody else does. */
    'media:cancel': async (payload) => {
      if (drop(payload.fileId, payload.owner)) {
        await adapter.cancelDownload(payload.fileId)
      }
    },
    /**
     * A URL for a video that is not downloaded yet. The scheme handler tails the
     * file (design doc §8.7), so the element starts playing while TDLib is still
     * fetching the rest.
     */
    'media:stream': async (payload) => {
      hold(payload.fileId, payload.owner)
      try {
        await adapter.beginStream({
          fileId: payload.fileId,
          offset: 0,
          priority: STREAM_DOWNLOAD_PRIORITY,
        })
      } catch (error) {
        drop(payload.fileId, payload.owner)
        throw error
      }
      return { url: registerStreamFile(payload.fileId) }
    },
    'media:open': async (payload) => {
      const path = await localFile(payload.fileId)
      // Only files the protocol layer just produced are ever opened.
      const failure = await shell.openPath(path)
      if (failure) throw new AppError('internal', `Failed to open file: ${failure}`)
    },
    'media:sendAlbum': (payload) => {
      const empty = payload.items.find((item) => !item.filePath.trim())
      if (empty) throw new AppError('invalid_payload', 'Empty file path')
      return adapter.sendAlbum(payload)
    },
    'media:send': (payload) => {
      if (!payload.filePath.trim()) throw new AppError('invalid_payload', 'Empty file path')
      return adapter.sendMedia(payload)
    },
    'messages:sendSticker': (payload) => adapter.sendSticker(payload),
    /**
     * 语音消息. The bytes come from the renderer's recorder (no native dialog is
     * involved), so main writes them to `userData/voice` first: TDLib uploads
     * from disk and the renderer never touches the filesystem. The file outlives
     * this handler on purpose — the upload starts after `sendMessage` answers —
     * and `pruneVoiceNotes` cleans it up hours later.
     */
    'messages:sendVoice': async (payload) => {
      const filePath = await writeVoiceNote(join(app.getPath('userData'), 'voice'), payload.audio)
      try {
        return await adapter.sendVoiceNote({
          chatId: payload.chatId,
          filePath,
          duration: payload.duration,
          ...(payload.replyTo === undefined ? {} : { replyTo: payload.replyTo }),
          ...(payload.topicId === undefined ? {} : { topicId: payload.topicId }),
        })
      } catch (error) {
        // Nothing will ever read this recording; a failed send must not leave it.
        await rm(filePath, { force: true })
        throw error
      }
    },
    'stickers:sets': () => adapter.listStickerSets(),
    /** 贴纸管理: the installed packs with their counts, for 数据与存储. */
    'stickers:installed': () => adapter.installedStickerSets(),
    'stickers:set': (payload) => adapter.getStickerSet(payload.setId),
    /**
     * Installs / removes / archives one set. The 贴纸包盒子 and 数据与存储 → 贴纸包 both
     * use it; the adapter announces the reloaded list with `evt:stickerSets`.
     */
    'stickers:changeSet': (payload) =>
      adapter.changeStickerSet(payload.setId, {
        installed: payload.installed,
        ...(payload.archived === undefined ? {} : { archived: payload.archived }),
      }),
    'stickers:customEmoji': (payload) => adapter.customEmojiStickers(payload.ids),

    'ui:saveDraft': (payload, context) => {
      const uiAccount = accountIdFor(context.senderId)
      if (payload.topicId !== undefined) {
        uiDb.saveTopicDraft(
          uiAccount,
          payload.chatId,
          payload.topicId,
          payload.text.trim().length
            ? {
                text: payload.text,
                ...(payload.replyTo === undefined ? {} : { replyTo: payload.replyTo }),
              }
            : null,
        )
        return
      }
      uiDb.saveDraft(
        uiAccount,
        payload.chatId,
        payload.text.trim().length
          ? {
              text: payload.text,
              ...(payload.replyTo === undefined ? {} : { replyTo: payload.replyTo }),
            }
          : null,
      )
    },
    'ui:getDraft': (payload, context) => {
      const uiAccount = accountIdFor(context.senderId)
      return payload.topicId === undefined
        ? uiDb.getDraft(uiAccount, payload.chatId)
        : uiDb.getTopicDraft(uiAccount, payload.chatId, payload.topicId)
    },
    'ui:saveAnchor': (payload, context) => {
      const uiAccount = accountIdFor(context.senderId)
      if (payload.topicId !== undefined) {
        uiDb.saveTopicAnchor(
          uiAccount,
          payload.chatId,
          payload.topicId,
          payload.messageId,
          payload.messageId === null ? 0 : payload.offset,
        )
        return
      }
      uiDb.saveScrollAnchor(
        uiAccount,
        payload.chatId,
        payload.messageId,
        payload.messageId === null ? 0 : payload.offset,
      )
    },
    'ui:getAnchor': (payload, context) => {
      const uiAccount = accountIdFor(context.senderId)
      return payload.topicId === undefined
        ? uiDb.getScrollAnchor(uiAccount, payload.chatId)
        : uiDb.getTopicAnchor(uiAccount, payload.chatId, payload.topicId)
    },
    'ui:saveCommentAnchor': (payload, context) => {
      uiDb.saveCommentAnchor(
        accountIdFor(context.senderId),
        payload.chatId,
        payload.messageId,
        payload.anchorMessageId,
        payload.offset,
      )
    },
    'ui:getCommentAnchor': (payload, context) =>
      uiDb.getCommentAnchor(accountIdFor(context.senderId), payload.chatId, payload.messageId),
    'ui:getRecentEmoji': () => readRecentEmoji(uiDb),
    'ui:saveRecentEmoji': (payload) => {
      uiDb.setSetting(RECENT_EMOJI_KEY, JSON.stringify(payload.emoji.slice(0, RECENT_EMOJI_LIMIT)))
    },
    'ui:getViewerVolume': () => uiDb.getViewerVolume(),
    'ui:setViewerVolume': (payload) => {
      uiDb.setViewerVolume(payload.volume)
    },
    'ui:getComposerHeight': () => uiDb.getComposerHeight(),
    'ui:setComposerHeight': (payload) => {
      uiDb.setComposerHeight(payload.height)
    },
    'ui:getPickerFolded': () => uiDb.getPickerFolded(),
    'ui:setPickerFolded': (payload) => {
      uiDb.setPickerFolded(payload.folded)
    },

    'settings:get': () => ({
      theme: storedTheme(uiDb),
      themePreference: themePreference(uiDb),
      closeBehavior: getCloseBehavior(uiDb),
      sendKey: getSendKey(uiDb),
      messageTextSize: getMessageTextSize(uiDb),
      // Read from the operating system every time: the login item is its state,
      // and a second copy here is how the switch starts lying after a reinstall.
      launchAtLogin: getLaunchAtLogin(),
      canLaunchAtLogin: canLaunchAtLogin(),
    }),
    'settings:set': (payload) => {
      // A patch that names `theme` is an explicit choice (the rail menu's 深色模式
      // toggle); `themePreference` is the settings window's three-way control.
      const preference = payload.patch.themePreference ?? payload.patch.theme
      if (preference) {
        uiDb.setSetting('theme', preference)
        onThemeChange?.(resolveTheme(preference))
      }
      if (payload.patch.closeBehavior) setCloseBehavior(uiDb, payload.patch.closeBehavior)
      if (payload.patch.messageTextSize) setMessageTextSize(uiDb, payload.patch.messageTextSize)
      if (payload.patch.launchAtLogin !== undefined) {
        setLaunchAtLogin(payload.patch.launchAtLogin)
      }
      if (payload.patch.sendKey) setSendKey(uiDb, payload.patch.sendKey)
      // One event carries the whole shell-facing pair, so a patch that touches
      // both cannot deliver half of itself and leave the other half stale.
      if (payload.patch.sendKey || payload.patch.messageTextSize) {
        onSettingsChange?.({
          sendKey: getSendKey(uiDb),
          messageTextSize: getMessageTextSize(uiDb),
        })
      }
    },
    /**
     * 设置 is its own window, so the shell only asks for it. The anchor is whichever
     * window asked, which is what puts the sheet on the right display (§9.11.1).
     */
    'settings:open': () => openSettingsWindow(storedTheme(uiDb), BrowserWindow.getFocusedWindow()),
    'settings:close': () => closeSettingsWindow(),

    /**
     * 快捷键 (design doc §9.11.3): one global accelerator for 唤出主窗口. The
     * registration happens before the write, so a shortcut another program owns
     * is an error and the previous accelerator keeps working.
     */
    'shortcuts:get': () => ({
      summon: getSummonShortcut(uiDb),
      screenshot: getScreenshotShortcut(uiDb),
    }),
    'shortcuts:set': (payload) => {
      // One registration for the pair: a screenshot key that collides with 唤出主窗口
      // must fail before either is written, or the panel paints a shortcut that is
      // not listening.
      const next: ShortcutsState = {
        summon: payload.summon === undefined ? getSummonShortcut(uiDb) : payload.summon,
        screenshot:
          payload.screenshot === undefined ? getScreenshotShortcut(uiDb) : payload.screenshot,
      }
      applyShortcuts(next)
      if (payload.summon !== undefined) setSummonShortcut(uiDb, payload.summon)
      if (payload.screenshot !== undefined) setScreenshotShortcut(uiDb, payload.screenshot)
      return {
        summon: getSummonShortcut(uiDb),
        screenshot: getScreenshotShortcut(uiDb),
      }
    },
    'shortcuts:reset': () => {
      const next: ShortcutsState = {
        summon: DEFAULT_SUMMON_SHORTCUT,
        screenshot: DEFAULT_SCREENSHOT_SHORTCUT,
      }
      applyShortcuts(next)
      setSummonShortcut(uiDb, next.summon)
      setScreenshotShortcut(uiDb, next.screenshot)
      return next
    },

    /**
     * 账号与安全 → 编辑资料 (design doc §9.11.3). The photo is chosen in main: the
     * renderer never sees a filesystem path, and a cancelled dialog leaves the
     * current picture alone.
     */
    'profile:get': () => adapter.profile(),
    'profile:set': (payload) => adapter.updateProfile(payload),
    'profile:pickPhoto': async () => {
      const win = BrowserWindow.getFocusedWindow()
      const options: Electron.OpenDialogOptions = {
        defaultPath: app.getPath('pictures'),
        properties: ['openFile'],
        filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      }
      const result = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      const path = result.canceled ? undefined : result.filePaths[0]
      if (!path) return { profile: null }
      return { profile: await adapter.setProfilePhoto(path) }
    },

    /**
     * 两步验证. The password travels renderer → main only; the answer is TDLib's
     * state, never the value (see packages/protocol/src/password.ts).
     */
    'password:get': () => adapter.passwordState(),
    'password:set': (payload) => adapter.setPassword(payload),

    /** 本地锁: local state, no account involved, so no adapter call. */
    'lock:get': () => lock.state(),
    'lock:set': (payload) => lock.set(payload),
    'lock:unlock': ({ pin }) => lock.unlock(pin),
    'lock:lock': () => lock.lock(),

    /** 截图: the overlay's own window asks for the frozen screen, then sends the crop. */
    'screenshot:state': () => screenshotState(),
    'screenshot:capture': ({ png }) => saveScreenshot(png),
    'screenshot:cancel': () => {
      closeScreenshot()
    },

    /** 关于 → 检查更新: the latest GitHub release versus this build. */
    'update:check': () => checkForUpdate(app.getVersion()),
    'update:open': () => openReleasePage(),

    /**
     * 消息通知 (design doc §9.11.3): the local 桌面通知 switch plus the account's
     * per-scope defaults. One read for the whole panel, so the three scopes it
     * paints cannot disagree with each other.
     */
    'notifications:get': async () => ({
      desktop: getDesktopNotifications(uiDb),
      badge: getBadgeNotifications(uiDb),
      scopes: await adapter.notificationScopes(),
    }),
    /** The panel sends the whole triple it shows; the adapter preserves TDLib's rest. */
    'notifications:setScope': (payload) =>
      adapter.setNotificationScope(payload.scope, payload.settings),
    /**
     * Local state (§9.11.3): notifications.ts reads it back on every delivery, so
     * this write has no cache to invalidate.
     */
    'notifications:setDesktop': (payload) => {
      setDesktopNotifications(uiDb, payload.desktop)
    },
    /** 角标未读数: local, and the tray summary is repainted by main. */
    'notifications:setBadge': (payload) => {
      setBadgeNotifications(uiDb, payload.badge)
      onBadgeChange?.()
    },

    /**
     * 数据与存储 (design doc §9.11.3): TDLib owns the cache, so the panel reads its
     * per-type statistics and asks it to delete the ticked kinds. The ceiling is
     * local (`ui.db`): how much disk this machine may spend is not an account
     * property. Both writes answer a fresh exact read — a per-type row cannot be
     * patched from an aggregate "freed" number, and the read after the deletion is
     * what the panel must paint.
     */
    'storage:get': () => storageCache.read(loadStorageState),
    'storage:setLimit': async ({ limit }) => {
      storageCache.invalidate()
      const maxBytes = cacheLimitBytes(limit)
      const freed = maxBytes === null ? null : await adapter.trimStorage(maxBytes)
      // Stored only after the trim succeeded: a rejected write must not leave the
      // panel showing one ceiling and the disk enforcing another.
      setCacheLimit(uiDb, limit)
      if (freed && (freed.bytes > 0 || freed.count > 0)) onMediaCleared?.()
      const next: StorageState = { usage: await adapter.storageUsage(), limit }
      storageCache.seed(next)
      return next
    },
    'storage:clear': async ({ kinds }) => {
      storageCache.invalidate()
      const freed = await adapter.clearStorage(kinds)
      if (freed.bytes > 0 || freed.count > 0) onMediaCleared?.()
      const state: StorageState = {
        usage: await adapter.storageUsage(),
        limit: getCacheLimit(uiDb),
      }
      storageCache.seed(state)
      return {
        freedBytes: freed.bytes,
        state,
      }
    },

    /**
     * 隐私与安全 (design doc §9.11.3): one read for the six rows, one write per
     * row answered with what TDLib stored. The block list is a page of senders;
     * 移出 sends the sender the panel drew, because a blocked channel is not a user.
     */
    'privacy:get': () => adapter.privacyState(),
    'privacy:set': async ({ item, preset }) => ({ preset: await adapter.setPrivacy(item, preset) }),
    'blocked:list': (payload) => adapter.blockedSenders(payload),
    'blocked:remove': ({ kind, id }) => adapter.unblockSender({ kind, id }),

    /** 登录设备: the account's sessions, 下线 one, or 退出所有其他设备. */
    'sessions:list': () => adapter.activeSessions(),
    'sessions:terminate': ({ id }) => adapter.terminateSession(id),
    'sessions:terminateOthers': () => adapter.terminateOtherSessions(),

    /**
     * 数据与存储 → 自动下载 / 保存位置. The preset applies to TDLib before it is
     * stored (only what the protocol layer accepted is remembered), and the folder
     * comes from main's own picker — the renderer never types a filesystem path.
     */
    'downloads:get': () => downloadsState(),
    'downloads:setAuto': async ({ network, preset }) => {
      await adapter.setAutoDownload({ ...getAutoDownload(uiDb), [network]: preset })
      setAutoDownloadPreset(uiDb, network, preset)
      return downloadsState()
    },
    'downloads:clearPath': () => {
      setDownloadPath(uiDb, null)
      return downloadsState()
    },
    'downloads:pickPath': async () => {
      const win = BrowserWindow.getFocusedWindow()
      const options: Electron.OpenDialogOptions = {
        defaultPath: getDownloadPath(uiDb) ?? app.getPath('downloads'),
        properties: ['openDirectory', 'createDirectory'],
      }
      const result = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      const path = result.canceled ? undefined : result.filePaths[0]
      if (!path) return { path: null }
      setDownloadPath(uiDb, path)
      return { path }
    },
    'proxy:get': async () => proxyController.state() ?? proxyController.resolve({ apply: false }),
    /**
     * 设置 → 网络与代理. A manual configuration is applied before it is persisted
     * (§6.4: only a proxy the protocol layer accepted is stored), the mode change
     * is left to the controller, and the returned state is what the panel paints.
     */
    'proxy:set': async (payload) => {
      const previous = store.get().proxy
      if (payload.config !== undefined) {
        if (!payload.config) {
          // 关闭代理: forget the manual endpoint and use no proxy at all.
          // Every account's client carries its own proxy copy, so the write
          // goes through the manager rather than the active adapter alone.
          await accounts.setProxy(null)
          proxyController.markApplied(null)
          store.setProxy(null)
          store.setProxyMode('off')
        } else {
          const resolved = resolveProxySecrets(payload.config, previous)
          await accounts.setProxy(resolved)
          proxyController.markApplied(resolved)
          store.setProxy(toStoredProxy(payload.config, previous))
          store.setProxyMode('manual')
        }
      }
      if (payload.mode) store.setProxyMode(payload.mode)
      return proxyController.resolve()
    },
    'proxy:test': (payload) =>
      adapter.testProxy(resolveProxySecrets(payload.config, store.get().proxy)),
    /** 重新检测: re-read the OS proxy, probe it again, apply whatever answered. */
    'proxy:refresh': () => proxyController.refresh(),

    'network:get': () => ({ preferIpv6: store.get().preferIpv6 }),
    'network:connection': () => connection(),
    'network:set': async (payload) => {
      // Same rule as the proxy: only persist what the protocol layer accepted.
      await accounts.setPreferIpv6(payload.preferIpv6)
      store.setPreferIpv6(payload.preferIpv6)
    },

    'viewer:open': (payload) => {
      const focused = BrowserWindow.getFocusedWindow()
      openViewer(payload, isViewerWindow(focused) ? null : focused)
    },
    'viewer:init': () => viewerState(),
    'viewer:getBuffered': (payload) => ({ spans: getViewerBuffered(payload.fileId) }),
    'viewer:setBuffered': (payload) => {
      setViewerBuffered(payload.fileId, payload.spans)
    },
    'viewer:save': async (payload) => {
      const item = viewerItem(payload.fileId)
      if (item?.canBeSaved === false) throw new AppError('forbidden', '受保护的内容不能保存')
      // Only files the protocol layer just produced are ever copied.
      const source = await localFile(payload.fileId)
      const name = item?.fileName?.trim() || basename(source)
      const video = item?.kind === 'video'
      const options: Electron.SaveDialogOptions = {
        // 保存位置 overrides the OS folder; the filename still comes from the media.
        defaultPath: join(
          getDownloadPath(uiDb) ?? app.getPath(video ? 'videos' : 'pictures'),
          name,
        ),
        filters: [
          video
            ? { name: '视频', extensions: [extensionOf(name, 'mp4')] }
            : { name: '图片', extensions: [extensionOf(name, 'png')] },
        ],
      }
      const win = getViewerWindow()
      const result = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) return { canceled: true }
      await copyFile(source, result.filePath)
      return { canceled: false, path: result.filePath }
    },
    'viewer:copy': async (payload) => {
      const item = viewerItem(payload.fileId)
      if (item?.canBeSaved === false) throw new AppError('forbidden', '受保护的内容不能复制')
      // The clipboard holds bitmaps only; a video would need CF_HDROP, which
      // Electron does not expose, and the client does not offer it either.
      if (item?.kind === 'video') {
        throw new AppError('not_implemented', '视频不支持复制到剪贴板')
      }
      const source = await localFile(payload.fileId)
      const image = nativeImage.createFromPath(source)
      if (image.isEmpty()) throw new AppError('internal', 'Failed to decode the image')
      // Electron 45 replaced writeImage() with the web-standard clipboard: the
      // bitmap travels as a PNG Blob inside a ClipboardItem.
      await clipboard.write([
        new ClipboardItem({ 'image/png': new Blob([image.toPNG()], { type: 'image/png' }) }),
      ])
    },
    'viewer:reveal': async (payload) => {
      const source = await localFile(payload.fileId)
      shell.showItemInFolder(source)
    },
    'viewer:pin': (payload) => ({ onTop: setViewerPin(payload.onTop) }),
    /**
     * 定位到聊天位置. Unlike the client this keeps the viewer window open: the
     * shell is raised above it instead (index.ts), so the reader can look at both.
     */
    'viewer:locate': (payload) => {
      const chatId = viewerChatId()
      // A strip that came from no chat (即时预览's page, §8.9) has nowhere to go.
      if (chatId === null) throw new AppError('internal', '这条媒体不来自聊天')
      onLocate({ chatId, messageId: payload.messageId })
    },
    'viewer:close': () => {
      closeViewer()
    },

    /**
     * 群二维码 is a window of its own (like the client's), opened from the panel.
     * It fetches everything in one call: the chat, the faces for the collage and
     * the 7-day invite link the code encodes.
     */
    'qr:open': (payload) => {
      openQrWindow(payload.chatId, storedTheme(uiDb), BrowserWindow.getFocusedWindow())
    },
    'qr:info': async () => {
      const chatId = qrTarget()
      if (chatId === null) throw new AppError('internal', '二维码窗口没有打开任何群')
      const [chat, members, invite] = await Promise.all([
        adapter.getChat(chatId),
        adapter.chatMembers(chatId, 12).catch(() => []),
        adapter.inviteLink(chatId, true).catch(() => null),
      ])
      return { chat, members, invite, theme: storedTheme(uiDb) }
    },
    'qr:copy': async (payload) => {
      const image = nativeImage.createFromBuffer(Buffer.from(payload.png, 'base64'))
      if (image.isEmpty()) throw new AppError('internal', 'Failed to decode the QR image')
      // Same web-standard clipboard the viewer's 复制 uses (Electron 45 has no
      // writeImage any more); main owns it, so the frameless window needs no
      // clipboard permission of its own.
      await clipboard.write([
        new ClipboardItem({ 'image/png': new Blob([image.toPNG()], { type: 'image/png' }) }),
      ])
    },
    'qr:save': async (payload) => {
      const win = getQrWindow()
      const options: Electron.SaveDialogOptions = {
        defaultPath: join(getDownloadPath(uiDb) ?? app.getPath('pictures'), '群二维码.png'),
        filters: [{ name: '图片', extensions: ['png'] }],
      }
      const result = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) return null
      await writeFile(result.filePath, Buffer.from(payload.png, 'base64'))
      return { path: result.filePath }
    },
    'qr:share': async (payload) => {
      // 转发给朋友 sends the picture the window rasterised: write it where the
      // adapter's photo upload can read it, send, then remove the temporary file.
      const file = join(app.getPath('temp'), `wegram-qr-${Date.now()}.png`)
      await writeFile(file, Buffer.from(payload.png, 'base64'))
      try {
        await adapter.sendMedia({ chatId: payload.chatId, filePath: file, kind: 'photo' })
      } finally {
        await rm(file, { force: true })
      }
    },
    'qr:close': () => {
      closeQrWindow()
    },
    /**
     * 举报 is a window of its own (design doc §9.4.1): a Mini App reports its bot
     * without being closed, and the 资料卡 / message menu share the same surface.
     * The phased `reportChat` calls stay `users:report` / `messages:report`.
     */
    'report:open': (payload) => {
      openReportWindow(payload, storedTheme(uiDb), BrowserWindow.getFocusedWindow())
    },
    'report:state': () => reportWindowState(),
    'report:close': () => {
      closeReportWindow()
    },
  }
}

/**
 * The picker's 最近使用 row. It lives in ui.db's key/value table rather than its own
 * table because it is a single small list, and a corrupt value must never keep the
 * picker from opening — an unreadable row simply reads as empty.
 */
const RECENT_EMOJI_KEY = 'emoji.recent'

function readRecentEmoji(uiDb: UiDatabase): string[] {
  const raw = uiDb.getSetting(RECENT_EMOJI_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 32,
      )
      .slice(0, RECENT_EMOJI_LIMIT)
  } catch {
    return []
  }
}

/** Extension of a media file name, for the Save-As filter; the fallback if unknown. */
function extensionOf(name: string, fallback: string): string {
  const extension = name.includes('.') ? (name.split('.').pop() ?? '') : ''
  return /^[a-z0-9]{2,5}$/i.test(extension) ? extension.toLowerCase() : fallback
}
