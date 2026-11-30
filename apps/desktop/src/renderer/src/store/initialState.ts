import type { AppData } from './types'

/**
 * The one place the initial state is written down.
 *
 * `useAppStore` spreads this when the store is created, and `reset()` sets it
 * again on logout — so a newly added field cannot be forgotten by either path.
 * Keep it data-only; actions belong in `store/slices/*`.
 */
export const DATA_DEFAULTS: AppData = {
  auth: { kind: 'idle' },
  accounts: [],
  activeAccountId: null,
  connection: 'offline',
  info: null,
  theme: 'light',
  sendKey: 'enter',
  messageTextSize: 'standard',
  chats: [],
  archivedChats: [],
  previewChats: [],
  activeChatId: null,
  messagesByChat: {},
  pendingOps: {},
  hasMoreByChat: {},
  olderPagesByChat: {},
  hasNewerByChat: {},
  jumpToLatest: null,
  locate: null,
  replyToByChat: {},
  botStartParametersByChat: {},
  typingByChat: {},
  peerStatusByUser: {},
  editing: null,
  toast: null,
  alert: null,
  error: null,
  mediaUrls: {},
  mediaProgress: {},
  userAvatars: {},
  unreadMarkers: {},
  stickerSetsVersion: 0,
  topicsByChat: {},
  activeTopicId: null,
  historyTopicByChat: {},
  topicsVersion: 0,
  forumLayoutByChat: {},
}
