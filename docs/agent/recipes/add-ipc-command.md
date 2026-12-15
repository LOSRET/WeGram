---
title: Add or change an IPC command (新增 / 修改 IPC 命令)
aliases: 新增 IPC, 新通道, add ipc, ipc command, invoke channel, event channel, 新事件, evt, preload, handler, 协议通道
---

# Add or change an IPC command

## 何时用

Use for a new renderer → main request (`invoke`) or a new main → renderer notification
(`evt:*`). If only the shape of an existing message/field changes, use
[add-protocol-field](add-protocol-field.md). If the request is a new way to send a message, also
read [add-send-type](add-send-type.md).

## 步骤

1. **Declare the contract first — `packages/protocol/src/`.**
   - For an invoke command, choose the existing domain table (`chats.ts`, `send.ts`,
     `bot.ts`, `settings.ts`, …) when one fits; otherwise add the channel and its request/
     response schemas to `channels.ts` (or a new domain module re-exported by `index.ts`, then
     spread into `invokeChannels`/`invokeSchemas`). `messages:sendSticker` in `channels.ts` is
     a compact example: request fields + `{ localId, message }` response.
   - Add DTOs to `dto.ts` or the domain module; infer types with `z.infer`, do not hand-write
     a parallel interface. Request/response schemas are required; `invokeSchemas` has a
     `satisfies Record<InvokeChannel, ChannelSchema>` gate.
   - For an event, add the literal channel in `events.ts` (with the right envelope), its
     schema in `eventSchemas`, and account-scope membership if it belongs to one account.
     Events are sequenced; do not bypass the envelope. Raw TDLib payloads must not cross IPC.
   - Never build channel names by string concatenation. Preload whitelists literal channels.
2. **Widen the adapter seam — `packages/adapter-contract/src/adapter.ts`.** Add the method or
   `AdapterEvent` variant in protocol vocabulary. Both implementations must satisfy it.
3. **Implement the real side — `apps/desktop/src/main/telegram/tdlib/`.**
   - Put the TDLib request in the owning `actions/*.ts` function over `ActionDeps`.
   - Bind it through the matching API object (`send-api.ts`, `chat-api.ts`, `bot-api.ts`,
     `user-api.ts`, …), which `tdlib/index.ts` assigns to the `TdlibAdapter` instance
     (`readonly sendText = this.sendApi.sendText` style). If it changes adapter state,
     updates/mapping may also belong in `tdlib/updates.ts` or `tdlib/map/*`.
   - Map TDLib results to the protocol DTO in `tdlib/map/*`; never pass raw JSON through.
4. **Implement the fake side — `packages/mock-adapter/src/`.** Add the same method to the
   relevant module (`sends.ts`, `chats.ts`, `users.ts`, …) and expose it on the mock class in
   `index.ts`; update `packages/mock-session` pure rules and `packages/mock-fixtures` if the
   preview needs sample data. Mock behaviour should exercise the same contract without
   talking to Telegram.
5. **Wire main IPC — `apps/desktop/src/main/ipc/handlers.ts`.** Add the handler keyed by the
   channel (the `IpcHandlerMap` mapped type makes every channel required). Usually it is a
   thin call into the active `adapter.<method>(payload)`. Put main-only side effects here or
   in a focused main module (e.g. window open/close, dialog, store); convert validation
   failures to `AppError`. For events, publish through the existing adapter-event/event-bus
   path (`main/telegram/events.ts`, `updates.ts`, `main/index.ts` account fan-out) — do not
   send IPC directly from the adapter.
6. **Preload usually needs no edit.** `apps/desktop/src/preload/index.ts` derives its
   whitelist from the protocol tables. Touch it only if the capability is a new kind of
   bridge (the Mini App guest preload is separate: `preload/miniapp.ts`).
7. **Use it from the renderer.** Call `invoke('<channel>', payload)` from the owning
   component/hook; put ordering/timing/formatting rules in a pure module under
   `renderer/src/lib/` with a test. Merge returned messages through the store path
   (`applyMessageOps`, slices/reducers), and subscribe to events in the single place that
   owns `evt:*` handling (`App.tsx` for shell-wide events; window-specific pages only for
   their own state).
8. **Tests and docs.** Update `tdlib/actions/*.test.ts` or `tdlib/map/*.test.ts`,
   `mock-adapter` tests, renderer pure tests and fixtures alongside. Add/adjust the feature
   card's `## 改动落点` if entry points changed. If declarations/imports changed, run
   `pnpm map:build`.

## 验证

```powershell
pnpm typecheck          # protocol, adapter implementations and IpcHandlerMap coverage
pnpm vitest run <file>  # narrow pure test you added/changed
pnpm verify             # final gate: map:check → lint → typecheck → test → build
```

For real TDLib writes, also run the relevant `pnpm tdlib:test-dc*` flow (separate test-DC
session); mock/preview checks do not prove server behaviour. For UI calls, verify through the
matching feature card's mock/Electron check.

## 相关

- [Add or change a protocol field](add-protocol-field.md)
- [Add a send type](add-send-type.md)
- [Add a persisted setting](add-persisted-setting.md)
