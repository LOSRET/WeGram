---
title: Add a new window (新增独立窗口 / hash 路由)
aliases: 新窗口, add window, BrowserWindow, frameless, hash route, 独立窗口, 路由, 窗口, preload
---

# Add a window

## 何时用

Use for a new top-level or frameless `BrowserWindow`/`WebContentsView` surface, or a new hash
route in the renderer. Prefer extending an existing window if the task is a panel inside the
shell; read the owning feature card first. A window can carry sensitive state — only expose the
minimum IPC/preload surface.

## 步骤

1. **Protocol first if the window has its own state.** Add its request/response DTOs and
   channels in `packages/protocol/src/` (a domain module like `qr.ts`, `web.ts`, `miniapp.ts`
   or `settings.ts` is the pattern), and spread the channel table into `channels.ts`. Never
   expose raw paths, signed URLs, passwords, or unvalidated web payloads to the renderer.
2. **Main window factory.** Reuse `main/app-window.ts`'s `createAppWindow` /
   navigation/security policy and placement helpers (`displayForWindow`,
   `displayForCursor`, `centerOnDisplay`, `showWhenReady`, `repaintWindowChrome`) instead of
   constructing a bare `BrowserWindow`. Add a focused `main/<feature>-window.ts` that owns the
   single instance, geometry, target/reload state, and open/close helpers; examples:
   `settings-window.ts`, `viewer.ts`, `qr-window.ts`, `instant-view-window.ts`,
   `mini-app-window.ts`. Keep native menu/titlebar choices deliberate (frameless/floating
   windows are measured in HANDOFF §5/§6).
3. **Close/lifecycle ownership.** Register the window with the shell/quit flow in
   `main/index.ts` (and the relevant close handlers in `ipc/handlers.ts`): the shell close,
   sign-out, quit and app teardown must not leave an orphan window (or `window-all-closed`
   must not quit prematurely while swapping windows). For login/window lifetime, follow
   `features/login-accounts-windows.md`; create the next window before closing the old one.
   Parent only when always-on-top/child-close behavior is actually wanted (the viewer is
   intentionally unowned; settings is independent). If the window shows the current theme,
   paint from stored theme and follow `evt:theme`.
4. **Preload.** The normal renderer window uses the existing `preload/index.ts` (`window.tg`
   whitelist derived from protocol channels). Only a sandboxed guest needs a new preload
   (see `preload/miniapp.ts`); expose the narrowest possible bridge API, never Node/Electron
   objects. Add IPC handlers in `main/ipc/handlers.ts` (or the owning window module invoked
   from there) and pass validated payloads.
5. **Renderer route.** Add the screen under `renderer/src/screens/<Name>Window.tsx` (use
   existing `Modal`/window chrome/styles; the route page must not boot the chat shell or
   hydrate shell stores). In `main.tsx`, add the hash prefix branch in the same order style as
   `#viewer`, `#login`, `#settings`, `#miniapp`; for special backdrops set
   `document.documentElement.dataset['backdrop']` only as existing routes do. `App.tsx` owns
   shell-wide `evt:*` subscriptions — do not duplicate them in the side window.
6. **Wire entry/exit.** Add the entry action in the owning existing component/hook (e.g.
   setting row, viewer/message menu, bot button). Open/focus through an invoke channel; handle
   close via the window's own close channel or native close path. If the window can be opened
   for several targets, decide single-instance retarget + reload semantics explicitly (see
   `report-window.ts`, `instant-view-window.ts`, `mini-app-window.ts`). Return focus to the
   right owner on close.
7. **Tests and docs.** Pure sizing/layout/state rules go in a plain module + test (e.g.
   `viewer-size.test.ts`, `mini-app-controls.test.ts`); IPC/protocol shape tests where
   applicable. Update the owning feature card and `docs/HANDOFF.md` §4 if the architecture map
   changes; run `pnpm map:build` for new declarations/imports. UI behavior needs a detached
   Electron/mock check (or the window's real fixture) — pure tests cannot prove window
   lifecycle/timing.

## 验证

```powershell
pnpm typecheck
pnpm vitest run <pure-window-rule-test>
pnpm verify
```

Launch via `pwsh apps/desktop/scripts/launch-detached.ps1 -Mock` and inspect `.cache/app.log`;
exercise open, re-open/single-instance, close, app quit, theme repaint, multi-display/focus
where relevant. Real-TDLib-gated windows need the appropriate test-DC flow. Never use a real
account for writes.

## 相关

- [Add an IPC command](add-ipc-command.md)
- [Add a renderer feature](add-ui-feature.md)
