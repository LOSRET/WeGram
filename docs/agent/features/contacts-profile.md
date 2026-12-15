---
title: Contacts and profile (通讯录 / 资料卡 / 在线状态 / 头像)
aliases: 通讯录, 联系人, 联系人列表, 联系人资料, 资料卡, 个人资料, 用户资料, 详细资料, 查看资料, 更多资料, 备注, 编辑备注, 添加备注名, 添加联系人, 添加为联系人, 删除联系人, 共同群聊, 在线状态, 最后上线, 头像, 头像缓存, 头像下载, 发消息, 手机号, 数据中心, contacts:list, users:profile, users:status, users:commonChats, users:setNote, users:setContact, UserProfile, Contact, ProfileCard, AvatarCache, Avatar, avatar cache
recipes: add-ipc-command, add-protocol-field, add-ui-feature
---

# Contacts and profile

## 先看哪里

- **Contract first.** `packages/protocol/src/contact.ts` owns `contactSchema` (`Contact`); `user.ts` owns `userProfileSchema` (`UserProfile`) and the
  `users:profile`, `users:setNote`, `users:setContact`, `users:setBlocked`, `users:commonChats` tables; `presence.ts` owns `peerStatusSchema` and
  `users:status`. `channels.ts` wires `contacts:list`; `events.ts` wires `evt:avatars` and `evt:status`.
- **Contacts pane.** `components/SideRail.tsx` selects the `contacts` section. `components/MainShell.tsx` owns `contacts`, `contactUserId`,
  `contactQuery`, re-reads `contacts:list` on every rail entry, and renders `components/contacts/ContactsList.tsx` and `ContactDetail.tsx`.
  Pure grouping lives in `lib/contacts.ts` (`contactInitial`, `groupContacts`). `发消息` calls `chats:openPrivate`, upserts the returned chat,
  activates it, then switches to `chats`.
- **Address-book load path.** `apps/desktop/src/main/ipc/handlers.ts` (`contacts:list`) -> `packages/adapter-contract/src/adapter.ts`
  (`listContacts`) -> `apps/desktop/src/main/telegram/tdlib/actions/contacts.ts` `listContacts()` (`getContacts`, then per-id `getUser`, skipping
  failed users and prefetching avatars) -> `tdlib/map/contact.ts` `mapContact()` (name, username, phone, avatar, `dcId`). `tdlib/index.ts` binds it.
- **Profile path.** `components/ProfileCard.tsx` is the one sheet opened by `chat-pane/ChatHeader.tsx` (private title), `message-list/MessageRow.tsx`
  avatar (eligibility via `lib/profileTarget.ts` `avatarProfileUserId`), `chat-pane/ChatInfoPanel.tsx` member/private face, and `ContactDetail.tsx`
  `更多资料`. It calls `users:profile`, uses `usePeerStatus.ts`, and composes `profile/ProfileHeader.tsx`, `profile/ProfileDetails.tsx`,
  `profile/ProfileMenu.tsx`; `lib/profileActions.ts` `profileCapabilities` decides legal actions. `chat-pane/index.tsx` owns the sheet state so one
  card serves every transcript entry.
- **Status and avatar flow.** `App.tsx` subscribes `evt:status` -> `setPeerStatus` (`store/slices/ui.ts`, `peerStatusByUser`) and `evt:avatars` ->
  `setUserAvatars` (`store/slices/avatars.ts`, `userAvatars`). `usePeerStatus.ts` asks `users:status` then reads the live store; `lib/presence.ts`
  `formatPeerStatus` formats it. `components/Avatar.tsx` is the one photo-or-initials box; `message-list/senderAvatar.ts` `senderAvatarUrl` picks the
  transcript source; `lib/chatAvatars.ts` and `lib/useChatAvatarPrefetch.ts` request visible chat avatars.

## 改动落点

- **Protocol.** Extend `packages/protocol/src/contact.ts`, `user.ts` or `presence.ts`; add channel keys/schemas to the domain tables spread into
  `channels.ts`, and events in `events.ts`, before consumers. Map TDLib into DTOs in main; the renderer never reads raw TDLib JSON.
- **Adapter seam and fakes.** `packages/adapter-contract/src/adapter.ts` declares `listContacts`, `userStatus`, `userProfile`, `commonChats`,
  `setUserNote`, `setUserContact`, `setUserBlocked`. `packages/mock-adapter/src/contacts.ts` (`listMockContacts`), `users.ts` (`createMockUsers`),
  `avatars.ts` (`MockAvatars`, generated photos and a deferred `evt:avatars`), `chats.ts` (`openPrivate`) and `index.ts` implement the fake; browser
  preview uses `apps/desktop/src/renderer/src/lib/preview/profile.ts`. Shared fake rules: `packages/mock-session/src/profile.ts`
  (`composeProfile`, `pageCommonChats`); fixtures: `packages/mock-fixtures/src/contacts.ts` (`addContactFixtures`) and `lookup.ts`.
- **TDLib mapping and actions.** `apps/desktop/src/main/telegram/tdlib/actions/contacts.ts` (`listContacts`); `actions/users.ts` (`userStatus`,
  `userProfile`, `userCommonChats`, `setUserNote`, `setUserContact`, `setUserBlocked`); `map/contact.ts` (`mapContact`), `map/user.ts`
  (`mapUserProfile`), `map/status.ts` (`mapPeerStatus`), `file-dc.ts` (`dcIdFromRemoteFileId`). `user-api.ts` binds the methods;
  `avatar-cache.ts` (`AvatarCache`) owns photos; `updates.ts` handles `updateUser`, `updateChatPhoto`, `updateUserStatus`; `tdlib/index.ts` builds the
  mapper context, binds methods and prefetches photos.
- **Main IPC, cache and side effects.** `apps/desktop/src/main/ipc/handlers.ts` routes `contacts:list`, `users:status`, `users:profile`,
  `users:setNote`, `users:setContact`, `users:setBlocked`, `users:commonChats` (plus `chats:openPrivate`). `main/telegram/events.ts` maps
  `avatars`/`status` to `evt:avatars`/`evt:status`. `AvatarCache` is the one photo pool for chats and users and mints `wx-media://` URLs through
  `main/media/registry.ts`. Contacts, notes and profiles have no local SQL; TDLib owns them. `ProfileCard.openReport` only calls `report:open` with
  `{kind:'user', userId}`; the report window/sheet is separate.
- **Renderer store and pure rules.** `App.tsx` feeds `store/slices/avatars.ts` and `store/slices/ui.ts`; keep `lib/contacts.ts`,
  `lib/profileActions.ts`, `lib/profileTarget.ts`, `lib/presence.ts`, `lib/format.ts` (`formatPhone`, `initials`, `avatarColor`),
  `lib/chatAvatars.ts` and `message-list/senderAvatar.ts` React-free and unit-tested. Single owners: `contacts.ts` grouping,
  `profileActions.ts` action legality, `profileTarget.ts` clickable-avatar rule, `presence.ts` status copy, `AvatarCache` photo dedupe/batching,
  `Avatar.tsx` avatar box. Do not duplicate them in components.
- **Renderer components.** `MainShell.tsx`, `contacts/ContactsList.tsx`, `contacts/ContactDetail.tsx`, `ProfileCard.tsx` plus
  `profile/ProfileHeader.tsx`, `ProfileDetails.tsx`, `ProfileMenu.tsx`, `chat-pane/index.tsx` (`profileUserId`), `ChatHeader.tsx`,
  `ChatInfoPanel.tsx`, `MessageRow.tsx`, `Avatar.tsx`, `lib/useChatAvatarPrefetch.ts`. `ContactDetail` shows identity/备注 entry/手机号/数据中心/
  发消息 and opens `ProfileCard` via 更多资料; `ProfileCard` owns reads, note/contact/block writes and the shared action list. Every `users:*` write
  answers the refreshed `UserProfile`; replace card state from that answer, never patch fields locally.
- **Tests and fixtures.** `apps/desktop/src/main/telegram/tdlib/actions-user.test.ts`, `avatar-cache.test.ts`, `file-dc.test.ts`,
  `map/contact.test.ts`, `map/user.test.ts`; `packages/mock-adapter/src/contacts.test.ts` + `users.test.ts`,
  `packages/mock-session/src/profile.test.ts`; `apps/desktop/src/renderer/src/lib/{contacts,profileActions,profileTarget,presence,chatAvatars,format}.test.ts`
  and `components/message-list/senderAvatar.test.ts`. Update `packages/mock-fixtures/src/contacts.ts` and `data.ts` with any new person, shared chat or field.

## 约束与坑

- **`通讯录` is the Telegram address book, not the chat list.** `getContacts` returns user ids only; `actions/contacts.ts` resolves each with `getUser`
  and skips one failed lookup instead of failing the list; there is no pagination. A contact you never wrote to has a card but no chat; `发消息` calls
  `chats:openPrivate` (`createPrivateChat`) and only then creates/activates the chat. `Contact` fields `username`, `phone`, `avatarUrl`, `dcId` are
  optional. In the mock, `listMockContacts` deliberately drops self, groups and bots.
- **Address-book freshness is pull-based.** `MainShell.tsx` re-reads `contacts:list` every time the rail enters 通讯录 (TDLib's local cache makes it
  cheap), not once at boot. `ProfileCard` writes only update the open card; there is no contacts-changed event, so the left list or another open
  `ContactDetail` does not refresh until `contacts:list` runs again. `ContactDetail` resolves its selected row from the current `contacts` array; a
  removed contact closes only once that array changes.
- **Profile writes, capabilities and report.** `users:profile` does `getUser` + `getUserFullInfo` + local `createPrivateChat(force:false)` (for
  `canBeReported`). All writes answer a refreshed `UserProfile`; `ProfileCard.apply()` replaces state. `备注` is Telegram cloud-synced (`setUserNote`),
  empty clears; `profileCapabilities.editNote` is true only when `isContact` or a note already exists. `setUserContact` polls `getUser` up to 3 s
  (150 ms steps) because `addContact` answers before `is_contact` flips (measured ~1.2 s on test DC). Missing phone/username can be Telegram privacy, not
  a mapping bug; `formatPhone` adds the leading `+` only for display. Bot-specific profile behaviour (`UserProfile.bot`) belongs to [Bots](bots.md);
  keep this card on the human profile. Report is gated by `canBeReported` and only calls `report:open`.
- **`dcId` is a heuristic.** `file-dc.ts` decodes the DC from `profile_photo` persistent remote file id (`base64url`, version/type/DC 1–5 validation);
  no photo or invalid encoding yields `undefined`, rendered as `未知`. Never invent a DC or treat it as the user's location.
- **Presence is live but optional.** `users:status` returns `PeerStatus | null`; `evt:status` patches `peerStatusByUser`; `usePeerStatus` starts per user
  and fails silently. `ChatHeader` shows status/typing inside the same 48 px title band; typing wins over status, so never add a second header row.
  `formatPeerStatus(status, now)` is clock-injected and pure; coarse statuses (`recently`, `lastWeek`, `lastMonth`) come from privacy settings, so
  never fabricate a timestamp.
- **One shared avatar pool with silent misses.** `AvatarCache` uses 4 workers at priority 1, user queue before chat queue, silent `fetchFilePath` (no
  `evt:file`), dedupes queue/in-flight and remembers no-photo misses for the session, then batches chat upserts and `evt:avatars` over 120 ms. Profile
  photos come from `getChat`/`getMe`/`getUser` small photos, not the message-media pipeline. `updateUser` for another person refetches only when the file
  id changed (name-only updates no-op); `updateChatPhoto` invalidates and prefetches; your own photo arrives in a second `auth` event. Never re-emit
  messages for late user photos; merge `evt:avatars` into `userAvatars`.
- **Avatar rendering and grouping rules.** `Avatar.tsx` expects the wrapper class it receives to be the positioned element: `.wx-avatar__img` is
  absolute `inset:0`, so a non-relative wrapper lets the photo cover the whole row. `senderAvatarUrl` priority is self -> chat-sent (current chat
  `avatarUrl`, else row snapshot) -> message snapshot -> `userAvatars[userId]`; `avatarProfileUserId` excludes self, chat-sent or anonymous senders and
  hidden id 0. `lib/contacts.ts` groups Latin A–Z, Han by ICU `Intl.Collator('zh-Hans-CN')` boundaries (pinyin), and everything else under `#` last;
  do not add a pinyin dependency or replace the ICU boundaries.

## 验证

```powershell
pnpm vitest run apps/desktop/src/main/telegram/tdlib/actions-user.test.ts apps/desktop/src/main/telegram/tdlib/avatar-cache.test.ts apps/desktop/src/main/telegram/tdlib/file-dc.test.ts apps/desktop/src/main/telegram/tdlib/map/contact.test.ts apps/desktop/src/main/telegram/tdlib/map/user.test.ts packages/mock-adapter/src/contacts.test.ts packages/mock-adapter/src/users.test.ts packages/mock-session/src/profile.test.ts apps/desktop/src/renderer/src/lib/contacts.test.ts apps/desktop/src/renderer/src/lib/profileActions.test.ts apps/desktop/src/renderer/src/lib/profileTarget.test.ts apps/desktop/src/renderer/src/lib/presence.test.ts apps/desktop/src/renderer/src/lib/chatAvatars.test.ts apps/desktop/src/renderer/src/lib/format.test.ts apps/desktop/src/renderer/src/components/message-list/senderAvatar.test.ts
```

- `pwsh apps/desktop/scripts/launch-detached.ps1 -Mock`: switch the rail to 通讯录; search Latin and Han names, select a person, open `更多资料` ->
  `ProfileCard`, edit/clear `备注`, add/delete contact, expand `共同群聊`, then `发消息` to create/activate a private chat. Open the same card from a
  private title, a message avatar and a group member face; wait for the 1.5 s late mock sender avatar via `evt:avatars`.
- Check `tdlib:test-dc:writes` for real-TDLib contact/note/block/profile writes on a test-DC session when available. `pnpm verify` is the final gate.

## 相关

- [Bots](bots.md), [Chat list and shell rail](chat-list.md), [Transcript and message list](transcript-messages.md).
