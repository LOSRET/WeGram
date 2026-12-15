---
title: Bots and inline bots (机器人 / 命令 / 回调 / 回复键盘 / 内联查询)
aliases: 机器人, bot, bots, 命令, 回调, 机器人命令, 命令列表, bot commands, callbacks, 回调按钮, callback query, 机器人弹窗, 弹窗提醒, AlertDialog, 回复键盘, 自定义回复键盘, reply keyboard, one_time, replyKeyboard, 强制回复, force reply, forceReply, 内联机器人, 内联查询, inline bot, inline query, 内联结果, 开始按钮, 开始占位, BotStartPlaceholder, 机器人资料卡, BotProfile, bots:commands, bots:callback, bots:inlineQuery, bots:inlineSend, replyKeyboardHidden
recipes: add-ipc-command, add-protocol-field, add-ui-feature
---

# Bots and inline bots

## 先看哪里
- `packages/protocol/src/bot.ts` owns `botInvokeChannels` / `botInvokeSchemas` (`bots:commands`, `bots:callback`, `bots:inlineQuery`, `bots:inlineSend`) and the command, callback and inline-result DTOs.
  `packages/protocol/src/dto.ts` owns inline buttons, custom reply keyboards and `Message.forceReply`; `packages/protocol/src/user.ts` owns `BotProfile`.
- `packages/adapter-contract/src/adapter.ts` declares `botCommands`, `pressCallback`, `inlineQuery` and `sendInlineResult`.
  `apps/desktop/src/main/ipc/handlers.ts` forwards those four channels to the active adapter.
- Real path: `apps/desktop/src/main/telegram/tdlib/bot-api.ts` binds `createBotApi` to `apps/desktop/src/main/telegram/tdlib/actions/bots.ts`.
  Reply markup is mapped in `apps/desktop/src/main/telegram/tdlib/map/buttons.ts` and `apps/desktop/src/main/telegram/tdlib/map/message.ts`; inline results in `apps/desktop/src/main/telegram/tdlib/map/inline.ts`; the bot profile in `apps/desktop/src/main/telegram/tdlib/map/user.ts`.
- Renderer entry points: `apps/desktop/src/renderer/src/components/Composer.tsx` (`/` commands, `@bot ` queries, keyboard press, placeholder), `apps/desktop/src/renderer/src/components/message-list/InlineButtons.tsx` (callbacks and Web App keys), `apps/desktop/src/renderer/src/components/chat-pane/index.tsx` with `apps/desktop/src/renderer/src/components/chat-pane/BotStartPlaceholder.tsx` (first-open screen).
  Bot profile UI is in `apps/desktop/src/renderer/src/components/ProfileCard.tsx` and `apps/desktop/src/renderer/src/components/profile/ProfileDetails.tsx`.
- Fixtures: chat 13 `WeGram 助手` lives in `packages/mock-fixtures/src/data.ts`; `packages/mock-fixtures/src/lookup.ts` builds `BotCommandsAnswer`.
  `packages/mock-adapter/src/bots.ts` supplies canned commands, callbacks and query results; the browser preview handles `@bot` in `apps/desktop/src/renderer/src/lib/preview/inline.ts`.

## 改动落点
- **Protocol:** add new bot fields or channels first in `packages/protocol/src/bot.ts`, or markup/button schemas in `packages/protocol/src/dto.ts`.
  Keep optionality (`offset`, callback answer `text`, `showAlert`, `url`, thumbnails) faithful to the wire. Profile additions go through `packages/protocol/src/user.ts`.
- **Adapter / TDLib:** widen `packages/adapter-contract/src/adapter.ts`; bind calls in `apps/desktop/src/main/telegram/tdlib/bot-api.ts` and put TDLib requests in `apps/desktop/src/main/telegram/tdlib/actions/bots.ts`.
  `apps/desktop/src/main/telegram/tdlib/map/buttons.ts` is the single reply-markup mapping (`buttons`, `replyKeyboard`, `replyKeyboardHidden`, `forceReply`); `apps/desktop/src/main/telegram/tdlib/map/inline.ts` owns the twelve-type fold. Do not read TDLib JSON in renderer code.
- **Mock / fixtures / preview:** mirror the method in `packages/mock-adapter/src/bots.ts` (`createMockBots`) and expose it in `packages/mock-adapter/src/index.ts`; seed-data changes belong in `packages/mock-fixtures/src/data.ts` and `packages/mock-fixtures/src/lookup.ts`.
  Preview-only handlers stay in `apps/desktop/src/renderer/src/lib/preview/inline.ts` and `apps/desktop/src/renderer/src/lib/preview/index.ts`. Bots have no `mock-session` rule module.
- **Main IPC / preload:** add a handler in `apps/desktop/src/main/ipc/handlers.ts`. There is no bot window.
  Ordinary bot channels need no bespoke preload edit: `apps/desktop/src/preload/index.ts` allowlists protocol `invokeChannels` / `eventChannels` automatically, and the IPC router validates from the same tables.
- **Renderer pure rules:** keep `apps/desktop/src/renderer/src/lib/botCommands.ts` (trigger/filter), `apps/desktop/src/renderer/src/lib/replyKeyboard.ts` (keyboard owner), `apps/desktop/src/renderer/src/lib/forceReply.ts` (owed answer), `apps/desktop/src/renderer/src/lib/inlineQuery.ts` (`@bot ` parsing) and `apps/desktop/src/renderer/src/lib/botStart.ts` (`/start` text) React-free.
  `apps/desktop/src/renderer/src/lib/telegramLink.ts` parses `start` and `t.me/<bot>/<app>` links; `apps/desktop/src/renderer/src/lib/openTelegramLink.ts` applies them. Start payloads live per chat in memory in `apps/desktop/src/renderer/src/store/slices/chats.ts` (`botStartParametersByChat`).
- **Renderer UI / hooks:** `apps/desktop/src/renderer/src/components/Composer.tsx` owns the one keyboard interceptor (`commandKeys || inlineKeys`), command list, `InlineResults`, `ReplyKeyboard` and placeholder precedence.
  `apps/desktop/src/renderer/src/lib/useBotCommands.ts` caches per-chat answers; `apps/desktop/src/renderer/src/lib/useBotStartInfo.ts` feeds `BotStartPlaceholder`; `apps/desktop/src/renderer/src/lib/useInlineQuery.ts` owns debounce, cursor paging and request tickets. `InlineButtons` renders callback answers as a toast, `apps/desktop/src/renderer/src/components/AlertDialog.tsx` (`showAlert`), or an opened URL. `ProfileDetails` renders bot sections; `ProfileCard` opens `source: 'menu'` Mini Apps.
- **Tests / fixtures:** extend the pure-lib tests beside these modules, `apps/desktop/src/main/telegram/tdlib/actions/bots.test.ts`, `apps/desktop/src/main/telegram/tdlib/map/inline.test.ts`, `apps/desktop/src/main/telegram/tdlib/map/buttons.test.ts`, `apps/desktop/src/main/telegram/tdlib/map/message.test.ts`, and `packages/mock-fixtures/src/data.test.ts` when chat 13 changes.

## 约束与坑
- **The keyboard belongs to a message, not the chat.** `activeReplyKeyboard` in `apps/desktop/src/renderer/src/lib/replyKeyboard.ts` walks backwards and the newest carrier wins; an ordinary reply does not clear it. A removal row carries no keyboard, so `Message.replyKeyboardHidden` must stop the scan or an older grid stays forever.
  `one_time` hiding is keyed by chat + carrying message id in `apps/desktop/src/renderer/src/components/chat-pane/index.tsx` (`usedKeyboard`), not a per-chat boolean; a newer keyboard must show again.
- **Only text keys send text.** In `ReplyKeyboard` / `Composer`, `sendsText: false` is drawn dim and refuses with `这类按钮暂未支持` instead of posting its label. A Web App key (`webAppUrl`) is undimmed and calls `miniapp:open` with the carrying keyboard's `senderId`, because a bot keyboard can appear in a group.
  Commands and transcript `botCommand` entities use the ordinary send path (no second `messages:send` call site); inline picks go through `bots:inlineSend`.
- **Force reply reuses the ordinary reply target.** `activeForceReply` in `apps/desktop/src/renderer/src/lib/forceReply.ts` walks newest-first: a marker means an answer is owed, any newer outgoing row ends it.
  `apps/desktop/src/renderer/src/components/chat-pane/index.tsx` selects that row as reply target once and remembers an explicit cancel by chat + message id. Placeholder precedence is `forceReply.placeholder` → keyboard `placeholder` → `输入消息`.
- **Callback answers are independent fields.** `bots:callback` sends the button payload to `getCallbackQueryAnswer`; the answer may carry a URL, text and `showAlert` together. Text with `showAlert` becomes `AlertDialog`, otherwise a toast.
  A `password` callback is refused before IPC because there is no 2FA prompt; a bot message edit arrives later as an ordinary content update, not in the answer.
- **Commands are a one-to-one bot feature.** `apps/desktop/src/main/telegram/tdlib/actions/bots.ts` returns the list only for a private chat with `userTypeBot`; a group gets `{ isBot: false, commands: [] }` because `/cmd@bot` disambiguation is absent.
  The `开始` screen shows only after a private chat's first page is empty and `lastMessageAt` is absent, so a cold cache never offers it. `start` payloads are validated base64url (1–64 chars), held in memory per chat and cleared by the first successful send.
- **Inline mode is positional and stale-safe.** `parseInlineQuery` requires the box to start with `@handle` plus a separator; a bare handle is not a query. `useInlineQuery` debounces 250 ms, appends `next_offset` pages through one `queryId`, and drops old answers with a sequence ticket.
  `bots:inlineSend` lets the bot build the message (renderer appends the returned row and the update re-keys it), then clears the box only on success. Unknown TDLib result kinds are dropped in `apps/desktop/src/main/telegram/tdlib/map/inline.ts`.
- **Bot profile is the same `users:profile` answer.** `UserProfile.bot` comes from `userFullInfo.bot_info`; the card draws `简介 / 命令 / 菜单` and hides `备注` and `添加为联系人`.
  Its `菜单` and the composer's `小程序` button both open `miniapp:open` with `source: 'menu'`; a menu URL that is a `t.me` app link is resolved by TDLib, not opened as a website.

## 验证
```powershell
pnpm vitest run apps/desktop/src/renderer/src/lib/botCommands.test.ts apps/desktop/src/renderer/src/lib/botStart.test.ts apps/desktop/src/renderer/src/lib/replyKeyboard.test.ts apps/desktop/src/renderer/src/lib/forceReply.test.ts apps/desktop/src/renderer/src/lib/inlineQuery.test.ts
pnpm vitest run apps/desktop/src/main/telegram/tdlib/actions/bots.test.ts apps/desktop/src/main/telegram/tdlib/map/inline.test.ts apps/desktop/src/main/telegram/tdlib/map/buttons.test.ts apps/desktop/src/main/telegram/tdlib/map/message.test.ts
```
- Mock Electron: `pwsh apps/desktop/scripts/launch-detached.ps1 -NoSandbox -Mock`, open `WeGram 助手` (chat 13), check `/` list, `弹窗提醒` alert, a text reply key, refusal of `分享手机号`, and `@wegram_helper 猫`.
  Browser preview (`cd apps/desktop; pnpm web`) covers commands, callbacks and inline rows, but not the Mini App window.
- Real-bot transport check on a test DC: `cd apps/desktop; pnpm tdlib:test-dc:bot`. `pnpm verify` is the final gate.
