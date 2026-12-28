import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { AppError, DEFAULT_SCREENSHOT_SHORTCUT, DEFAULT_SUMMON_SHORTCUT } from '@wegram/protocol'
import type {
  AppInfo,
  AuthState,
  ConnectionState,
  ProxyConfig,
  ShortcutsState,
} from '@wegram/protocol'
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  nativeTheme,
  powerMonitor,
  session,
} from 'electron'

import { parseApiCredentials } from './credentials'
import { createHandlers } from './ipc/handlers'
import { registerIpc, unregisterIpc } from './ipc/router'
import { closeLoginWindow, createLoginWindow, getLoginWindow } from './login-window'
import { installMediaProtocol, registerMediaScheme } from './media/protocol'
import { pruneVoiceNotes } from './media/voice-file'
import { NotificationCenter } from './notifications'
import { storedProxyToConfig, toProxyView } from './proxy'
import { ProxyController } from './proxy-controller'
import { describeProxy, parseProxyUrl } from './proxy-url'
import { reachableOverTcp, readInternetSettingsRaw, readSystemProxy } from './system-proxy'
import { watchSystemProxy } from './system-proxy-watch'
import { SettingsStore } from './store/settings'
import { cacheLimitBytes } from './storage-usage'
import {
  getAutoDownload,
  getBadgeNotifications,
  getCacheLimit,
  getCloseBehavior,
  getDesktopNotifications,
  getDownloadPath,
  getScreenshotShortcut,
  getSummonShortcut,
  hasAutoDownloadSettings,
  setScreenshotShortcut,
  setSummonShortcut,
} from './store/prefs'
import { UiDatabase } from './store/ui-db'
import { envTestDc } from './accounts/dirs'
import { AccountManager } from './accounts/manager'
import type { AccountRuntime } from './accounts/manager'
import type { AdapterEvent } from './telegram/adapter'
import type { TelegramAdapter } from './telegram/adapter'
import { publishAdapterEvent } from './telegram/events'
import { EventBus } from './telegram/updates'
import { createTray, destroyTray, setTraySummary } from './tray'
import { createLogger } from './util'
import { closeSettingsWindow, setSettingsTheme } from './settings-window'
import {
  clearViewerBuffered,
  closeViewer,
  hideViewerWithShell,
  reloadViewer,
  setViewerTheme,
  showViewerWithShell,
} from './viewer'
import { closeInstantViewWindow, setInstantViewTheme } from './instant-view-window'
import { closeMiniAppWindow, setMiniAppTheme } from './mini-app-window'
import { closeReportWindow } from './report-window'
import { createLockController } from './lock-controller'
import type { LockController } from './lock-controller'
import { startScreenshot } from './screenshot'
import {
  applyTitleBarTheme,
  createMainWindow,
  raiseShellAboveViewer,
  resolveTheme,
  storedTheme,
  themePreference,
} from './windows'

const logger = createLogger('main')
const isDev = !app.isPackaged

// package.json name is the scoped workspace name ("@wegram/desktop"), which
// would turn userData into a nested @wegram/desktop directory. Pin it.
app.setName('WeGram')
app.setPath('userData', join(app.getPath('appData'), 'WeGram'))

// Windows groups this process's toasts under one app identity. Without it the
// Notification API has no AppUserModelID to show and silently drops the toast.
app.setAppUserModelId('dev.wegram.desktop')

// A custom scheme must be declared privileged before the app is ready, otherwise
// <img>/<video>/fetch() in the renderer cannot load downloaded media.
registerMediaScheme()

let mainWindow: BrowserWindow | null = null
/** 多账号: the active account's client; the manager owns every client's client. */
let adapter: TelegramAdapter | null = null
let accounts: AccountManager | null = null
/** The active account's TDLib connection state; the shell seeds its header from it. */
let lastConnection: ConnectionState = 'connecting'
/** Owns the proxy in force (§6.4): the mode, the OS proxy and the reachability retry. */
let proxyController: ProxyController | null = null
/** Stops the Windows proxy-settings watcher; `null` before it starts or after quit. */
let stopProxyWatch: (() => void) | null = null
let bus: EventBus | null = null
let uiDb: UiDatabase | null = null
let notifications: NotificationCenter | null = null
/**
 * Set before `before-quit` stops the adapter: the stop closes the client, which
 * emits `auth: closed`, and that must not resurrect the login window mid-quit.
 */
let quitting = false
/**
 * True once this run has asked TDLib for something the user initiated (phone,
 * code, password, QR). A login that completes after that goes straight to the
 * shell, like WeChat; a session restored at startup instead stops on the profile
 * step until 进入 WeGram. See `syncWindowsToAuth`.
 */
let authInteracted = false
/**
 * 缓存上限 is enforced once per signed-in session. TDLib republishes `ready` when the
 * avatar cache learns a photo, and walking the cache on each of those would be a
 * filesystem scan for nothing.
 */
/** 缓存上限 is applied once per account per signed-in session (see applyCacheLimit). */
const cacheLimitApplied = new Set<number>()
/** 自动下载 is replayed once per account per signed-in session (applyAutoDownload). */
const autoDownloadApplied = new Set<number>()
/** 本地锁's live state; created with the windows it must close. */
let lock: LockController | null = null
/** The accelerators currently registered for 快捷键; `null` means off. */
let shortcuts: ShortcutsState = { summon: null, screenshot: null }
/**
 * 多账号: the account 添加账号 is signing in. Its login window is bound to that
 * account (not to the active one); closing it before the client is ready cancels
 * the add and drops the row, leaving the account on screen untouched.
 */
let pendingLogin: { accountId: number } | null = null
/** 多账号: republishes the account list from the window layer (bootstrap owns it). */
let refreshAccounts: (() => void) | null = null

loadDotEnv()

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    // Whichever window the app currently lives in: the shell once the login
    // window handed over, the login window before that.
    const win = mainWindow ?? getLoginWindow()
    if (!win || win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.focus()
  })

  void app.whenReady().then(bootstrap)
}

async function bootstrap(): Promise<void> {
  const userDataDir = app.getPath('userData')

  installMediaProtocol({ adapter: () => adapter })

  const store = new SettingsStore(join(userDataDir, 'settings.json'))
  store.load()

  const db = new UiDatabase(join(userDataDir, 'ui.db'))
  db.open()
  uiDb = db

  // 跟随系统: while the preference is 'system' the OS is the only thing that can
  // tell us the theme changed, and every window (plus the shell renderer through
  // evt:theme) has to follow it.
  nativeTheme.on('updated', () => {
    if (themePreference(db) === 'system') applyTheme(resolveTheme('system'))
  })

  // A viewer opened before the first theme change must still get a dark strip,
  // so seed the module with the stored theme instead of defaulting to light.
  setViewerTheme(storedTheme(db))
  setInstantViewTheme(storedTheme(db))

  // Recordings nobody can still be uploading are dead weight (see voice-file.ts).
  void pruneVoiceNotes(join(userDataDir, 'voice')).then((removed) => {
    if (removed > 0) logger.info(`pruned ${removed} old voice recording(s)`)
  })

  /**
   * The microphone is granted to the shell only.
   *
   * 语音消息 needs `getUserMedia` in the renderer, and Electron's default with no
   * handler is "allow everything" — which would also let the login, 群二维码 and
   * viewer windows open a device. Every other permission keeps that default (the
   * contact card's clipboard write is one); only `media` is narrowed, and only to
   * the window that actually owns the composer.
   */
  const isShell = (contents: Electron.WebContents | null): boolean =>
    mainWindow !== null && !mainWindow.isDestroyed() && contents === mainWindow.webContents
  /**
   * Our own pages come from the packaged `file://` bundle or the dev server. A
   * Mini App guest is a remote https page and must not inherit app permissions.
   */
  const isAppRenderer = (contents: Electron.WebContents | null): boolean => {
    if (!contents) return false
    try {
      const url = new URL(contents.getURL())
      if (url.protocol === 'file:') return true
      const devUrl = process.env['ELECTRON_RENDERER_URL']
      return devUrl ? url.origin === new URL(devUrl).origin : false
    } catch {
      return false
    }
  }
  /**
   * The microphone belongs to the shell only (语音消息). Text copy in our pages
   * uses `navigator.clipboard.writeText`; every other permission — clipboard
   * read, geolocation, notifications, … — is refused, so a remote Mini App page
   * cannot read the clipboard or ask for location.
   */
  const allowedPermission = (
    contents: Electron.WebContents | null,
    permission: string,
  ): boolean => {
    if (permission === 'media') return isShell(contents)
    return permission === 'clipboard-sanitized-write' && isAppRenderer(contents)
  }
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
    const allowed = allowedPermission(contents, permission)
    if (!allowed && permission === 'media') {
      logger.warn('refused microphone access outside the shell window')
    }
    callback(allowed)
  })
  session.defaultSession.setPermissionCheckHandler((contents, permission) =>
    allowedPermission(contents, permission),
  )

  // Credentials come from the environment (.env in development) and, for a release
  // artifact, from the value the build inlined (electron.vite.config.ts).
  const builtIn = parseApiCredentials(__WEGRAM_API_CREDENTIALS__)
  const apiId = Number(process.env.TELEGRAM_API_ID ?? 0) || builtIn?.apiId || 0
  const apiHash = (process.env.TELEGRAM_API_HASH ?? '').trim() || builtIn?.apiHash || ''

  // A packaged build must never present the fake data set: without credentials it is
  // a broken artifact (CI checks its secrets before packaging), and fixtures that look
  // like a working Telegram are worse than refusing to start.
  if ((apiId <= 0 || !apiHash) && !isDev) {
    dialog.showErrorBox(
      'WeGram 无法连接 Telegram',
      '这个安装包没有内置 TELEGRAM_API_ID / TELEGRAM_API_HASH。\n请用仓库 secrets 重新打包（见 .github/workflows/release.yml）。',
    )
    app.quit()
    return
  }

  // The proxy in force is decided in one place (main/proxy-controller.ts, §6.4):
  // an explicit manual configuration, then WEGRAM_PROXY, then the operating
  // system's proxy, then a direct connection. TDLib has to be created *with* its
  // proxy, so the first resolution happens before the adapter exists.
  let envProxy: ProxyConfig | null = null
  try {
    envProxy = parseProxyUrl(process.env['WEGRAM_PROXY'])
    if (envProxy) logger.info(`WEGRAM_PROXY overrides the system proxy: ${describeProxy(envProxy)}`)
  } catch (error) {
    logger.warn(
      'ignoring invalid WEGRAM_PROXY:',
      error instanceof Error ? error.message : String(error),
    )
  }

  const controller = new ProxyController({
    mode: () => store.get().proxyMode,
    manualConfig: () => storedProxyToConfig(store.get().proxy),
    manualView: () => toProxyView(store.get().proxy),
    envProxy,
    readSystemProxy: () => readSystemProxy(logger),
    reachable: reachableOverTcp,
    logger,
    // The system proxy can change while the app runs (the reader's proxy client is
    // closed or reopened); every open 网络与代理 panel repaints from here.
    onChange: (state) => bus?.publish('evt:proxy', state),
  })
  proxyController = controller

  // No apply: the account clients below are created with this answer.
  const initialProxy = (await controller.resolve({ apply: false })).active

  const sessionOverride = process.env['WEGRAM_TDLIB_DIR']?.trim()

  /**
   * 多账号: every account's client reports here.
   *
   * The shell holds one account's data, so only the active account may repaint a
   * window or raise a toast; a background account keeps its snapshots in the
   * manager until the switcher and its unread badge arrive (P3).
   */
  const handleAccountEvent = (accountId: number, event: AdapterEvent): void => {
    // 缓存上限 is per client and once per signed-in session, so it is applied for
    // every account — including a background one that signs in later.
    if (event.type === 'auth') {
      if (event.state.kind === 'ready') {
        applyCacheLimit(accountId)
        applyAutoDownload(accountId)
      } else {
        cacheLimitApplied.delete(accountId)
        autoDownloadApplied.delete(accountId)
      }
    }
    // A desktop notification is an OS concern: it never crosses IPC. Any account
    // may raise one — the toast names the account and its click switches first.
    if (event.type === 'notification') {
      const label = accounts?.views().find((view) => view.id === accountId)?.firstName ?? ''
      notifications?.notify({
        accountId,
        accountLabel: label,
        chatId: event.chatId,
        messageId: event.messageId,
        title: event.title,
        text: event.text,
        isSilent: event.isSilent,
        date: event.date,
        ...(event.topicId === undefined ? {} : { topicId: event.topicId }),
      })
      return
    }
    // The shell holds one account's data: only the active account may repaint it.
    // A login window is the exception — it signs in its own account, which may not
    // be the active one yet, and that account must reach *it* without touching the
    // shell's windows. So the bypass below is limited to publishing.
    const isActive = accounts !== null && accountId === accounts.activeIdValue()
    const signingIn = pendingLogin?.accountId === accountId
    if (!accounts || (!isActive && !signingIn)) return
    if (isActive) {
      // Windows follow authorization, not the renderer: the shell may only exist
      // while an account is signed in (see syncWindowsToAuth).
      if (event.type === 'auth') syncWindowsToAuth(event.state)
      if (event.type === 'connection') lastConnection = event.state
    }
    // A login window only follows its own authorization stream. Its chats and
    // messages must not reach the event bus: every window receives the bus, and
    // the shell would apply another account's data to the account it is showing.
    if (
      !isActive &&
      event.type !== 'auth' &&
      event.type !== 'boot' &&
      event.type !== 'connection'
    ) {
      return
    }
    if (bus) publishAdapterEvent(bus, accountId, event)
  }

  // One TDLib client per account (design doc §15). The manager reads the rows,
  // creates the clients and activates the one the last run left active.
  const manager = new AccountManager({
    userDataDir,
    uiDb: db,
    logger,
    ...(apiId > 0 ? { apiId } : {}),
    ...(apiHash ? { apiHash } : {}),
    allowMock: isDev,
    applicationVersion: app.getVersion(),
    initialProxy,
    initialPreferIpv6: store.get().preferIpv6,
    envTestDc: envTestDc(process.env['WEGRAM_TDLIB_TEST_DC']),
    ...(sessionOverride ? { envSessionDir: sessionOverride } : {}),
    onEvent: (accountId, event) => handleAccountEvent(accountId, event),
  })
  accounts = manager
  manager.load()
  const createdAdapter = manager.active().adapter
  adapter = createdAdapter
  controller.attach({
    // The proxy is one decision, but every TDLib client carries its own copy.
    applyProxy: (config) => manager.setProxy(config),
    testProxy: (config) => createdAdapter.testProxy(config),
  })
  controller.markApplied(initialProxy)
  controller.start()
  // Waking up is the one moment the OS proxy commonly changed while we slept.
  powerMonitor.on('resume', () => {
    void controller.refresh()
  })
  // Windows has no system-proxy change event we can subscribe to; a cheap
  // registry fingerprint poll lets a changed OS proxy be re-read, re-probed and
  // applied right away instead of waiting for the next 30 s tick. It only reads
  // while 跟随系统代理 is the effective choice (no env override).
  if (process.platform === 'win32') {
    stopProxyWatch = watchSystemProxy({
      read: readInternetSettingsRaw,
      enabled: () => store.get().proxyMode === 'system' && envProxy === null,
      onChange: () => {
        void controller.refresh().catch((error: unknown) => {
          logger.warn('proxy refresh after a system proxy change failed:', error)
        })
      },
      logger,
    })
  }

  bus = new EventBus({
    send: (channel, envelope) => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send(channel, envelope)
      }
    },
  })
  /**
   * Raise the shell and hand it a chat + message. Used by the viewer's 定位 and by
   * a notification click: both mean "show me this conversation, now".
   */
  const openChatAt = ({
    chatId,
    messageId,
    topicId,
  }: {
    chatId: number
    messageId: number
    /** 话题 (design doc §9.12): a forum hit opens its topic first. */
    topicId?: number
  }): void => {
    const win = mainWindow
    if (!win || win.isDestroyed()) return
    raiseShellAboveViewer(win)
    bus?.publish('evt:locate', {
      chatId,
      messageId,
      ...(topicId === undefined ? {} : { topicId }),
    })
  }

  notifications = new NotificationCenter({
    getShellWindow: () => mainWindow,
    onOpen: (target) => {
      // 多账号: a toast belongs to one account; clicking it means "show me that
      // account's chat", so the shell switches before it is raised.
      const runtime = accounts?.find(target.accountId)
      if (runtime && !accounts?.isActive(target.accountId)) activateAccount(runtime)
      openChatAt(target)
    },
    // 设置 → 消息通知's master switch, read per delivery (it is local, ui.db state).
    enabled: () => getDesktopNotifications(db),
  })

  const info: AppInfo = {
    version: app.getVersion(),
    appVersion: app.getVersion(),
    adapter: adapter.kind,
    userDataPath: userDataDir,
  }

  /**
   * 本地锁 (design doc §9.11.3). It is created before the handler table because the
   * table answers `lock:*`, and it starts locked when the reader left it enabled:
   * a lock that only engages after a manual press would not cover a restart.
   */
  const lockController = createLockController({
    uiDb: db,
    publish: (locked) => bus?.publish('evt:lock', { locked }),
    onLocked: () => {
      // Every window that shows the account goes away; the shell paints the lock
      // screen in place, so its own window stays (and comes forward).
      closeSettingsWindow()
      closeViewer()
      closeInstantViewWindow()
      closeMiniAppWindow()
      closeReportWindow()
      const win = mainWindow
      if (win && !win.isDestroyed()) {
        if (win.isMinimized()) win.restore()
        win.show()
        win.focus()
      }
    },
  })
  lock = lockController

  /**
   * 多账号: every channel answers for the account the shell shows, so switching
   * accounts rebinds this table to the new client instead of threading an
   * account id through every payload. The switcher's own channels talk to the
   * manager directly, which is why they survive the rebind.
   */
  /**
   * 多账号: makes `runtime` the account the shell answers for. The client stays
   * alive; what changes is which adapter the handler table, the windows and the
   * event stream describe.
   */
  function activateAccount(runtime: AccountRuntime): void {
    // File ids are per account and the viewer is about to switch adapters.
    clearViewerBuffered()
    // Auxiliary windows belong to the account that opened them. Leaving them up
    // would show account A's media/settings over account B, and the viewer's
    // save/copy/stream calls would use B's adapter with A's file ids.
    closeViewer()
    closeMiniAppWindow()
    closeInstantViewWindow()
    closeReportWindow()
    closeSettingsWindow()
    adapter = runtime.adapter
    lastConnection = runtime.connection
    // The old account's conversation is gone; a toast for that chat must not be
    // suppressed for the new one.
    notifications?.clearActiveChat()
    installHandlers()
    // 多账号: the list goes first. The shell filters `evt:auth` by its active
    // account id, so the new account has to be announced before its snapshot or
    // the header would keep the previous account's name.
    publishAccountSummary()
    bus?.publish('evt:auth', runtime.auth, runtime.account.id)
    // The rail's online line belongs to the account being shown, and the renderer
    // just cleared its copy along with the account's data.
    bus?.publish('evt:connection', runtime.connection, runtime.account.id)
    syncWindowsToAuth(runtime.auth)
  }

  /**
   * 多账号: one place publishes the account list and refreshes the tray tooltip, so
   * the switcher and the notification area can never disagree about the totals.
   */
  function publishAccountSummary(): void {
    if (!accounts) return
    const views = accounts.views()
    bus?.publish('evt:accounts', { accounts: views })
    setTraySummary({
      accounts: views.length,
      unread: views.reduce((sum, view) => sum + view.unread, 0),
      activeName: views.find((view) => view.active)?.firstName ?? '',
      // 角标未读数 is local: the tooltip still counts, only the dot obeys the switch.
      badge: uiDb ? getBadgeNotifications(uiDb) : true,
    })
  }
  refreshAccounts = publishAccountSummary

  function installHandlers(): void {
    unregisterIpc()
    registerIpc(
      createHandlers({
        adapter: manager.active().adapter,
        accounts: manager,
        onActiveChanged: activateAccount,
        onAccountsChanged: publishAccountSummary,
        onOpenLoginFor: openLoginFor,
        accountForSender: (senderId) => manager.accountForSender(senderId),
        store,
        uiDb: db,
        info,
        proxyController: controller,
        connection: () => lastConnection,
        // Every window repaints from here: the shell's native strip, the viewer, the
        // settings window and the shell renderer (via evt:theme). Missing one is how
        // "I switched to dark and this window stayed light" happens (design doc §9.11.4).
        onThemeChange: applyTheme,
        /**
         * 发送消息 or 消息字号 changed in the settings window: the shell reads both
         * from its store, so they are delivered like any other state change.
         */
        onSettingsChange: (settings) => bus?.publish('evt:settings', settings),
        onBadgeChange: publishAccountSummary,
        applyShortcuts,
        lock: lockController,
        // The login window's 进入 button: it may be signing in an account that is
        // not the active one (添加账号), so activation happens here, then the shell
        // takes over and the login window goes.
        onLoginEnter: (accountId) => {
          pendingLogin = null
          const runtime = accounts?.find(accountId)
          if (runtime && !accounts?.isActive(accountId)) {
            accounts?.activate(accountId)
            activateAccount(runtime)
          }
          showMainWindow(storedTheme(db), 'after-ready')
        },
        onAuthInteraction: () => {
          authInteracted = true
        },
        /**
         * 定位到聊天位置: the viewer stays open, the shell comes forward above it and
         * the renderer opens the conversation on that message.
         */
        onLocate: openChatAt,
        /**
         * Which conversation the shell is showing, so a toast for that chat can be
         * suppressed while the window is focused (see NotificationCenter).
         */
        setActiveChat: (chatId) => {
          const active = accounts?.activeIdValue()
          if (active === undefined) return
          // The renderer reports the conversation *it* shows, which is the active
          // account's — the toast filter has to compare both.
          notifications?.setActiveChat(active, chatId)
        },
        /**
         * 数据与存储 deleted cache files. The shell drops every cached
         * `wx-media://` URL and re-downloads what it is showing; the viewer is a
         * separate window with its own store, so it starts over instead.
         */
        onMediaCleared: () => {
          bus?.publish('evt:mediaCleared', {})
          clearViewerBuffered()
          reloadViewer()
        },
      }),
    )
  }
  installHandlers()

  // The app starts in the login window, like WeChat: an existing TDLib session
  // lands on the profile step, a fresh one on the phone form. The shell window is
  // only created once the reader clicks 进入 WeGram.
  openLoginWindow()

  // The notification-area icon: a shortcut back to a minimized window, and a way
  // out without hunting for the shell.
  createTray({
    onOpen: () => {
      const win = mainWindow ?? getLoginWindow()
      if (!win || win.isDestroyed()) {
        openLoginWindow()
        return
      }
      raiseShellAboveViewer(win)
      showViewerWithShell()
    },
  })
  // The tooltip is built from the account list, which exists before the tray does.
  publishAccountSummary()

  // 快捷键 → 唤出主窗口 / 截图: registered once, before any account signs in. A
  // stored shortcut another program has taken falls back to the default, then off,
  // so the settings panel never shows an accelerator that is not listening.
  startShortcuts()

  await manager.startAll()
  logger.info(`${manager.all().length} account(s) running, active ${manager.activeIdValue()}`)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openLoginWindow()
  })
}

/**
 * 数据与存储 → 缓存上限, applied once per account per signed-in session. The
 * setting's own write trims immediately (`storage:setLimit`); without this second
 * moment a ceiling chosen once would never matter again and the cache would grow
 * past it forever. `optimizeStorage` needs an authorized client, which is why this
 * hangs off the auth event rather than `bootstrap` — and it is per client, so a
 * background account that signs in later gets its own trim.
 */
function applyCacheLimit(accountId: number): void {
  if (cacheLimitApplied.has(accountId) || !uiDb) return
  const runtime = accounts?.find(accountId)
  if (!runtime) return
  cacheLimitApplied.add(accountId)
  const bytes = cacheLimitBytes(getCacheLimit(uiDb))
  if (bytes === null) return
  void runtime.adapter.trimStorage(bytes).catch((error: unknown) => {
    logger.warn(
      `cache limit not applied to account ${accountId}:`,
      error instanceof Error ? error.message : String(error),
    )
  })
}

/**
 * 自动下载, replayed once per account per signed-in session. TDLib has no readable
 * "current preset", so the local choice in `ui.db` is the only source; writing it
 * at every `ready` keeps a second device's change from being the value in force.
 * An install that never touched the group has no stored keys and is left alone.
 */
function applyAutoDownload(accountId: number): void {
  if (autoDownloadApplied.has(accountId) || !uiDb) return
  if (!hasAutoDownloadSettings(uiDb)) return
  const runtime = accounts?.find(accountId)
  if (!runtime) return
  autoDownloadApplied.add(accountId)
  const state = getAutoDownload(uiDb)
  void runtime.adapter.setAutoDownload(state).catch((error: unknown) => {
    autoDownloadApplied.delete(accountId)
    logger.warn(
      `auto-download not applied to account ${accountId}:`,
      error instanceof Error ? error.message : String(error),
    )
  })
}

/** 唤出主窗口: raise the shell, or the login window while signed out. */
function summonApp(): void {
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : getLoginWindow()
  if (!win || win.isDestroyed()) {
    openLoginWindow()
    return
  }
  raiseShellAboveViewer(win)
  if (mainWindow === win) showViewerWithShell()
}

/**
 * 截图: freeze the display under the pointer, leaving the app itself out of the
 * picture. WeChat hides its own windows first for the same reason; the wait is the
 * one frame DWM needs to paint the desktop without them, and the windows come back
 * behind the overlay either way.
 */
async function captureScreen(): Promise<void> {
  if (!uiDb || lock?.isLocked()) return
  const saveDir = getDownloadPath(uiDb) ?? app.getPath('pictures')
  const hidden = BrowserWindow.getAllWindows().filter((win) => win.isVisible())
  for (const win of hidden) win.hide()
  if (hidden.length > 0) await new Promise((resolve) => setTimeout(resolve, 120))
  try {
    await startScreenshot({ saveDir })
  } catch (error) {
    logger.warn(
      'screenshot failed:',
      error instanceof Error ? error.message : String(error),
    )
  } finally {
    for (const win of hidden) {
      if (win.isDestroyed()) continue
      // The overlay is on top; showing the shell behind it is what makes the
      // capture feel like it did not close the app.
      win.showInactive()
    }
  }
}

/** The action one accelerator runs. */
function shortcutAction(kind: keyof ShortcutsState): () => void {
  return kind === 'summon' ? summonApp : () => void captureScreen()
}

function registerShortcut(kind: keyof ShortcutsState, accelerator: string): boolean {
  try {
    return globalShortcut.register(accelerator, shortcutAction(kind))
  } catch {
    return false
  }
}

/**
 * 快捷键 (design doc §9.11.3): registers the pair and answers by throwing when
 * another program owns one of them. Both previous accelerators are restored on
 * failure, so a rejected change never leaves the app with half of a working pair —
 * or with a screenshot key that collides with 唤出主窗口.
 */
function applyShortcuts(next: ShortcutsState): void {
  if (next.summon && next.summon === next.screenshot) {
    throw new AppError('invalid_payload', '两个快捷键不能相同')
  }
  const previous = shortcuts
  const release = (state: ShortcutsState): void => {
    if (state.summon) globalShortcut.unregister(state.summon)
    if (state.screenshot) globalShortcut.unregister(state.screenshot)
  }
  release(previous)
  for (const kind of ['summon', 'screenshot'] as const) {
    const accelerator = next[kind]
    if (!accelerator) continue
    if (registerShortcut(kind, accelerator)) continue
    release(next)
    for (const restore of ['summon', 'screenshot'] as const) {
      const old = previous[restore]
      if (old) registerShortcut(restore, old)
    }
    throw new AppError(
      'invalid_payload',
      kind === 'summon'
        ? '这个快捷键已被其他程序占用，唤出主窗口没有改变'
        : '这个快捷键已被其他程序占用，截图没有改变',
    )
  }
  shortcuts = next
}

/**
 * Startup registration: each stored accelerator, then its default, then off. The
 * settings panel must never show a shortcut that is not actually listening.
 */
function startShortcuts(): void {
  if (!uiDb) return
  shortcuts = { summon: null, screenshot: null }
  for (const kind of ['summon', 'screenshot'] as const) {
    const desired = kind === 'summon' ? getSummonShortcut(uiDb) : getScreenshotShortcut(uiDb)
    const fallback =
      kind === 'summon' ? DEFAULT_SUMMON_SHORTCUT : DEFAULT_SCREENSHOT_SHORTCUT
    const other = kind === 'summon' ? shortcuts.screenshot : shortcuts.summon
    let registered: string | null = null
    for (const candidate of [desired, fallback]) {
      if (!candidate || candidate === other) continue
      if (registerShortcut(kind, candidate)) {
        registered = candidate
        break
      }
    }
    shortcuts = { ...shortcuts, [kind]: registered }
    if (kind === 'summon') setSummonShortcut(uiDb, registered)
    else setScreenshotShortcut(uiDb, registered)
    if (registered !== desired) {
      logger.warn(`${kind} shortcut fell back to ${registered ?? 'off'}`)
    }
  }
}

/**
 * Applies one resolved theme everywhere it is visible. The renderer half arrives
 * through `evt:theme`; the three native windows have to be repainted here.
 */
function applyTheme(theme: 'light' | 'dark'): void {
  applyTitleBarTheme(mainWindow, theme)
  setViewerTheme(theme)
  setInstantViewTheme(theme)
  setSettingsTheme(theme)
  setMiniAppTheme(theme)
  bus?.publish('evt:theme', { theme })
}

/**
 * 多账号: 添加账号's window. Records the pending login first, so the same window's
 * `closed` handler can tell a cancel (not signed in yet → drop the row) from a
 * finished login.
 */
function openLoginFor(accountId: number): void {
  pendingLogin = { accountId }
  openLoginWindow(accountId)
}

/**
 * Opens (or re-focuses) the standalone login window for one account.
 *
 * The window is bound to that account twice: the hash tells the renderer which
 * `evt:auth` stream to follow, and `manager.bindSender` tells main which client
 * its `auth:*` calls answer for. Closing it before the client is ready is the
 * cancel path of 添加账号.
 */
function openLoginWindow(accountId = accounts?.activeIdValue()): BrowserWindow | null {
  if (accountId === undefined) return null
  const existing = getLoginWindow()
  if (existing) {
    if (accounts?.accountForSender(existing.webContents.id) === accountId) {
      if (existing.isMinimized()) existing.restore()
      existing.focus()
      return existing
    }
    // One login window at a time: serving another account means starting over.
    existing.close()
  }
  const win = createLoginWindow(storedTheme(uiDb), accountId)
  const senderId = win.webContents.id
  accounts?.bindSender(senderId, accountId)
  win.once('closed', () => {
    accounts?.unbindSender(senderId)
    cancelPendingLogin(accountId)
  })
  return win
}

/**
 * 多账号: the login window of an added account was closed before it signed in.
 * The row goes away and the account the shell was showing is untouched — it was
 * never deactivated, which is what made this a clean cancel.
 */
function cancelPendingLogin(accountId: number): void {
  if (pendingLogin?.accountId !== accountId) return
  pendingLogin = null
  const runtime = accounts?.find(accountId)
  if (!runtime || runtime.auth.kind === 'ready') return
  void runtime.adapter.stop()
  accounts?.remove(accountId)
  refreshAccounts?.()
}

/**
 * Opens (or re-focuses) the shell window and dismisses the login window.
 *
 * The shell is created first and the login window is closed from its
 * `ready-to-show` handler: closing the last window would trip
 * `window-all-closed` and quit the app mid-hand-over.
 */
function showMainWindow(theme: 'light' | 'dark', closeLogin: 'immediate' | 'after-ready'): void {
  const existing = mainWindow
  if (existing && !existing.isDestroyed()) {
    // The window may be hidden (关闭到托盘 + logout 取消了 close); focus() alone
    // does not show it again.
    raiseShellAboveViewer(existing)
    closeLoginWindow()
    return
  }

  const win = createMainWindow(theme)
  mainWindow = win
  // A notification flashed the task bar; the flash stops as soon as the reader
  // comes back, however they did it.
  win.on('focus', () => {
    if (!win.isDestroyed()) win.flashFrame(false)
  })
  /**
   * 关闭主窗口 follows 通用's preference: hide into the tray, or quit as before.
   * Hiding is not closing, so the windows that a quit would take down must be dealt
   * with here — otherwise the reader gets a settings sheet floating over nothing.
   */
  win.on('close', (event) => {
    if (quitting) return
    if (getCloseBehavior(uiDb) === 'tray') {
      event.preventDefault()
      closeSettingsWindow()
      closeInstantViewWindow()
      closeMiniAppWindow()
      closeReportWindow()
      hideViewerWithShell()
      win.hide()
    }
  })
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
    // The viewer and the settings window are separate top-level windows: they do not
    // die with this one, and `window-all-closed` would never fire if they lingered.
    closeViewer()
    closeSettingsWindow()
    closeInstantViewWindow()
    closeMiniAppWindow()
    closeReportWindow()
  })
  if (closeLogin === 'immediate') {
    // First sign-in: the login window must not linger on the profile step. The
    // shell already exists (hidden), so `window-all-closed` cannot fire here.
    closeLoginWindow()
  } else {
    win.once('ready-to-show', () => closeLoginWindow())
  }
}

/**
 * Authorization can leave `ready` without the renderer asking: TDLib may close
 * the client, and 退出登录 is an invoke whose auth event arrives after the
 * request. The shell cannot stay open without an account, so swap back to the
 * login window — created first, or `window-all-closed` would quit the app in
 * the gap.
 */
function syncWindowsToAuth(state: AuthState): void {
  if (quitting) return
  if (state.kind === 'ready') {
    /**
     * WeChat's rule: the sign-in itself ends in the main window, while a session
     * restored at startup stops on the profile step (`login:enter` opens the
     * shell). `authInteracted` is what tells the two apart.
     */
    // Only create the shell; an already open shell must not be raised over the
    // settings window that caused the event (编辑资料 writes the auth snapshot).
    if (authInteracted && !mainWindow) showMainWindow(storedTheme(uiDb), 'immediate')
    return
  }
  if (!mainWindow) return
  closeMiniAppWindow()
  openLoginWindow()
  mainWindow.close()
}

/**
 * Minimal .env support for development: credentials must never be hard-coded
 * and must come from the user's own my.telegram.org application (design doc §10).
 */
function loadDotEnv(): void {
  const candidates = [join(process.cwd(), '.env'), join(app.getAppPath(), '.env')]
  for (const file of candidates) {
    try {
      for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
        const match = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/.exec(line)
        if (!match?.[1]) continue
        if (process.env[match[1]]) continue
        process.env[match[1]] = (match[2] ?? '').replace(/^["']|["']$/g, '')
      }
    } catch {
      // No .env is a valid state: the mock adapter runs instead.
    }
  }
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  // The adapter stop below emits `auth: closed`; that is a teardown, not a logout.
  quitting = true
  closeSettingsWindow()
  closeMiniAppWindow()
  closeReportWindow()
  bus?.dispose()
  bus = null
  unregisterIpc()
  notifications?.dispose()
  notifications = null
  globalShortcut.unregisterAll()
  shortcuts = { summon: null, screenshot: null }
  lock?.dispose()
  lock = null
  destroyTray()
  stopProxyWatch?.()
  stopProxyWatch = null
  proxyController?.stop()
  proxyController = null
  void accounts?.stopAll()
  accounts = null
  adapter = null
  uiDb?.close()
  uiDb = null
})
