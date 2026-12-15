---
title: Chat list, side rail and archive (会话列表与侧栏)
aliases: 聊天列表, 会话列表, 侧边栏, 主导航, 搜索会话, 已归档会话, 归档, 归档聊天, 取消归档, 置顶聊天, 消息免打扰, 标为未读, 未读, 删除聊天, 文件夹, chat list, side rail, archive chats, ChatList, ChatRow, SideRail, ArchiveEntry, ArchivePage, chats:list, chats:setArchived, evt:chats
recipes: add-ui-feature, add-protocol-field, add-ipc-command
---

# Chat list, side rail and archive

The middle column renders TDLib's two server chat lists: `chatListMain` and `已归档会话`
(`chatListArchive`). The archive is a second list and an overlay page, not a row filter, and this tree has no user-defined folders.

## 先看哪里

- Start at `apps/desktop/src/renderer/src/components/ChatList.tsx`: the search pill swaps the column between conversations and the `聊天` / `频道` search face;
  the virtualised list owns paging, avatar prefetch, the scrolling `已归档会话` entry and the row menu.
  `apps/desktop/src/renderer/src/components/chat-list/ArchiveEntry.tsx` opens `apps/desktop/src/renderer/src/components/chat-list/ArchivePage.tsx`, an overlay in the same column with its own virtualiser and `ArchiveBar`.
- Read shell wiring in `apps/desktop/src/renderer/src/components/MainShell.tsx` and `apps/desktop/src/renderer/src/components/SideRail.tsx`: the rail switches `聊天` / `通讯录` / `收藏` / `朋友圈` (only the first two have real panes);
  `openChat`, `openSearchHit`, `openMessageHit` and `openContactChat` choose and activate a chat. `apps/desktop/src/renderer/src/lib/openChat.ts` takes the unread snapshot and calls `chats:open`.
- Read the contract in `packages/protocol/src/chat.ts` (`chatSummarySchema`: `archived`, `listed`, `markedUnread`, `unread`, `pinned`, `muted`, `lastRead*`), `packages/protocol/src/chats.ts` (`chats:list`, `chats:open`, `chats:setPinned`, `chats:setMuted`, `chats:setArchived`, `chats:setUnread`, `chats:delete`, `chats:prefetchAvatars`) and `packages/protocol/src/events.ts` (`evt:chats` with `upsert` / `remove` ops).
- Follow the adapter and store path: `packages/adapter-contract/src/adapter.ts` -> TDLib `apps/desktop/src/main/telegram/tdlib/actions/chats.ts`, `apps/desktop/src/main/telegram/tdlib/chat-api.ts`, `apps/desktop/src/main/telegram/tdlib/map/chat.ts` and `apps/desktop/src/main/telegram/tdlib/map/placement.ts`; mock in `packages/mock-adapter/src/chats.ts`.
  Then read `apps/desktop/src/renderer/src/App.tsx` (both first pages, `evt:chats`, gap resync), `apps/desktop/src/renderer/src/store/reducers.ts`, `apps/desktop/src/renderer/src/store/slices/chats.ts`, `apps/desktop/src/renderer/src/lib/useChatPaging.ts` and `apps/desktop/src/renderer/src/lib/useChatAvatarPrefetch.ts`.
- Keep pure rules and tests in view: `apps/desktop/src/renderer/src/store/reducers.ts` (`sortChats`, `mergeChatList`, `routeChatOps`, `findChat`), `apps/desktop/src/renderer/src/lib/chatPaging.ts` and `apps/desktop/src/renderer/src/lib/chatAvatars.ts`;
  shared fake ordering/read rules live in `packages/mock-session/src/chatList.ts` and `packages/mock-session/src/read.ts`.

## 改动落点

- **Protocol and DTO:** add wire fields to `packages/protocol/src/chat.ts` and channels/requests to `packages/protocol/src/chats.ts` first.
  Folder support needs a new list model: there is no folder DTO/channel here, only `main` and `archive` (`chats:list.list`).
- **Adapter seam and fakes:** add the method to `packages/adapter-contract/src/adapter.ts` and implement it in both adapters. TDLib requests belong in `apps/desktop/src/main/telegram/tdlib/actions/chats.ts`, bound by `apps/desktop/src/main/telegram/tdlib/chat-api.ts`;
  JSON -> `ChatSummary` stays in `apps/desktop/src/main/telegram/tdlib/map/chat.ts`, with placement in `apps/desktop/src/main/telegram/tdlib/map/placement.ts`.
  Mirror fixtures in `packages/mock-adapter/src/chats.ts`; pure ordering/read rules stay in `packages/mock-session/src/chatList.ts` and `packages/mock-session/src/read.ts`.
- **Main IPC and window:** `apps/desktop/src/main/ipc/handlers.ts` maps `chats:*` straight to the adapter; there is no main-process chat-list store.
  Shell effects live in `apps/desktop/src/renderer/src/components/MainShell.tsx` (selection, toggling the open row, `ui:setActiveChat` for notification suppression) and `apps/desktop/src/renderer/src/App.tsx` (initial fetch, account switch, resync). `chats:open` warms TDLib's cache and clears `markedUnread`; it is not a bulk read report.
- **Renderer state and pure rules:** `apps/desktop/src/renderer/src/store/reducers.ts` owns ordering (`pinned` first, then `lastMessageAt` descending), `mergeChatList` (incoming row wins, existing pages survive), `routeChatOps` and `findChat`;
  `apps/desktop/src/renderer/src/store/slices/chats.ts` applies them and drops transcripts/paging state on `remove`.
  `apps/desktop/src/renderer/src/lib/useChatPaging.ts` only keeps loading/offset/retry refs; `apps/desktop/src/renderer/src/lib/chatPaging.ts` owns near-end; `apps/desktop/src/renderer/src/lib/chatAvatars.ts` picks visible rows lacking photos. Keep these predicates and reducers React-free.
- **Renderer components:** `apps/desktop/src/renderer/src/components/ChatList.tsx` owns the main virtualiser, search face, resting offset, keyboard handling and menu state; `apps/desktop/src/renderer/src/components/chat-list/ChatRow.tsx` is the memoised shared row, and `apps/desktop/src/renderer/src/components/chat-list/chatMenu.ts` owns menu labels/actions.
  `ArchiveEntry`, `ArchivePage` and `ArchiveBar` in that folder own the archive door/page; `apps/desktop/src/renderer/src/components/SideRail.tsx` paints session totals.
  Use `apps/desktop/src/renderer/src/lib/useSlidingPanel.ts` for the archive slide; do not duplicate its timer pair.
- **Tests and fixtures:** pure tests sit in `packages/mock-session/src` (`chatList`, `read`), `packages/mock-adapter/src/chats.test.ts`, `apps/desktop/src/renderer/src/store/reducers.test.ts`, `apps/desktop/src/renderer/src/lib/chatPaging.test.ts` and `apps/desktop/src/renderer/src/lib/chatAvatars.test.ts`.
  Extend `packages/mock-fixtures` only for a reusable account fixture, not for rules.

## 约束与坑

- **Archive is a move, not a delete.** An upsert whose `chat.archived` is true routes the row to `archivedChats`; unarchiving routes it back to `chats` without dropping the transcript.
  `remove` is different: `apps/desktop/src/renderer/src/store/slices/chats.ts` also deletes `messagesByChat`, `pendingOps`, paging flags, the buffered page, unread marker, bot start parameter and the active selection. Never implement `归档聊天` with a `remove` op.
- **`archived === false` does not mean "shown in the main list".** `routeChatOps` sends `listed === false` chats to `previewChats`;
  link / `@username` / channel-search previews and leaves have no row in either list. `ChatList`, `ChatPane` and locating must all use `findChat` so previews and archived chats still open.
- **Opening is two steps.** `activateChat` snapshots `unread` before any read report, sets `activeChatId`, then invokes `chats:open`. `openChat` in `MainShell` closes the pane when the same row is clicked again.
  `openSearchHit` / `openMessageHit` upsert the returned summary before activation; `openMessageHit` also queues `requestLocate`. Do not mark the whole chat read on click: viewport reporting lives in `apps/desktop/src/renderer/src/lib/readGate.ts` and `apps/desktop/src/renderer/src/components/chat-pane/useMarkRead.ts`.
- **The two lists have independent pagination.** `apps/desktop/src/renderer/src/App.tsx` fetches 100 rows of each on ready/account switch; `useChatPaging('main' | 'archive')` requests the next 100 within `CHAT_LOAD_AHEAD` (30) rows of the loaded end and merges by id.
  Its offset is a ref starting from the first page's size, not `chats.length`; upserts can change the client list without changing TDLib's server offset. TDLib itself fetches `offset + limit` chat ids and slices them.
- **Archive entry visibility is positional.** `ArchiveEntry` is not rendered when searching or when `archivedChats` is empty. In the main scroller it sits above the virtualiser's rows, so `scrollMargin` is `CHAT_ROW_H` when shown and virtual row offsets subtract it.
  When the list can scroll and the reader has not found it, a layout effect rests the list one row down (`scrollTop = listOffset`); a reader scroll back to the top marks it found.
  The archive page must stay a `translateX` overlay using `useSlidingPanel`; it keeps its own scroller while the main list keeps its scroll position underneath, and auto-closes when its last chat is unarchived.
- **Read markers at list level are server fields.** `unread > 0` draws the count (`99+` above 99), grey when `muted`; when `unread === 0` and `markedUnread` is true draw a bare dot, never a "0"/count badge.
  `ArchiveEntry` totals archived chats' `unread` (grey if every unread chat in it is muted); `SideRail` totals both lists. `chats:open` clears only `markedUnread`; `messages:read` moves `lastReadInboxMessageId` and returned upserts lower badges message by message.
- **Virtualisation and memo assumptions.** `ChatList` and `ArchivePage` use fixed `CHAT_ROW_H` rows and `OverlayScrollbar`; programmatic `scrollTop` writes in `ChatList` must dispatch a `scroll` event so `@tanstack/react-virtual` re-reads its offset.
  `ChatRow` is memoised, so keep `onSelect` / `onContextMenu` stable; a fresh callback per render defeats it. `ArchivePage` opens mounted-closed and flips `is-open` through `useEnterOnOpen`; a timeout fallback is required because occluded Electron throttles rAF.

## 验证

- Pure/narrow tests: `pnpm vitest run packages/mock-session/src/chatList.test.ts packages/mock-session/src/read.test.ts packages/mock-adapter/src/chats.test.ts apps/desktop/src/renderer/src/store/reducers.test.ts apps/desktop/src/renderer/src/lib/chatPaging.test.ts apps/desktop/src/renderer/src/lib/chatAvatars.test.ts`.
- UI/mock check: `cd apps/desktop; pnpm web` (or `pwsh apps/desktop/scripts/launch-detached.ps1 -Mock`). Scroll past the first page and back to the top to reveal `已归档会话`;
  exercise right-click `置顶聊天` / `消息免打扰` / `标为未读` / `归档聊天` / `删除聊天`, open and unarchive the last archived chat, click the open row again, and check `markedUnread` clears as rows are viewed.
- Real adapter checks belong on a test DC (`pnpm tdlib:test-dc`, `pnpm tdlib:test-dc:writes`). `pnpm verify` is the final gate.
