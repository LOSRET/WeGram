import type {
  AuthState,
  AutoDownloadState,
  BlockedList,
  BlockedSenderKind,
  BotCommandsAnswer,
  CallbackAnswer,
  ChatReport,
  BootState,
  ChatInviteLink,
  ChatJoinResult,
  ChatJoinState,
  ChatMember,
  ChatOp,
  ChatPinnedMessage,
  ChatSummary,
  ChatTopic,
  TopicIcon,
  TopicOp,
  TopicPage,
  ConnectionState,
  Contact,
  CustomEmojiSticker,
  Message,
  MessageOp,
  MessageProperties,
  NotificationScope,
  NotificationScopes,
  ScopeNotificationSettings,
  PeerStatus,
  PrivacyItem,
  PrivacyPreset,
  PrivacyPresetWrite,
  PrivacyState,
  PasswordState,
  ProfileWrite,
  SelfProfile,
  InstalledStickerSet,
  ProxyConfig,
  ProxyTestResult,
  Self,
  SessionsState,
  StickerSet,
  StickerSetSummary,
  StorageFreed,
  StorageMediaKind,
  StorageUsage,
  UserAvatar,
  UserProfile,
  InvokeRequest,
  InvokeResponse,
  InstantView,
  InlineQueryAnswer,
  MiniAppLaunch,
  MiniAppOpenRequest,
} from '@wegram/protocol'

export type AdapterKind = 'mock' | 'tdlib'

/**
 * What a local file becomes: a picture, a video message or a document. The
 * adapter picks the TDLib content from it; 'video' falls back to a document when
 * the clip's metadata cannot be read.
 */
export type MediaKind = 'photo' | 'video' | 'file'

/**
 * The comment contract lives in packages/protocol (`comment.ts`); the adapter
 * re-exports it so the rest of main keeps importing its vocabulary from the seam.
 */
import type {
  CommentAccess,
  CommentJoinResult,
  CommentPage,
  CommentQuery,
  CommentSendQuery,
  CommentTarget,
} from '@wegram/protocol'

export type {
  CommentAccess,
  CommentJoinResult,
  CommentPage,
  CommentQuery,
  CommentSendQuery,
  CommentTarget,
}

/**
 * Domain events the adapter may emit. The IPC layer maps these onto `evt:*`
 * channels (§7.2) and batches them before they reach the renderer.
 */
export type AdapterEvent =
  | { type: 'auth'; state: AuthState }
  /**
   * Startup progress, distinct from authorization: the login window shows this
   * while TDLib is loading, opening its database or failing to start at all.
   */
  | { type: 'boot'; state: BootState }
  | { type: 'connection'; state: ConnectionState }
  | { type: 'chats'; ops: ChatOp[] }
  | { type: 'messages'; chatId: number; ops: MessageOp[] }
  | { type: 'avatars'; avatars: UserAvatar[] }
  /** A peer's online / last-seen state (TDLib `updateUserStatus`). */
  | { type: 'status'; userId: number; status: PeerStatus }
  /**
   * A notification TDLib decided the user should see (`updateNotification` /
   * `updateNotificationGroup`). Main turns it into an OS notification; it never
   * crosses IPC to the renderer, so it has no `evt:*` channel. TDLib has already
   * applied the chat's mute rules, mentions and preview privacy.
   */
  | {
      type: 'notification'
      chatId: number
      messageId: number
      title: string
      text: string
      isSilent: boolean
      date: number
      /** 话题 a forum notification belongs to; absent outside a topic. */
      topicId?: number
    }
  | { type: 'typing'; chatId: number; userId: number; action: string; until: number }
  /** TDLib reloaded the installed sticker sets (cache first, then server). */
  | { type: 'stickerSets' }
  /**
   * A forum's topic list changed: a rename/icon/close/pin, a read counter or a
   * deletion (TDLib `updateForumTopicInfo` / `updateForumTopic`).
   *
   * `ops` carry whole rows (a topic read answers `getForumTopic`), and the
   * renderer patches them in place; without `ops` the update describes only part
   * of a topic and the list re-reads the page it is showing.
   */
  | { type: 'topics'; chatId: number; ops?: TopicOp[] }
  | {
      type: 'file'
      fileId: number
      downloaded: number
      total: number
      url?: string
      uploading?: boolean
      completed?: boolean
    }

export type AdapterListener = (event: AdapterEvent) => void

/**
 * The only interface the rest of main knows about. Swapping TDLib for another
 * protocol library must stay inside `telegram/` (design doc §2).
 */
export interface TelegramAdapter {
  readonly kind: AdapterKind
  readonly label: string

  start(): Promise<void>
  stop(): Promise<void>
  onEvent(listener: AdapterListener): () => void

  getAuthState(): AuthState
  /** Snapshot for a window that opened after the last `boot` event. */
  getBootState(): BootState
  getConnectionState(): ConnectionState
  submitPhone(phone: string): Promise<AuthState>
  submitCode(code: string): Promise<AuthState>
  submitPassword(password: string): Promise<AuthState>
  /**
   * Registers a number Telegram does not know yet: TDLib answers the code step
   * with `waitRegistration` and only creates the account once a name is sent.
   * The test data centers hit this on every new `99966XYYYY` number.
   */
  signUp(input: { firstName: string; lastName?: string }): Promise<AuthState>
  /** Requests QR-code login; the `waitQr` state arrives through the event stream. */
  requestQrCode(): Promise<AuthState>
  /**
   * Cancels a pending QR confirmation and rebuilds the auth client. TDLib has
   * no cancel call, so switching back to the phone form needs a fresh client.
   */
  restartAuth(): Promise<AuthState>
  logout(): Promise<void>
  me(): Promise<Self>
  /**
   * 编辑资料: this account's own name, username and bio, as the settings window
   * paints them. `me()` is the header's three-field identity and stays that small.
   */
  profile(): Promise<SelfProfile>
  /** 保存资料: writes the whole form and answers the stored profile. */
  updateProfile(input: ProfileWrite): Promise<SelfProfile>
  /**
   * 更换头像: uploads a local picture (already chosen by main's file dialog) and
   * answers the refreshed profile. The path never reaches the renderer.
   */
  setProfilePhoto(filePath: string): Promise<SelfProfile>

  /**
   * 两步验证 (design doc §9.11.3): whether the account has a cloud password, its
   * hint and whether a recovery email exists. Never the password itself.
   */
  passwordState(): Promise<PasswordState>
  /**
   * 设置 / 修改 / 关闭 两步验证 in one call (TDLib's setPassword): an empty
   * `newPassword` removes it, and changing or removing needs `currentPassword`.
   */
  setPassword(input: {
    currentPassword?: string
    newPassword: string
    hint?: string
  }): Promise<PasswordState>

  listChats(input: InvokeRequest<'chats:list'>): Promise<ChatSummary[]>
  /**
   * Queues the photos of the rows the list is showing. The photo pool skips a
   * chat it already has (or has proved photoless), and each finished download
   * arrives as an ordinary `chats` upsert carrying `avatarUrl` — the renderer
   * never patches a row itself.
   */
  prefetchChatAvatars(chatIds: number[]): Promise<void>
  getChat(chatId: number): Promise<ChatSummary>
  openChat(chatId: number): Promise<void>
  /**
   * Opens (creating it if needed) the private chat of a user: the contact card's
   * 发消息 button. TDLib answers with the chat, which also joins the chat list.
   */
  openPrivateChat(userId: number): Promise<ChatSummary>
  /**
   * The chat behind an `@username` mention (`searchPublicChat`): the transcript's
   * mentions jump there. A name nobody owns is an `AppError` for the renderer to
   * report, not a failure of the whole pane.
   */
  openUsernameChat(username: string): Promise<ChatSummary>
  /**
   * Whether this account may post in the chat. Channels are the only kind the UI
   * asks about: posting there is an administrator right, so a channel without it
   * is rendered read-only and never offers a composer.
   */
  canPost(chatId: number): Promise<boolean>
  /**
   * Whether this account may read the chat's member list. A group answers true;
   * a channel's subscribers are visible to its administrators only, so the
   * 聊天信息 panel asks before it draws the member grid.
   */
  canGetMembers(chatId: number): Promise<boolean>
  /**
   * 频道底栏: whether this account belongs to the channel, and whether joining
   * would file a request. Non-channels answer "joined" — only a previewed
   * channel can be read without subscribing.
   */
  chatJoinState(chatId: number): Promise<ChatJoinState>
  /** 加入 / 申请加入 for the channel bar (TDLib `joinChat`). */
  joinChannel(chatId: number): Promise<ChatJoinResult>
  /** Mutes / unmutes a chat and answers the refreshed summary. */
  setChatMuted(chatId: number, muted: boolean): Promise<ChatSummary>
  /** 置顶聊天 / 取消置顶; answers the refreshed summary. */
  setChatPinned(chatId: number, pinned: boolean): Promise<ChatSummary>
  /**
   * 归档聊天 / 取消归档. The Archive is TDLib's second chat list, so this moves
   * the chat between `chatListMain` and `chatListArchive`; the refreshed summary
   * carries the `archived` flag the renderer routes the row by.
   */
  setChatArchived(chatId: number, archived: boolean): Promise<ChatSummary>
  /**
   * 清空聊天记录: TDLib deletes this account's copy of the history
   * (`revoke: false`), which is what WeChat's own clear does — the peers keep
   * theirs.
   */
  clearHistory(chatId: number): Promise<void>
  /**
   * 删除聊天: removes the chat from this account's list and its copy of the
   * history behind it (TDLib `deleteChatHistory` with
   * `remove_from_chat_list: true`, `revoke: false`). Never "delete for
   * everyone": that is `deleteChat`, which deletes the history for every member.
   */
  deleteChat(chatId: number): Promise<void>
  /** 标为未读 / 标为已读; answers the refreshed summary (the row reads the flag). */
  setChatUnread(chatId: number, unread: boolean): Promise<ChatSummary>
  /**
   * The 聊天信息 panel's member grid. Private chats answer with an empty list
   * (the panel draws the chat's own face); a channel's member list needs
   * administrator rights, so it degrades to an empty grid instead of failing.
   * `query` is 搜索群成员: the server searches the whole member table, not the page.
   */
  chatMembers(chatId: number, limit: number, query?: string): Promise<ChatMember[]>
  /** 群聊名称: renames the group; answers the refreshed summary. */
  setChatTitle(chatId: number, title: string): Promise<ChatSummary>
  /** 退出群聊: removes this account from the group and drops the chat. */
  leaveChat(chatId: number): Promise<void>
  /** 群公告: the newest pinned message, or `null` when the group has none. */
  pinnedMessage(chatId: number, topicId?: number): Promise<ChatPinnedMessage | null>
  /**
   * 置顶消息 / 取消置顶: pins one message, or (`null`) removes the chat's pinned
   * one. Answers the chat's pin afterwards.
   */
  setPinnedMessage(
    chatId: number,
    messageId: number | null,
    /** A forum topic's own pin (design doc §9.12); absent is the chat's pin. */
    topicId?: number,
  ): Promise<ChatPinnedMessage | null>
  /**
   * 置顶消息列表 (design doc §9.14): every pinned message of the chat or forum
   * topic, newest message first. Telegram allows several pins per chat; the
   * answer's `nextFromMessageId` continues with older pins (0 = exhausted).
   */
  pinnedMessages(
    input: InvokeRequest<'chats:pinnedMessages'>,
  ): Promise<InvokeResponse<'chats:pinnedMessages'>>
  /**
   * 即时预览: the Instant View page of a link, as rich-message blocks (design doc
   * §8.9). A page without one, or one TDLib cannot reach, is an `AppError`.
   */
  instantView(url: string): Promise<InstantView>
  /**
   * 群二维码: a link a phone can open. `temporary` asks for the client's
   * short-lived code (a fresh 7-day link, where the account may create one);
   * otherwise a public username — or an existing permanent link — is reused.
   */
  inviteLink(chatId: number, temporary?: boolean): Promise<ChatInviteLink | null>
  /**
   * 添加成员 (§8.3/§9.9): one person — or a bot, which has no invite-link flow —
   * resolved from their @username and put into the group with `addChatMembers`.
   * Answers who was added; a refusal is an AppError with the reason in words.
   */
  addChatMember(chatId: number, username: string): Promise<{ userId: number; title: string }>
  /**
   * 话题列表 (design doc §9.12): one page of a forum's topics with TDLib's own
   * cursor (date + last message + topic id). `query` searches the names on the
   * server. A non-forum chat answers an empty page.
   */
  topics(input: InvokeRequest<'chats:topics'>): Promise<TopicPage>
  /** 新建话题: requires can_manage_topics / can_create_topics; see ChatSummary. */
  createTopic(input: InvokeRequest<'chats:topicCreate'>): Promise<ChatTopic>
  /** 编辑话题: name and/or icon; the refreshed row arrives through evt:topics. */
  editTopic(input: InvokeRequest<'chats:topicEdit'>): Promise<void>
  /** 置顶话题 / 取消置顶. */
  setTopicPinned(chatId: number, topicId: number, pinned: boolean): Promise<void>
  /** 关闭话题 / 重新打开: a closed topic stays readable, only its creator may post. */
  setTopicClosed(chatId: number, topicId: number, closed: boolean): Promise<void>
  /** 话题免打扰 (`setForumTopicNotificationSettings`). */
  setTopicMuted(chatId: number, topicId: number, muted: boolean): Promise<void>
  /** 话题图标: the custom emoji this account may pick (Premium gets any of them). */
  topicIcons(): Promise<TopicIcon[]>
  /** 论坛展示方式: a sidebar of topics (default) or tabs above the messages. */
  forumLayout(chatId: number): Promise<'tabs' | 'sidebar'>
  /** 删除话题: removes every message of it (`deleteForumTopic`). */
  deleteTopic(chatId: number, topicId: number): Promise<void>
  /** 复制话题链接 (`getForumTopicLink`); `null` when the topic has none. */
  topicLink(chatId: number, topicId: number): Promise<{ link: string } | null>
  /**
   * 以聊天方式查看 / 以话题方式查看: flips `view_as_topics` exactly like the
   * official client's menu item, and answers the refreshed summary.
   */
  setViewAsTopics(chatId: number, viewAsTopics: boolean): Promise<ChatSummary>
  /**
   * The account's Telegram address book (`getContacts`), one row per person.
   *
   * The 通讯录 is built from this, not from the chat list: a contact you never
   * wrote to has no private chat yet, and `openPrivateChat` creates it when the
   * card's 发消息 is pressed.
   */
  listContacts(): Promise<Contact[]>
  /** Online / last seen for one user; `null` when TDLib has no status to show. */
  userStatus(userId: number): Promise<PeerStatus | null>
  /** 资料卡: identity, 简介, 备注, 共同群聊 and the 拉黑 flag for one person. */
  userProfile(userId: number): Promise<UserProfile>
  /**
   * 共同群聊: one page of the group chats this account shares with one person
   * (TDLib `getGroupsInCommon`, asked when the card's row is opened).
   */
  commonChats(input: InvokeRequest<'users:commonChats'>): Promise<ChatSummary[]>
  /** 备注: writes Telegram's cloud-synced note and answers the refreshed card. */
  setUserNote(userId: number, note: string): Promise<UserProfile>
  /** 添加为联系人 / 删除联系人; answers the refreshed card. */
  setUserContact(userId: number, contact: boolean, sharePhone?: boolean): Promise<UserProfile>
  /** 拉黑 / 取消拉黑 (TDLib `setMessageSenderBlockList`); refreshed card. */
  setUserBlocked(userId: number, blocked: boolean): Promise<UserProfile>
  /**
   * 举报, one phase per call: no `optionId` asks for the reasons, one of those ids
   * files the report (a reason may then ask for a comment, which the answer says).
   */
  reportUser(userId: number, input: { optionId?: string; text?: string }): Promise<ChatReport>
  /**
   * 举报 one message: the same phased `reportChat`, filed against its chat with the
   * message id attached. The context menu offers it only where TDLib's
   * `messageProperties.can_report_chat` says the message may be reported.
   */
  reportMessage(input: InvokeRequest<'messages:report'>): Promise<ChatReport>
  /**
   * The commands the chat's bot publishes (TDLib `botInfo.commands`) and its
   * optional Web App menu, for the composer's "/" list and 小程序 button. Only a
   * private chat with a bot has any: anything else answers
   * `{ isBot: false, commands: [] }`, and the composer then draws neither.
   */
  botCommands(chatId: number): Promise<BotCommandsAnswer>
  /**
   * Presses one inline keyboard button (TDLib `getCallbackQueryAnswer`). The
   * answer is the bot's: a toast text, an alert the caller must show as a dialog,
   * or a URL to open. A bot that edits its message instead sends an ordinary
   * content update, so nothing else is answered.
   */
  pressCallback(input: InvokeRequest<'bots:callback'>): Promise<CallbackAnswer>
  /**
   * inline 机器人 (§8.3): `@bot query` in the composer. The bot is resolved from
   * the username the reader typed, checked to be a bot, and asked with
   * `getInlineQueryResults`; `offset` continues a paged answer.
   */
  inlineQuery(input: InvokeRequest<'bots:inlineQuery'>): Promise<InlineQueryAnswer>
  /**
   * Sends one inline result (`sendInlineQueryResultMessage`). The bot builds the
   * message, so the answer is the row TDLib created — never composed here.
   */
  sendInlineResult(
    input: InvokeRequest<'bots:inlineSend'>,
  ): Promise<InvokeResponse<'bots:inlineSend'>>
  /**
   * Mini Apps (§9.4): resolves the signed URL a Web App opens with. Each surface
   * has its own TDLib call (a reply keyboard asks `getWebAppUrl`, an inline
   * button / menu button asks `openWebApp`, a `t.me` link asks
   * `getWebAppLinkUrl`); the adapter hides that difference and answers the URL
   * plus the bot's name for the window's strip. The URL is signed for this
   * account and must never cross IPC. The current app theme is main-process
   * context: TDLib signs it into the launch parameters as `tgWebAppThemeParams`.
   */
  openMiniApp(input: MiniAppOpenRequest, theme: 'light' | 'dark'): Promise<MiniAppLaunch>
  /**
   * CloudStorage's reserved custom methods (`saveStorageValue`, `getStorageValues`,
   * `deleteStorageValues`, `getStorageKeys`) travel through TDLib's generic
   * `sendWebAppCustomRequest`. The bridge validates the method and parameters;
   * the adapter returns the decoded JSON result.
   */
  invokeWebAppCustomRequest(input: {
    botUserId: number
    method: string
    parameters: string
  }): Promise<unknown>
  /**
   * Tells TDLib that a Mini App opened through `openWebApp` was closed, so the
   * bot's launch can be released (`closeWebApp`). A keyboard-button launch has
   * no id, and an absent id is a no-op.
   */
  closeMiniApp(launchId?: string): Promise<void>
  /**
   * `WebApp.sendData()`: posts what the Mini App sent back to its bot
   * (TDLib `sendWebAppData`). An empty `buttonText` is valid for a menu app.
   */
  sendMiniAppData(input: { botUserId: number; buttonText: string; data: string }): Promise<void>

  history(
    input: InvokeRequest<'messages:history'>,
  ): Promise<{ messages: Message[]; hasMore: boolean }>
  /**
   * A window centred on one message. Used instead of paging back from the newest
   * page when the target (a saved reading position or the unread boundary) is
   * deep: it reaches the row in one round trip instead of walking the gap.
   */
  historyAround(
    input: InvokeRequest<'messages:around'>,
  ): Promise<{ messages: Message[]; hasMore: boolean; hasNewer: boolean }>
  /** One page below an anchored window that does not reach the newest message. */
  historyNewer(
    input: InvokeRequest<'messages:newer'>,
  ): Promise<{ messages: Message[]; hasNewer: boolean }>
  /**
   * One page of a message's comment thread (design doc §9.8). `fromMessageId`
   * walks towards older comments; the page comes back ascending, like history.
   */
  comments(input: CommentQuery): Promise<CommentPage>
  /**
   * Whether the composer can be used for this thread's group. Mirrors the
   * official client, which composes it from membership + permissions instead of
   * asking the server (see `comment-access.ts`).
   */
  commentInfo(input: CommentTarget): Promise<CommentAccess>
  /** Joins the thread's discussion group, or sends a join request. */
  joinCommentGroup(input: CommentTarget): Promise<CommentJoinResult>
  /** Posts a comment into the message's thread and answers the sent row. */
  sendComment(input: CommentSendQuery): Promise<{ message: Message }>
  /** Changes this account's answer to a poll; an empty list retracts it. */
  votePoll(input: InvokeRequest<'messages:vote'>): Promise<void>
  /** Adds an answer option, when the poll says it may be added. */
  addPollOption(input: InvokeRequest<'messages:addPollOption'>): Promise<void>
  /** Re-reads a visible poll and announces changed results; false if it vanished. */
  refreshPoll(input: InvokeRequest<'messages:refreshPoll'>): Promise<boolean>
  sendText(input: InvokeRequest<'messages:send'>): Promise<{ localId: string; message: Message }>
  editText(input: InvokeRequest<'messages:edit'>): Promise<Message>
  /**
   * 编辑说明: rewrites a media message's caption (TDLib `editMessageCaption`) and
   * answers the message the server stored. An empty caption removes it.
   */
  editCaption(input: InvokeRequest<'messages:editCaption'>): Promise<Message>
  deleteMessages(input: InvokeRequest<'messages:delete'>): Promise<void>
  forwardMessages(input: InvokeRequest<'messages:forward'>): Promise<void>
  markRead(input: InvokeRequest<'messages:read'>): Promise<void>
  /**
   * 对方正在输入: one `sendChatAction` for the chat. A failure is swallowed on
   * purpose — a typing ping must never raise the error bar. `action` picks the
   * indicator the peer sees (`recording` = a voice note is being held down).
   */
  sendTyping(
    chatId: number,
    typing: boolean,
    action?: 'typing' | 'recording',
    /** The topic the reader is composing in; absent means General. */
    topicId?: number,
  ): Promise<void>
  /**
   * 重试 a failed message (`messages:resend` → TDLib `resendMessages`). The new
   * states arrive as message ops; the answer carries nothing else.
   */
  resendMessages(chatId: number, messageIds: number[]): Promise<void>
  /**
   * 取消上传: stops a message that is still uploading. TDLib has no "cancel this
   * send" call — deleting a pending message is the supported path, and its upload
   * goes with it. The row disappears; nothing reaches the peer.
   */
  cancelSend(input: InvokeRequest<'messages:cancelSend'>): Promise<void>
  /**
   * TDLib's per-message capabilities (`getMessageProperties`, an offline call).
   * The context menu asks when it opens: the edit window, protected content and
   * the delete-for-me / delete-for-everyone split are TDLib's rules, not ours.
   */
  messageProperties(input: InvokeRequest<'messages:properties'>): Promise<MessageProperties>
  /**
   * 转文字: asks for a voice note's transcript. The answer carries nothing — the
   * text arrives as the message's content changing (`transcription` on the DTO).
   */
  transcribeMessage(input: InvokeRequest<'messages:transcribe'>): Promise<void>

  /** Sends a local file as a photo, a video message or a document (design doc §1). */
  sendMedia(input: InvokeRequest<'media:send'>): Promise<{ localId: string; message: Message }>
  /**
   * 相册: several local photos and/or videos in one Telegram album (TDLib
   * `sendMessageAlbum`). The answer carries every item, in transcript order, each
   * mapped like any other message — the album id is what makes the transcript
   * fold them. A video whose metadata cannot be read falls back to sending the
   * batch as separate messages, because a document would break the fold.
   */
  sendAlbum(
    input: InvokeRequest<'media:sendAlbum'>,
  ): Promise<{ localIds: string[]; messages: Message[] }>
  sendSticker(input: InvokeRequest<'messages:sendSticker'>): Promise<{
    localId: string
    message: Message
  }>
  /**
   * 语音消息. Takes a *file path*, not the renderer's bytes: main has already
   * written the recording to a temporary OGG (see `messages:sendVoice`), because
   * TDLib uploads from disk and the renderer never touches the filesystem.
   * `duration` is whole seconds; the voice note arrives as an ordinary message.
   */
  sendVoiceNote(input: {
    chatId: number
    filePath: string
    duration: number
    replyTo?: number
    /** The forum topic the clip belongs to; absent means General. */
    topicId?: number
  }): Promise<{ localId: string; message: Message }>

  listStickerSets(): Promise<StickerSetSummary[]>
  /**
   * 贴纸管理 (设置 → 数据与存储): every installed set with its sticker count and
   * its installed/archived flags. The 表情 panel reads the smaller summaries; this
   * list exists so a pack can be removed without opening it.
   */
  installedStickerSets(): Promise<InstalledStickerSet[]>
  getStickerSet(setId: string): Promise<StickerSet>
  /**
   * Installs, removes or archives one sticker set (TDLib `changeStickerSet`).
   * `installed: false` removes it from the account; `{ installed: true,
   * archived: true }` files it away, which also takes it out of the installed
   * list the panel reads. The adapter announces the reloaded list itself.
   */
  changeStickerSet(setId: string, change: { installed: boolean; archived?: boolean }): Promise<void>
  /**
   * Custom emoji (Telegram Premium's inline sticker art) by the id its text
   * entity carries. Ids TDLib does not know are left out of the answer.
   */
  customEmojiStickers(ids: string[]): Promise<CustomEmojiSticker[]>

  searchGlobal(input: InvokeRequest<'search:global'>): Promise<ChatSummary[]>
  searchInChat(input: InvokeRequest<'search:inChat'>): Promise<Message[]>
  /**
   * Message text across chats, split by chat type: 'chat' asks TDLib for private
   * chats and groups (two streams merged), 'channel' for channels. The returned
   * cursor continues the page; empty offsets mean that stream is exhausted.
   */
  searchMessages(
    input: InvokeRequest<'search:messages'>,
  ): Promise<InvokeResponse<'search:messages'>>

  downloadFile(input: InvokeRequest<'media:download'>): Promise<{ path: string; url: string }>
  /**
   * Starts (or re-targets) a download at `offset` and answers where TDLib keeps
   * the bytes plus the size the file will have. This is the streaming half of
   * the `wx-media://` handler: video playback starts long before completion
   * (design doc §8.7), so the renderer needs a URL for a file that is not here
   * yet.
   */
  beginStream(input: { fileId: number; offset: number; priority: number }): Promise<{
    path: string
    size: number
  }>
  /** Contiguous bytes already on disk from `offset`; 0 while nothing arrived. */
  downloadedPrefix(input: { fileId: number; offset: number }): Promise<number>
  /** Stops a transfer no window is waiting for any more. */
  cancelDownload(fileId: number): Promise<void>

  setProxy(config: ProxyConfig | null): Promise<void>
  testProxy(config: ProxyConfig): Promise<ProxyTestResult>
  /**
   * TDLib's writable `prefer_ipv6` option: IPv6 DC addresses become the first
   * choice instead of a fallback (design doc §6.4). Before the client exists the
   * value is remembered and applied when one is created.
   */
  setPreferIpv6(prefer: boolean): Promise<void>

  /**
   * 消息通知's per-scope defaults (design doc §9.11.3), read from TDLib's
   * `getScopeNotificationSettings`. They live on the account, so a change on another
   * device shows up here too.
   */
  notificationScopes(): Promise<NotificationScopes>
  /**
   * Writes one scope's defaults. The adapter reads TDLib's current struct first:
   * `setScopeNotificationSettings` replaces the whole object, and the story / mention
   * fields it does not show must keep their values.
   */
  setNotificationScope(scope: NotificationScope, settings: ScopeNotificationSettings): Promise<void>

  /**
   * 数据与存储 (design doc §9.11.3): what the local cache occupies right now.
   * TDLib answers from its fast statistics — media size/count and the database —
   * because the exact per-chat walk is not what a settings row needs.
   */
  storageUsage(): Promise<StorageUsage>
  /**
   * 缓存上限: deletes cached files until the media cache fits `maxBytes`
   * (TDLib `optimizeStorage`), and answers what went away. TDLib keeps
   * thumbnails, profile photos, stickers and wallpapers, so a cache can stay
   * above the ceiling when those are what fills it.
   */
  trimStorage(maxBytes: number): Promise<StorageFreed>
  /**
   * 清理缓存: the same deletion with every limit at 0, restricted to the ticked
   * kinds — the official client's per-type clear — and answering the freed bytes
   * and count (TDLib never says which file ids went).
   */
  clearStorage(kinds: StorageMediaKind[]): Promise<StorageFreed>

  /**
   * 自动下载 (design doc §9.11.3): writes TDLib's preset for each network type.
   * TDLib keeps no readable "current preset", so main owns the choice in `ui.db`
   * and replays it here on change and once per signed-in session.
   */
  setAutoDownload(state: AutoDownloadState): Promise<void>

  /**
   * 登录设备 (design doc §9.11.3): every session Telegram says is signed in,
   * current one first. Read from TDLib's `getActiveSessions`; the ids are opaque
   * strings that go back verbatim.
   */
  activeSessions(): Promise<SessionsState>
  /** 下线 one device (`terminateSession`); the current session is TDLib's to refuse. */
  terminateSession(sessionId: string): Promise<void>
  /** 退出所有其他设备 (`terminateAllOtherSessions`). */
  terminateOtherSessions(): Promise<void>

  /**
   * 隐私与安全's six rules (design doc §9.11.3), each narrowed to the panel's
   * 所有人 / 联系人 / 没有人 / 自定义. A rule set with named exceptions is 自定义 and
   * is never rewritten unless the reader picks a preset.
   */
  privacyState(): Promise<PrivacyState>
  /** Writes one preset and answers what TDLib stored for that item. */
  setPrivacy(item: PrivacyItem, preset: PrivacyPresetWrite): Promise<PrivacyPreset>

  /**
   * 黑名单 (design doc §9.11.3): one page of TDLib's main block list as senders —
   * a person or a chat — with the titles and photos the list draws.
   */
  blockedSenders(input: { offset?: number; limit?: number }): Promise<BlockedList>
  /** 移出黑名单 (`setMessageSenderBlockList` with a null list). */
  unblockSender(sender: { kind: BlockedSenderKind; id: number }): Promise<void>
}

/** Shared emitter plumbing for the concrete adapters. */
export class AdapterEmitter {
  private readonly listeners = new Set<AdapterListener>()

  onEvent(listener: AdapterListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  protected emit(event: AdapterEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch {
        // A broken listener must never take the protocol stream down.
      }
    }
  }
}
