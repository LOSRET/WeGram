---
title: Add or change a renderer feature (新增 / 修改渲染层功能)
aliases: 前端功能, ui feature, renderer, react, component, 组件, 页面, 交互, hook, 纯逻辑, 样式, 状态
---

# Add or change a renderer feature

## 何时用

Use when the work is mostly visible UI/interaction in `apps/desktop/src/renderer/src/`. If it
needs a new contract or main-side behaviour, pair this with
[add-ipc-command](add-ipc-command.md); if the flow is message sending, also use
[add-send-type](add-send-type.md).

## 步骤

1. **Find the owner entry before inventing a component.** Use `pnpm where "<Chinese feature>"`
   and read the feature card. The shell is `App.tsx` → `components/MainShell.tsx` (three
   columns, overlays, toast, app menu); side windows are hash routes in `main.tsx` →
   `screens/*`. Inside the transcript the owner is `components/chat-pane/` +
   `components/message-list/`; the shared composer is `components/Composer.tsx` +
   `components/composer/ComposerCard.tsx`; settings panels live under `components/settings/`.
   Prefer adding a small module plus a call site over growing the owner.
2. **Separate rules from rendering.** Put time/size/layout/order/format/eligibility rules in
   `renderer/src/lib/*.ts` as plain functions with a sibling `*.test.ts` (Vitest is DOM-free).
   Pure rules already in `lib/` should be reused, not reimplemented in a component. Hooks that
   touch DOM/React stay in `lib/use*.ts` or next to the component; only pure logic belongs in
   tests without a DOM.
3. **State — only if shared or cross-component.** Local view state stays in the component
   (`useState`/refs). Shared data belongs in the store: types in `store/types.ts`, defaults in
   `store/initialState.ts`, pure reducers in `store/reducers.ts` (tests in `reducers.test.ts`),
   hooks/actions in `store/slices/*` and assembled by `store/useAppStore.ts`. Do not create a
   second cache for something main/store already owns. `messagesByChat` entries may only be
   created by `setHistory`/`prependHistory`; follow the store's existing update path.
4. **IPC and events.** Call `invoke('<literal-channel>', payload)` from the owning
   hook/component via `lib/ipc.ts`; never import Electron/Node. Subscribe to `evt:*` only in
   the existing subscription owner (`App.tsx` for shell-wide events; side-window pages for
   their own state) and handle gaps/re-sync through the existing path. If a new channel or
   field is needed, update `packages/protocol` first; if the browser preview needs the data,
   extend the mock adapter/fixtures or the preview bridge (preview-only code, never a runtime
   dependency of app logic).
5. **Build the component.** Reuse existing design primitives (`Modal`, `ConfirmDialog`,
   `ContextMenu`, `OverlayScrollbar`, `Avatar`, `Icon`, `SettingsRow`, …) and CSS tokens in
   `styles/`. Keep accessibility/focus/Esc behavior consistent with the surrounding modal/menu.
   Follow the visual contracts in `docs/HANDOFF.md` §5 for WeChat-style surfaces; don't
   reintroduce native scrollbars in long panes. If the feature is a new side window, use
   [add-window](add-window.md) too.
6. **Check timing and real layout.** Pure tests do not catch DOM/timing bugs. Use `-Mock`
   detached Electron or `cd apps/desktop; pnpm web` (maybe `?perf=1` for scroll perf) to
   exercise the interaction. Pay attention to visibility gates (never rAF alone—pair with a
   timeout fallback), anchored scrolling and side-window focus rules in the layer notes.
7. **Tests and docs.** Add pure tests beside new rules/reducers; run `pnpm typecheck`. Update
   the owning feature card if the UI flow or entry points changed. If declarations/imports
   changed, run `pnpm map:build`.

## 验证

```powershell
pnpm vitest run <pure-test-or-reducer-test>
pnpm typecheck
pnpm lint               # includes architecture and max-lines rules
pnpm verify             # final gate
```

Manual: `pwsh apps/desktop/scripts/launch-detached.ps1 -Mock` (logs in `.cache/app.log`) or
`cd apps/desktop; pnpm web`; verify the actual interaction and the cases listed in the feature
card. State in the report what was only type/test/build checked and what was manually checked.

## 相关

- [Add an IPC command](add-ipc-command.md)
- [Add a persisted setting](add-persisted-setting.md)
- [Add a window](add-window.md)
