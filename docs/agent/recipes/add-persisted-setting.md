---
title: Add a persisted setting (新增设置项 / 持久化偏好)
aliases: 设置项, 新设置, persisted setting, preference, 偏好, ui.db, settings.json, 持久化, 保存设置, appSettings, prefs
---

# Add a persisted setting

## 何时用

Use when adding a switch/choice/value that must survive a restart, or changing where an
existing setting is stored/read. First decide the owner (HANDOFF §9.11.3's ownership rule):

- **UI/local preference** → `ui.db` (`main/store/prefs.ts` or a domain store method);
- **must exist before any window** (proxy config, TDLib network options) → `settings.json` via
  `main/store/settings.ts`, secrets sealed through `main/security/secrets.ts`;
- **server/Telegram account state** → protocol channel + TDLib action/mocks, not `ui.db`;
- **OS state** (login item, global shortcuts) → read/write the OS API, never mirror it in
  `ui.db` (see `autostart.ts`, shortcuts handling in `handlers.ts`).

## 步骤

1. **Define the value and its default in `packages/protocol/src/`.** Add/reuse a zod enum or
   schema in `settings.ts` or the owning domain module; infer the type. Defaults must preserve
   existing installs when the row/key is absent or corrupt. If the value crosses IPC, extend
   `appSettingsSchema` (then `appSettingsPatchSchema` follows as the writable omitted subset)
   or add a dedicated domain channel. Write-only secrets/passwords never belong in this DTO.
2. **Persist in main — the single owner.**
   - `ui.db` key/value: add get/set wrappers in `main/store/prefs.ts` using
     `uiDb.getSetting(key)` / `uiDb.setSetting(key, value)`; parse stored strings through the
     zod schema and fall back to the default on invalid data (see `getMessageTextSize`,
     `getCacheLimit`). Keys are constants; no SQL escapes to callers, no second cache. If the
     value is structured, add the table/migration to `main/store/ui-db.ts` and route writes
     through `UiDatabase.write` (DELETE journaling is intentional).
   - `settings.json`: only the pre-window cases; add to `main/store/settings.ts` and seal any
     secret with `safeStorage` via `security/secrets.ts`.
3. **Wire the channel — `apps/desktop/src/main/ipc/handlers.ts`.**
   - For `settings:get`/`settings:set`: return the new field in `settings:get`, persist each
     patched field in `settings:set`, then publish the existing `evt:settings` /
     `evt:theme` (or a focused event) if open windows need to react without restarting. Be
     careful to keep writes atomic from the renderer's point of view when a patch touches
     multiple fields.
   - For a dedicated domain (`downloads:*`, `shortcuts:*`, `network:*`, `lock:*`…): add the
     channel to that protocol table and the handler in `handlers.ts`; read on demand.
   - TDLib-owned values: call `adapter.*` in the handler, update real/mock adapters and tests;
     optimistic UI must revert on a rejected write (see notification settings).
   - Register any side effect with existing wiring in `main/index.ts` (e.g. theme repaint,
     `onSettingsChange`, cache-limit application) rather than creating a second cache.
4. **Render it in the settings window — `apps/desktop/src/renderer/src/`.**
   - Add the control to the owning panel under `components/settings/` (`GeneralPanel`,
     `NotificationPanel`, `StoragePanel`, `DownloadSettings`, `ShortcutsPanel`, `PrivacyPanel`,
     or the domain window if it is not a settings panel). Reuse `SettingsRow`, `SettingsGroup`,
     `SettingsSelect`, `Switch`, etc.; preserve the two-column/focus behavior and the measured
     styles in `styles/settings.css`.
   - The standalone `SettingsWindow.tsx` fetches `settings:get` and sends patches; it owns no
     shell state. Subscribe to the relevant `evt:*` when another window can change the value.
     Shell consumers read on demand or listen to `evt:settings`.
5. **Tests and docs.** Pure schema/default/reducer tests belong with the owner
   (`apps/desktop/src/main/store` tests where present, `ui-db.test.ts` for SQL, protocol/
   renderer pure tests); check invalid/absent stored values and round-trip. Update the settings
   card's change points; run `pnpm map:build` if declarations/imports changed.

## 验证

```powershell
pnpm typecheck
pnpm vitest run <owner-test>       # e.g. apps/desktop/src/main/store/ui-db.test.ts
pnpm verify
```

For persisted state, manually change the value, restart the mock Electron app
(`launch-detached.ps1 -Mock`) and confirm it survives; test corrupt/absent storage in a pure
test. TDLib-owned settings need the relevant `tdlib:test-dc*` run on a test-DC session. Never
write to the real session in `spikes/tdlib/data`.

## 相关

- [Add an IPC command](add-ipc-command.md)
- [Settings feature card](../features/settings.md)
