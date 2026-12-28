---
title: Login, accounts and window lifecycle (登录 二维码 退出登录 多账号 窗口)
aliases: 登录, 登录窗口, 登录态, 扫码登录, 登录二维码, 二维码, 二维码登录, 用手机号登录, 手机号登录, 验证码, 两步验证登录, 账号切换, 切换账号, 添加账号, 退出登录, 退出该账号, 退出当前账号, 多账号, 窗口生命周期, 启动失败, 连接已崩溃, login window, QR login, qr code, phone login, account switch, add account, logout, auth state, AuthState, BootState, AccountManager, syncWindowsToAuth, showMainWindow, login:enter, auth:qr, auth:reset, auth:logout, accounts:switch, accounts:add, accounts:logout, evt:auth, evt:accounts
recipes: add-window, add-ipc-command, add-ui-feature
---

# Login, accounts and window lifecycle

## 先看哪里
- Renderer routing: `apps/desktop/src/renderer/src/main.tsx` sends `#login/<accountId>` to `apps/desktop/src/renderer/src/screens/LoginWindow.tsx`, the plain route to the shell (`apps/desktop/src/renderer/src/App.tsx`), and other hashes (`#settings`, `#viewer`, `#qr`, `#screenshot`, `#miniapp`, `#report`, `#instantview`) to their own windows.
  `apps/desktop/src/renderer/src/screens/login/useLoginFlow.ts` follows only its account's `evt:auth`/`evt:boot`, drives QR and phone/code/register/password forms, and never hydrates the chat store.

- Renderer shell/accounts: `apps/desktop/src/renderer/src/App.tsx` is the one shell-wide `evt:*` subscriber; it filters every account-scoped event (auth, connection, chats, messages, …) by the active account, advances its `seq` baseline on boot/proxy events it does not act on, loads the account list, and remounts `MainShell` by `key={activeAccountId}`.
  `apps/desktop/src/renderer/src/components/AppMenu.tsx` calls `accounts:switch` / `accounts:add` / `accounts:logout`; `apps/desktop/src/renderer/src/store/slices/accounts.ts` `switchSession` resets account-scoped data.

- Protocol: `packages/protocol/src/dto.ts` `authStateSchema`; `packages/protocol/src/channels.ts` `auth:*`/`login:*`; `packages/protocol/src/events.ts` account-scoped `evt:auth`/`evt:boot` plus global `evt:accounts`; `packages/protocol/src/account.ts` `accountSchema` and `accountInvokeChannels`.

- Main lifecycle: `apps/desktop/src/main/index.ts` owns `authInteracted`, `pendingLogin`, `openLoginWindow`, `openLoginFor`/`cancelPendingLogin`, `showMainWindow`, `syncWindowsToAuth` and `activateAccount`.
  `apps/desktop/src/main/login-window.ts` creates the single 280×373 `#login/<id>` window, `apps/desktop/src/main/windows.ts` the shell, and `apps/desktop/src/main/app-window.ts` the shared window factory/security policy.

- Accounts: `apps/desktop/src/main/accounts/manager.ts` `AccountManager` owns one adapter/runtime per `ui.db` account row, starts them all, snapshots auth/boot/connection/unread, and enforces `MAX_ACCOUNTS = 3`. `apps/desktop/src/main/accounts/dirs.ts` `sessionFor` maps account 1 to `default` (with the dev `test`/override rules) and others to `a2`/`a3` under the userData `tdlib` directory; `apps/desktop/src/main/ipc/handlers.ts` routes `auth:*` by `context.senderId` through `accountForSender`, so a login window signs in its bound account.

- Adapter seam: `packages/adapter-contract/src/adapter.ts` auth methods (`submitPhone`, `submitCode`, `submitPassword`, `signUp`, `requestQrCode`, `restartAuth`, `logout`) and `auth`/`boot` events.
  Real: `apps/desktop/src/main/telegram/tdlib/auth.ts`, `apps/desktop/src/main/telegram/tdlib/updates.ts` `handleAuthorizationState`, `apps/desktop/src/main/telegram/tdlib/lifecycle.ts` `TdlibLifecycle`, `apps/desktop/src/main/telegram/tdlib/boot.ts` `BootTracker`. Mock: `packages/mock-adapter/src/index.ts` (`requestQrCode` auto-completes after 10 s; `logout` returns to `waitPhoneNumber`).

## 改动落点
- Protocol first: extend `authStateSchema` / auth or account channels in `packages/protocol/src/dto.ts`, `packages/protocol/src/channels.ts`, `packages/protocol/src/account.ts`, and account-scoped events in `packages/protocol/src/events.ts`; then widen `TelegramAdapter` in `packages/adapter-contract/src/adapter.ts`.
  Preload and router pick literal channels up automatically.

- Real adapter: add the TDLib request in `apps/desktop/src/main/telegram/tdlib/auth.ts` (or `apps/desktop/src/main/telegram/tdlib/lifecycle.ts` for client lifecycle) and map `updateAuthorizationState` in `apps/desktop/src/main/telegram/tdlib/updates.ts`; keep startup failures in `BootTracker`/`TdlibLifecycle` as `BootState`.

- Mock adapter: implement the same method/event in `packages/mock-adapter/src/index.ts` (`setAuth` emits `auth`; `completeLogin` emits `ready`/`online`).
  If the channel affects `pnpm web`, mirror it in `apps/desktop/src/renderer/src/lib/preview/index.ts`.

- Main IPC/store/windows: handlers in `apps/desktop/src/main/ipc/handlers.ts` (`login:*`, `auth:*`, `accounts:*`, around lines 232–357); account rows via `AccountManager` and `apps/desktop/src/main/store/ui-db.ts`.
  Window/auth decisions stay in `apps/desktop/src/main/index.ts` (`activateAccount` rebinds handlers, `syncWindowsToAuth`, `showMainWindow`) and the window modules. A new window/route belongs in `apps/desktop/src/main/app-window.ts` plus `apps/desktop/src/main/<name>-window.ts`, explicit close wiring in `apps/desktop/src/main/index.ts`, and a hash branch in `apps/desktop/src/renderer/src/main.tsx` (see `add-window`).

- Renderer login/account UI: `apps/desktop/src/renderer/src/screens/LoginWindow.tsx` plus `apps/desktop/src/renderer/src/screens/login/` (`QrStep`, `PhoneForm`, `ProfileStep`, `LoginFooter`, `apps/desktop/src/renderer/src/screens/login/useLoginFlow.ts`, `apps/desktop/src/renderer/src/screens/loginModel.ts`, copy tables), `apps/desktop/src/renderer/src/components/QrCode.tsx`, `apps/desktop/src/renderer/src/lib/qr.ts`, `apps/desktop/src/renderer/src/components/AppMenu.tsx`, `apps/desktop/src/renderer/src/store/slices/accounts.ts` (`switchSession`) and `apps/desktop/src/renderer/src/store/initialState.ts` (`DATA_DEFAULTS`).
  Shell account subscriptions live only in `apps/desktop/src/renderer/src/App.tsx`.

- Tests/fixtures: pure rules in `apps/desktop/src/main/accounts/dirs.test.ts` (`sessionFor`, `envTestDc`), `apps/desktop/src/renderer/src/screens/loginModel.test.ts`, `apps/desktop/src/renderer/src/screens/login/loginCopy.test.ts`, `apps/desktop/src/renderer/src/screens/login/bootCopy.test.ts`; mock QR/account changes show through `pwsh apps/desktop/scripts/launch-detached.ps1 -Mock`.

## 约束与坑
- **Window lifetime follows authorization.** `window-all-closed` quits immediately (`apps/desktop/src/main/index.ts`). `syncWindowsToAuth` creates the login window before closing the shell on non-ready auth, and `showMainWindow` creates the shell before closing login (`after-ready`/`immediate`). Keep the next window alive first when changing transitions.

- **User-driven login vs restored session.** Only handlers calling `onAuthInteraction` (`auth:start/code/password/signup/qr/reset`) set `authInteracted`. A `ready` with `authInteracted` opens the shell immediately and closes login; a startup-restored `ready` stays on the profile step until `login:enter` (which also activates a login-window account for 添加账号). `syncWindowsToAuth` must not raise an already-open shell over the settings window.

- **QR and phone reset.** `waitQr.link` is re-issued by TDLib through `evt:auth`; never cache one link, keep the QR unthemed with its internal white quiet zone. TDLib cannot cancel pending QR, so 用手机号登录 must call `auth:reset` → `TdlibLifecycle.restart()` (destroy + rebuild); `auth:start` is refused in `waitQr`. Mock QR auto-scans after 10 s.

- **Logout is a client rebuild; switch is a pointer move.** `TdlibLifecycle.logout()` waits for `logOut` to close the client (marking the close expected), then rebuilds on the same directories (`starting` + `idle`); without the rebuild the close looks like `crashed` 「连接已崩溃」. `accounts:switch` only activates an already-`ready` runtime and rebinds IPC via `activateAccount` (no reconnect). `accounts:logout` activates a fallback *before* logging out; `auth:logout` first closes the settings window.

- **Multi-account isolation.** Every account runs; only the active account's events reach shell data/IPC (`apps/desktop/src/main/index.ts` guard), while notifications are handled for all accounts and `evt:accounts` is global. A signing-in account (`pendingLogin`) publishes only `auth`/`boot`/`connection` to the bus — its chats/messages must never reach the shell, which keeps one account's data. A login window filters by `#login/<id>` and main binds its `senderId` (`AccountManager.bindSender`); `accounts:add` creates a row/client without activating. Closing an unfinished add cancels and removes its row (`pendingLogin`/`cancelPendingLogin`); `accounts:remove` accepts only an inactive, non-`ready` row; account 1 keeps `default` and only it honors `WEGRAM_TDLIB_DIR`/test-DC. `activateAccount` closes settings, viewer, instant view, Mini App and report windows before rebinding IPC: they belong to the account that opened them, and their file ids are per account.

- **Do not conflate state machines.** `BootState` (`starting`/`opening`/`connecting`/`failed`/`crashed`) is startup, `AuthState` is TDLib authorization, `ConnectionState` is network. `expectedClose` in `TdlibLifecycle` separates requested stop/logout/reset from unexpected close; unexpected close sets boot `crashed` and auth `closed`. The login window must not mount the shell store or subscribe to shell-wide data events.

- **Other windows are not owned by the shell.** Settings, viewer, instant view, Mini App and report windows are top-level and are explicitly closed by the shell `closed` handler, lock `onLocked`, account switch, logout and `before-quit` (`apps/desktop/src/main/index.ts`). Register a new window in those paths or `window-all-closed` can never fire.

## 验证
- Pure rules: `pnpm vitest run apps/desktop/src/main/accounts/dirs.test.ts apps/desktop/src/renderer/src/screens/loginModel.test.ts apps/desktop/src/renderer/src/screens/login/loginCopy.test.ts apps/desktop/src/renderer/src/screens/login/bootCopy.test.ts`.

- Types/contract: `pnpm typecheck` (protocol DTOs, both adapters, required `IpcHandlerMap` handlers).

- Mock/manual: `pwsh apps/desktop/scripts/launch-detached.ps1 -Mock`; verify QR → auto-scan opens the shell directly, 用手机号登录 → reset returns to phone form, `AppMenu` 添加账号 leaves the current shell untouched, cancel deletes the unfinished row, switch resets the shell and logout falls back or returns to login. Browser preview: `cd apps/desktop; pnpm web` at `http://localhost:5174/#login`.

- Real TDLib sign-in (QR with a phone, phone fallback/`auth:reset`, restored-session profile step) is not proven by mock tests; check it with an authorized session/test-DC login. `pnpm verify` is the final gate.
