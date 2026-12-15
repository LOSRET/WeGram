---
title: Search (搜索 查找聊天内容 聊天文件)
aliases: 搜索, 全局搜索, 会话搜索, 消息搜索, 聊天搜索, 频道搜索, 跨会话消息搜索, 查找聊天内容, 搜索聊天记录, 搜索话题内消息, 聊天文件, 搜索框, find messages, message search, global search, in-chat search, search panel, SearchTabs, SearchHitRow, SearchField, ChatInfoSearch, useGlobalSearch, useMessageSearch, messageSearch, inChatSearch, search:global, search:inChat, search:messages, searchChats, searchMessages, searchChatMessages
recipes: add-protocol-field, add-ipc-command, add-ui-feature
---

# Search and finding messages

## 先看哪里
- Global state/entry: `apps/desktop/src/renderer/src/components/MainShell.tsx` owns `query` and the hit handlers (`openSearchHit`, `openMessageHit`); `apps/desktop/src/renderer/src/components/ChatList.tsx` takes `query`, computes `normalizeQuery(query)`, swaps the conversation column to `.wx-search-panel` when non-empty, and restores it on Esc/×.
  `apps/desktop/src/renderer/src/components/SearchField.tsx` is the shared pill.

- Global UI/pure logic: `apps/desktop/src/renderer/src/components/chat-search/SearchTabs.tsx` (`聊天`/`频道`), `apps/desktop/src/renderer/src/components/chat-search/SearchHitRow.tsx` (one message hit), `apps/desktop/src/renderer/src/lib/useGlobalSearch.ts` (260 ms debounce, newest request wins, conversation hits limit 20), `apps/desktop/src/renderer/src/lib/useMessageSearch.ts` (both scopes fetched per query, cursor paging via `loadMore`), `apps/desktop/src/renderer/src/lib/messageSearch.ts` (`pageHits`, `mergeHits`, `cursorHasMore`), `apps/desktop/src/renderer/src/lib/search.ts` (`normalizeQuery`, `containsText`, `matchSegments`).

- Protocol/IPC: `packages/protocol/src/channels.ts` (around lines 430–459) declares `search:global` `{q,limit}` → `ChatSummary[]`, `search:inChat` → `Message[]`, `search:messages`; `packages/protocol/src/search.ts` owns `searchMessagesRequestSchema`, `searchMessagesResponseSchema`, `searchMessagesCursorSchema` (`private`/`group`/`channel`). `apps/desktop/src/main/ipc/handlers.ts` (around lines 488–490) calls the active adapter; `apps/desktop/src/preload/index.ts` needs no edit.

- Real adapter: `packages/adapter-contract/src/adapter.ts` `searchGlobal`, `searchInChat`, `searchMessages`; `apps/desktop/src/main/telegram/tdlib/actions/search.ts` uses `searchChats`, `searchChatMessages` (+ `IN_CHAT_FILTERS` for photo/video/file/url, topic/fromMessageId mapping), and `searchMessages` for `chatListMain` with `searchMessagesFilterEmpty` and chat-type filters (`CHAT_STREAMS`: private+group; `CHANNEL_STREAMS`: channel).
  `apps/desktop/src/main/telegram/tdlib/index.ts` forwards the three methods.

- Fakes/preview: `packages/mock-adapter/src/search.ts` adapts fixture rows to shared `@wegram/mock-session` rules in `packages/mock-session/src/search.ts` (`searchChatRows`, `searchMessageRows`, `searchMessagesInScope`); browser preview routes in `apps/desktop/src/renderer/src/lib/preview/index.ts` via `apps/desktop/src/renderer/src/lib/preview/chats.ts` (`searchPreviewChats`, `searchPreviewMessages`, `searchPreviewAllMessages`).

- In-chat search: `apps/desktop/src/renderer/src/components/chat-pane/ChatInfoPanel.tsx` row `查找聊天内容` sets local `searching`; `apps/desktop/src/renderer/src/components/chat-pane/ChatInfoSearch.tsx` renders tabs and calls `search:inChat` (260 ms debounce, newest request wins, sorts newest first); `apps/desktop/src/renderer/src/lib/inChatSearch.ts` owns `IN_CHAT_TABS` (`全部`/`图片`/`视频`/`文件`/`链接`) and `shouldSearchInChat`.
  Picking a hit calls `onLocate` → `ChatPane` closes the info panel and `store.requestLocate`; `apps/desktop/src/renderer/src/components/chat-pane/history/useLocateRequest.ts` loads `messages:around` when the row is not loaded.

## 改动落点
- Protocol/schema: cross-chat request/response/cursor/filters live in `packages/protocol/src/search.ts`; `search:inChat` request fields (`q`, `filter`, `topicId`, `fromMessageId`) and `search:global` live in `packages/protocol/src/channels.ts`. Add any new field/filter/scope here first; types come from `z.infer`. There is no search persistence table.

- Seam: add/adjust the method signature in `packages/adapter-contract/src/adapter.ts`; both implementations must match.

- TDLib action: `apps/desktop/src/main/telegram/tdlib/actions/search.ts` — `searchGlobal` (`searchChats` + `fetchChatSummary`), `searchInChat` (`searchChatMessages`, `IN_CHAT_FILTERS`, `topicRef(topicId)`, `limit: 50`), `searchMessages` (`SearchStream`/`CHAT_STREAMS`/`CHANNEL_STREAMS`, per-stream `next_offset`, `total_count > 0` clamp, `mapMessage`, deduped `fetchChatSummary`, `prefetchChatAvatars`, date/id sort). Bind in `apps/desktop/src/main/telegram/tdlib/index.ts` if a signature changes.

- Fakes shared rules: change matching/tab/cursor semantics once in `packages/mock-session/src/search.ts` and consume it in `packages/mock-adapter/src/search.ts` + `apps/desktop/src/renderer/src/lib/preview/chats.ts`; wire `apps/desktop/src/renderer/src/lib/preview/index.ts` if a channel payload changes. `packages/mock-fixtures` supplies demo rows for manual checks.

- Main IPC: `apps/desktop/src/main/ipc/handlers.ts` keeps thin adapter calls. Search uses the active account's adapter; account switching remounts shell UI so in-memory queries clear. No `ui.db` state or new event is needed unless a new channel shape requires `add-ipc-command`.

- Renderer: global `apps/desktop/src/renderer/src/components/MainShell.tsx` (query + open/locate), `apps/desktop/src/renderer/src/components/ChatList.tsx` (search face, tabs, panel, scroll-triggered `loadMore`, reset-to-top on query/tab), `apps/desktop/src/renderer/src/lib/useGlobalSearch.ts`, `apps/desktop/src/renderer/src/lib/useMessageSearch.ts`, `apps/desktop/src/renderer/src/lib/messageSearch.ts`, `apps/desktop/src/renderer/src/components/SearchField.tsx`, `apps/desktop/src/renderer/src/components/chat-search/SearchTabs.tsx`, `apps/desktop/src/renderer/src/components/chat-search/SearchHitRow.tsx`; in-chat `apps/desktop/src/renderer/src/components/chat-pane/ChatInfoPanel.tsx`, `apps/desktop/src/renderer/src/components/chat-pane/ChatInfoSearch.tsx`, `apps/desktop/src/renderer/src/lib/inChatSearch.ts`; locate `apps/desktop/src/renderer/src/store/slices/messages.ts` (`requestLocate`), `apps/desktop/src/renderer/src/components/chat-pane/history/useLocateRequest.ts`, `apps/desktop/src/renderer/src/components/message-list/useLocateScroll.ts`.

- Tests/fixtures: `apps/desktop/src/main/telegram/tdlib/actions-search.test.ts` (stream merge/cursors/scope); `packages/mock-session/src/search.test.ts` (shared title/in-chat/scope + filters); `apps/desktop/src/renderer/src/lib/messageSearch.test.ts`, `apps/desktop/src/renderer/src/lib/search.test.ts`, `apps/desktop/src/renderer/src/lib/inChatSearch.test.ts`; update demo rows in `packages/mock-fixtures` when UI needs a visible hit.

## 约束与坑
- **Empty query is not "all messages".** `search:global`/`search:messages` require non-empty `q`; `search:inChat` may have empty `q` only with `filter` (media tabs = everything of that kind). Empty `q` without filter returns `[]` in `apps/desktop/src/main/telegram/tdlib/actions/search.ts`; `shouldSearchInChat` prevents the UI request for `全部`; shared fake rules match this. `q` on `search:inChat` is capped at 512, and cross-chat `limit` at 50.

- **Tabs are scopes, not client-side filters.** `聊天` merges TDLib `private` + `group` streams and `频道` asks only channels; both are fetched for one query and `apps/desktop/src/renderer/src/components/ChatList.tsx` filters `conversationHits` by `chat.kind`. Cross-chat search is `chatListMain` only (archived chats excluded) with `searchMessagesFilterEmpty` (text-only); global chat hits match conversation titles/usernames. Adding archive/media/date support touches protocol, `apps/desktop/src/main/telegram/tdlib/actions/search.ts`, both fakes and UI.

- **Cursors are per stream.** Empty string means that stream is exhausted; `apps/desktop/src/main/telegram/tdlib/actions/search.ts` skips an exhausted stream when a cursor is supplied (calling again would restart at newest), `apps/desktop/src/renderer/src/lib/useMessageSearch.ts` asks `loadMore` only for the active tab, and `cursorHasMore` checks any non-empty offset. `total` is approximate per scope; TDLib `-1` is clamped to 0 and the UI prints `找到 N 条消息`. `mergeHits` dedupes `chat.id:message.id`; `pageHits` drops hits without a chat summary.

- **Debounce/stale-answer races are real.** Both hooks debounce 260 ms, bump `requestRef`, and drop responses that are not the newest. A new query clears old hits before loading, and `apps/desktop/src/renderer/src/components/ChatList.tsx` resets results scroll to top through `scrollTo` (which dispatches a real `scroll` event for the virtualiser). The search face disables chat paging/avatar prefetch (`searching`); results are plain rows and load the next page within 160 px of the scroller end. Don't drop the request-id guard or reuse old rows under a new query.

- **Opening a hit is more than selecting a chat.** Global chat hits may not be in the loaded `chats` page: `openSearchHit` upserts the `ChatSummary`, clears the query, then activates. A message hit additionally stores `requestLocate(chat.id, message.id)`; `apps/desktop/src/renderer/src/components/chat-pane/history/useLocateRequest.ts` and `locateLanding` must fetch `messages:around` when the row is outside the loaded window, then `apps/desktop/src/renderer/src/components/message-list/useLocateScroll.ts` scrolls/flashes it. Do not implement message-hit clicks as "activate chat only".

- **In-chat search is single-page and panel-local.** `apps/desktop/src/renderer/src/components/chat-pane/ChatInfoSearch.tsx` keeps `query`/`tab`/`results`; switching tabs clears stale results immediately, and results arrive newest first. Protocol/actions accept `fromMessageId` and `topicId`, but current `ChatInfoSearch` sends only `chatId`, `q` and optional `filter` (no load-more, no topic scope) — wire both if extending. Picking a hit closes the info panel through `ChatPane`'s `onLocate`; Esc unwinds the search view before the panel (`useEscapeKey`).

## 验证
- Pure/main tests: `pnpm vitest run apps/desktop/src/main/telegram/tdlib/actions-search.test.ts packages/mock-session/src/search.test.ts apps/desktop/src/renderer/src/lib/messageSearch.test.ts apps/desktop/src/renderer/src/lib/search.test.ts apps/desktop/src/renderer/src/lib/inChatSearch.test.ts`.

- Contract: `pnpm typecheck`.

- Mock/manual: `pwsh apps/desktop/scripts/launch-detached.ps1 -Mock` or browser preview `cd apps/desktop; pnpm web`. Type in the chat-list pill: confirm `聊天`/`频道` each show matching `会话` then message hits; scroll results to append a page; Esc/× restores conversations; pick a conversation hit not yet paged and a message hit outside the loaded transcript (opens chat and locates it). In `聊天信息 → 查找聊天内容`, check `全部` needs words while `图片`/`视频`/`文件`/`链接` list with an empty box, tab switch clears stale rows, and picking a hit closes the panel + locates. Account switch clears the query.

- Real-TDLib search behavior (server media filters, large result cursors) is not proven by these pure tests; verify mapping changes against a test-DC/read-only session. `pnpm verify` is the final gate.
