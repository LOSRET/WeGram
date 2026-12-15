---
title: Telegram Mini Apps (小程序 / Web App / 签名 URL / 桥)
aliases: 小程序, Telegram Mini Apps, Mini App, Web App, Telegram Web App, 机器人小程序, 打开小程序, 小程序窗口, MiniAppWindow, MiniAppMenu, miniapp:open, miniapp:init, miniapp:press, miniapp:menu, miniapp:menuState, miniapp:menuPick, TelegramWebviewProxy, 小程序桥, 签名 URL, signed URL, tgWebAppData, CloudStorage, 云存储, Biometry, Windows Hello, 生物识别, 原生按钮, MainButton, SecondaryButton, BackButton, SettingsButton, 小程序主题, 小程序菜单, guest preload, 小程序入口, 菜单按钮, Web App key, evt:miniappControls, evt:miniappMenu
recipes: add-window, add-ipc-command, add-protocol-field, add-ui-feature
---

# Telegram Mini Apps

## 先看哪里
- `packages/protocol/src/miniapp.ts` owns `miniAppOpenRequestSchema` (four sources: `keyboard`, `inline`, `menu`, `link`), `miniAppStateSchema`, controls, press, menu and `MiniAppLaunch`.
  `evt:miniappControls` / `evt:miniappMenu` live in `packages/protocol/src/events.ts`; entry-button fields live in `packages/protocol/src/dto.ts` and `packages/protocol/src/user.ts`.
- Main flow: `apps/desktop/src/main/ipc/handlers.ts` handles `miniapp:open`: it checks auth is `ready`, asks `adapter.openMiniApp(payload, theme)` and passes the resulting URL only to `openMiniAppWindow` in `apps/desktop/src/main/mini-app-window.ts`.
  The renderer receives `void`; the window strip only learns `title` / `theme` / `controls`.
- Resolution seam: `packages/adapter-contract/src/adapter.ts` declares `openMiniApp`, `invokeWebAppCustomRequest`, `closeMiniApp` and `sendMiniAppData`.
  `apps/desktop/src/main/telegram/tdlib/webapp-api.ts` binds them; `apps/desktop/src/main/telegram/tdlib/actions/webapp.ts` calls `getWebAppUrl`, `openWebApp`, `getWebAppLinkUrl`, `closeWebApp`, `sendWebAppData` and `sendWebAppCustomRequest`.
- Guest side: `apps/desktop/src/preload/miniapp.ts` exposes only `TelegramWebviewProxy`; `apps/desktop/src/main/mini-app-bridge.ts` (`handleMiniAppEvent`) dispatches untrusted `web_app_*` events.
  `apps/desktop/src/main/mini-app-window.ts` owns the sandboxed `WebContentsView`, native controls, menu layer, theme delivery and launch release. Pure helpers: `apps/desktop/src/main/mini-app-controls.ts`, `apps/desktop/src/main/mini-app-cloud-storage.ts`, `apps/desktop/src/main/mini-app-theme.ts`; Windows Hello: `apps/desktop/src/main/mini-app-biometry.ts` + `apps/desktop/src/main/biometry-worker.ts`.
- Renderer: `apps/desktop/src/renderer/src/screens/MiniAppWindow.tsx` (`#miniapp`) draws only the strip and native bottom bar; `apps/desktop/src/renderer/src/screens/MiniAppMenu.tsx` (`#miniappmenu`) draws the ⋯ card in a second transparent view.
  Entry call sites are `apps/desktop/src/renderer/src/components/Composer.tsx`, `apps/desktop/src/renderer/src/components/message-list/InlineButtons.tsx`, `apps/desktop/src/renderer/src/components/ProfileCard.tsx`, `apps/desktop/src/renderer/src/lib/openTelegramLink.ts` and `apps/desktop/src/renderer/src/lib/telegramLink.ts`.
- Mock: `packages/mock-adapter/src/bots.ts` serves the offline `DEMO_PAGE` via `demoSignedUrl`; `packages/mock-adapter/src/index.ts` returns it from `openMiniApp` and keeps per-bot CloudStorage in memory.
  `apps/desktop/src/renderer/src/lib/preview/index.ts` answers desktop-only channels with `小程序窗口只在桌面版中可用`.

## 改动落点
- **Protocol / entry surfaces:** update `packages/protocol/src/miniapp.ts` first for a new request field or UI control, and `packages/protocol/src/events.ts` for a directed control/menu event.
  Entry fields live in `packages/protocol/src/dto.ts` (`InlineButton.webAppUrl`, `ReplyKeyboardButton.webAppUrl`) and `packages/protocol/src/user.ts` (`BotProfile.menu`); new sources also touch `miniAppOpenRequestSchema` and every entry call site above.
- **Adapter / TDLib:** extend `packages/adapter-contract/src/adapter.ts`, `apps/desktop/src/main/telegram/tdlib/webapp-api.ts` and `apps/desktop/src/main/telegram/tdlib/actions/webapp.ts`.
  Add TDLib request shaping there, never in renderer. The signed URL, launch id and bot id stay in main; `MiniAppLaunch` is not an IPC response.
- **Main IPC / window:** `apps/desktop/src/main/ipc/handlers.ts` wires `miniapp:open`, `init`, `menu`, `menuState`, `menuPick`, `reload`, `close` and `press`.
  `apps/desktop/src/main/mini-app-window.ts` owns window lifetime, target replacement, guest security, origin logging, closing confirmation, `layoutGuest`, `sendViewport`, menu layer and bridge sender checks; it is the only writer of `opened.target.url`, never returned by `miniapp:init` / `menuState`.
- **Main helpers / services:** edit `apps/desktop/src/main/mini-app-controls.ts` for partial button/visibility/colour/height rules, `apps/desktop/src/main/mini-app-cloud-storage.ts` for allowed methods and limits/result validation, and `apps/desktop/src/main/mini-app-theme.ts` for both SDK keys and TDLib numeric colours.
  Windows Hello lives in `apps/desktop/src/main/mini-app-biometry.ts` + `apps/desktop/src/main/biometry-worker.ts`; biometry rows/SQL live in `apps/desktop/src/main/store/ui-db.ts`; `apps/desktop/src/main/mini-app-bridge.ts` has no Electron imports and is the testable event table.
- **Preloads:** `apps/desktop/src/preload/miniapp.ts` is deliberately the guest's only API and caps `eventType` (64) / JSON payload (100 000 chars); never expose `window.tg` or Node/Electron objects there.
  Host strip/menu use `apps/desktop/src/preload/index.ts`; ordinary `miniapp:*` channels are allowlisted automatically from protocol tables.
- **Renderer host:** `apps/desktop/src/renderer/src/screens/MiniAppWindow.tsx` renders title/Back/⋯/× and the optional Main/Secondary bar from `miniapp:init` plus directed `evt:miniappControls`; clicks call `miniapp:press` and never navigate the guest.
  `apps/desktop/src/renderer/src/screens/MiniAppMenu.tsx` only paints `MiniAppMenu` rows and reports `id` / `null`; main owns rows and side effects. The window also follows `evt:theme`; keep main-process decisions out of both screens.
- **Tests / fixtures:** main pure suites are `apps/desktop/src/main/mini-app-bridge.test.ts`, `apps/desktop/src/main/mini-app-controls.test.ts`, `apps/desktop/src/main/mini-app-cloud-storage.test.ts`, `apps/desktop/src/main/mini-app-theme.test.ts` and `apps/desktop/src/main/telegram/tdlib/actions/webapp.test.ts`.
  Demo page / button fixtures are in `packages/mock-adapter/src/bots.ts` and `packages/mock-fixtures/src/data.ts`.

## 约束与坑
- **The signed URL never crosses IPC.** `apps/desktop/src/main/ipc/handlers.ts` passes the URL straight into `openMiniAppWindow`; `apps/desktop/src/main/mini-app-window.ts` stores it in main. The strip only knows `title` / `theme` / `controls`.
  Real resolution enforces `https:` in `apps/desktop/src/main/telegram/tdlib/actions/webapp.ts` (`signedUrl`); the mock's `data:` page is an offline fixture only. Never log a signed or failed-load URL (its fragment/query may carry `tgWebAppData`) — `originOf` exists for that.
- **TDLib launch parameters are mandatory.** Every `getWebAppUrl` / `openWebApp` / `getWebAppLinkUrl` call passes `application_name: 'tdesktop'` and current `theme` via `openParameters` / `miniAppTdlibTheme`; omitting `themeParameters` made strict SDKs reject the URL before mount (blank guest).
  URL handling: reply keyboard → `getWebAppUrl`; inline key / direct-URL menu → `openWebApp` (reserves `launchId`); `t.me` links and menu `t.me` links → `getWebAppLinkUrl`; `allow_write_access` stays `false`. Closing or retargeting releases an `openWebApp` launch via `closeMiniApp` → `closeWebApp`; other launches have no id and are a no-op.
- **Guest isolation is the boundary.** The guest is a `WebContentsView` (`sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, own preload), not an iframe or the host renderer. `miniapp:event` accepts only `event.sender === guest.webContents`; `parseMiniAppEvent` rejects malformed envelopes.
  `setWindowOpenHandler` denies new windows and sends http(s) external; `will-navigate` permits only the initial URL or same origin and externalises other URLs. Async bridge replies are dropped after reload/retarget via captured guest/session checks (`bridgeHost`, `showPopup`). Closing confirmation applies to user close, not forced app teardown.
- **Native controls are host-owned and pure.** `apps/desktop/src/main/mini-app-controls.ts` applies partial updates: empty text hides a button; colours require `#rrggbb`; positions are `left/right/top/bottom`; `withActionBarHeight` reserves 56 px per row (two rows only when both buttons are visible and Secondary is stacked).
  Main sends `evt:miniappControls` only to the `#miniapp` host; the host invokes `miniapp:press`; `pressMiniAppControl` checks visibility/active and emits `main_button_pressed`, `secondary_button_pressed`, `back_button_pressed` or `settings_button_pressed` without navigating. Back is in the 48 px strip; Settings is a menu row only when `settingsVisible`.
- **The ⋯ menu needs its own transparent `WebContentsView`.** The guest paints above the strip DOM, so `apps/desktop/src/renderer/src/screens/MiniAppMenu.tsx` is layered as `#miniappmenu`; main owns rows (`重载页面`, conditional `设置`, `使用条款`, `隐私政策`, `举报`) and effects (`pickMiniAppMenu`, `runMiniAppMenuAction`).
  The layer loads hidden, reveals after `did-finish-load`, is reused, closes on retarget/theme/resize, and returns keyboard focus to the guest. `举报` opens the separate report window parented to the Mini App and keeps the app open; terms/privacy use `openExternal`; Settings fires the control event.
- **Privileged bridges stay strict.** CloudStorage accepts only `saveStorageValue`, `getStorageValues`, `deleteStorageValues`, `getStorageKeys`; keys match `^[A-Za-z0-9_-]{1,128}$`, values are at most 4096 chars and key lists at most 1024. Unknown methods / oversized data never reach the adapter; TDLib's JSON result is shape-checked before `custom_method_invoked` returns with `req_id`.
  Biometry is Windows Hello via a worker thread (`win-hello` is synchronous); availability is false off Windows. Consent/token rows are keyed by user + bot in `ui.db`; tokens use `safeStorage` with a `dpapi:` prefix and fail closed if encryption is unavailable. Never emit a fake success.
- **One theme source, one window, one retarget policy.** `apps/desktop/src/main/mini-app-theme.ts` owns both `miniAppThemeParams` (SDK `theme_changed`) and `miniAppTdlibTheme` (`themeParameters`); `setMiniAppTheme` updates strip chrome and pushes `theme_changed`.
  `openMiniAppWindow` reuses one 560×780 frameless resizable window: a second app replaces the guest and releases the previous launch id; reload resets native controls and reuses the target; app close/log-out/quit/lock tears it down via main lifecycle. Use the Electron mock to verify this; browser preview cannot prove it.

## 验证
```powershell
pnpm vitest run apps/desktop/src/main/mini-app-bridge.test.ts apps/desktop/src/main/mini-app-controls.test.ts apps/desktop/src/main/mini-app-cloud-storage.test.ts apps/desktop/src/main/mini-app-theme.test.ts apps/desktop/src/main/telegram/tdlib/actions/webapp.test.ts
```
- Mock Electron: `pwsh apps/desktop/scripts/launch-detached.ps1 -NoSandbox -Mock`. From `WeGram 助手`, open a Mini App via inline `打开小程序`, reply-keyboard `首页`, profile `菜单` and the composer's `小程序`; verify one window retargets, the offline page responds, `TelegramWebviewProxy` is present, `WebApp.sendData` posts, CloudStorage round-trips, native Main/Secondary/Back/Settings clicks and theme changes work, and `举报` opens over the still-open app.
  Check `.cache/app.log` never prints the URL.
- Browser preview (`cd apps/desktop; pnpm web`) intentionally refuses Mini App window/bridge calls; do not use it to verify `WebContentsView`, menu layering, permissions or lifecycle. `pnpm verify` is the final gate.
