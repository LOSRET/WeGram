---
title: Add a send type (新增一种发送方式)
aliases: 新发送类型, 发送消息, send type, 新增消息类型, sendMedia, sendSticker, sendText, 发送贴纸, 发送媒体, message content, 新内容类型
---

# Add a send type

## 何时用

Use when adding a new message content/send kind (the pattern behind `sendText`,
`sendMedia`, `sendSticker`, `sendVoiceNote`, album sends), or changing the end-to-end path of
an existing one. Follow the closest existing method rather than inventing a parallel path.
`docs/HANDOFF.md` §7.3 has the longer measured version for private-chat gap work.

## 步骤

1. **Protocol contract — `packages/protocol/src/`.**
   - If the content is a new kind, extend the message content/op schemas in `dto.ts` (and the
     matching mapping/update schemas). Add the request/response to the right channel table
     (`channels.ts` or a domain module spread into it); `messages:sendSticker` is a compact
     reference: `{ chatId, topicId?, fileId, replyTo? } → { localId, message }`.
   - Decide whether the send returns an optimistic message, uses media/album shapes, or needs
     a new event. Keep channel names literal and validate every field (ids, file paths,
     captions, reply/topic ids).
2. **Seam — `packages/adapter-contract/src/adapter.ts`.** Add the method to
   `TelegramAdapter` (or extend an existing media/send input if that is the established
   shape). Both adapters must implement it in the same change. Return protocol DTOs only.
3. **Real adapter — `apps/desktop/src/main/telegram/tdlib/`.**
   - Add the TDLib request function in `actions/send.ts` (or the owning `actions/*.ts`) using
     `ActionDeps` and `actions/message-input.ts`'s single send envelope where applicable.
   - Bind it in `send-api.ts` (or the relevant API object) and expose/assign it in
     `tdlib/index.ts` like `readonly sendSticker = this.sendApi.sendSticker`.
   - Map the new content in `map/content.ts` / `map/message.ts` and any button/media/rich
     helpers it needs. Update `tdlib/updates.ts` only if TDLib sends a distinct update shape;
     otherwise message ops already carry it. Raw TDLib objects stop at the mapper.
4. **Main IPC — `apps/desktop/src/main/ipc/handlers.ts`.** Map the channel to
   `adapter.<method>(payload)`. If the payload carries a renderer-generated file/voice buffer
   rather than a path, materialise it in a main module and clean up only on failure or by the
   existing pruner — never hand a raw path to the renderer (see media/voice rules in the layer
   notes). Handler-specific validation/errors belong here as `AppError`.
5. **Mock adapter — `packages/mock-adapter/src/`.** Implement the method in
   `sends.ts` (or the appropriate mock module) and expose it on the mock class in `index.ts`.
   Mirror main's storage/edit/send behaviour through `packages/mock-session` pure rules where
   they exist; add fixtures under `packages/mock-fixtures` so the browser preview/Electron
   mock shows the content. Do not make the mock import app code.
6. **Renderer trigger and merge — `apps/desktop/src/renderer/src/`.** The send button/menu
   entry lives in `components/Composer.tsx`, `components/composer/`, `PlusMenu` or the message
   menu depending on the kind. Call `invoke('<channel>', …)`, merge the returned message via
   the store's `applyMessageOps`/send helpers, clear reply/draft state on success, and show
   failures through the store's error/toast path. New pure formatting/eligibility rules go to
   `lib/*.ts` with a test; rendering goes through existing `MessageRow`/content components.
7. **Tests and fixtures.** Add real-map tests (`tdlib/map/*.test.ts`), action/send tests
   (`tdlib/actions*.test.ts` or the relevant test), mock tests (`packages/mock-adapter/src/*.test.ts`),
   and renderer pure tests where behaviour is pure. Update the feature card(s) for bots,
   media, composer or transcripts if the vertical slice changed; run `pnpm map:build` if
   declarations/imports changed.

## 验证

```powershell
pnpm typecheck
pnpm vitest run <new-or-changed-pure-tests>
pnpm verify
```

For real Telegram behaviour, run the relevant test-DC script (`pnpm tdlib:test-dc` for basic
sends; `:media`, `:topics`, `:bot` for those fixtures). A mock send proves UI plumbing only.
Manual UI check: `-Mock` detached Electron or `pnpm web` (see the relevant feature card).

## 相关

- [Add an IPC command](add-ipc-command.md)
- [Add or change a protocol field](add-protocol-field.md)
