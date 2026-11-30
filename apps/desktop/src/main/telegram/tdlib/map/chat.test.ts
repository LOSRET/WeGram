import { describe, expect, it } from 'vitest'

import { mapChat, mapChatKind, mapConnectionBoot, mapConnectionState } from './chat'
import type { MapperContext } from './context'

function makeContext(overrides: Partial<MapperContext> = {}): MapperContext {
  return {
    chatTitles: new Map(),
    chatAvatarUrls: new Map(),
    userAvatarUrls: new Map(),
    stickerSizes: new Map(),
    resolveUserName: async (userId) => `user-${userId}`,
    resolveChatTitle: async (chatId) => `chat-${chatId}`,
    prefetchUserAvatars: () => undefined,
    ...overrides,
  }
}

describe('mapChat', () => {
  it('maps position, unread, notification and read markers', () => {
    const chat = mapChat(makeContext(), {
      id: 1,
      title: 'Team',
      type: { _: 'chatTypeSupergroup', is_channel: false },
      unread_count: 3,
      // Membership comes from `chat_lists`, the pinned flag from the position in
      // that list; a position with order 0 means "not in the list".
      chat_lists: [{ _: 'chatListMain' }],
      positions: [{ list: { _: 'chatListMain' }, order: '100', is_pinned: true }],
      // TDLib has no `is_muted`: a chat mute is a countdown, and the scope
      // default only applies while `use_default_mute_for` is set.
      notification_settings: {
        _: 'chatNotificationSettings',
        use_default_mute_for: false,
        mute_for: 3600,
      },
      last_read_inbox_message_id: 10,
      last_read_outbox_message_id: 12,
      last_message: {
        id: 20,
        date: 1_700_000_000,
        content: { _: 'messageText', text: { text: 'last words' } },
      },
    })

    expect(chat).toEqual({
      id: 1,
      title: 'Team',
      kind: 'group',
      unread: 3,
      pinned: true,
      muted: true,
      archived: false,
      lastReadInboxMessageId: 10,
      lastReadOutboxMessageId: 12,
      lastMessageText: 'last words',
      lastMessageAt: 1_700_000_000,
    })
  })

  it('carries 标为未读 as its own flag, and omits it when unset', () => {
    const marked = mapChat(makeContext(), {
      id: 7,
      title: 'Marked',
      type: { _: 'chatTypePrivate' },
      unread_count: 0,
      is_marked_as_unread: true,
    })
    const plain = mapChat(makeContext(), { id: 8, type: { _: 'chatTypePrivate' } })

    // A chat can be marked unread with nothing new: the flag travels on its own.
    expect(marked.markedUnread).toBe(true)
    expect(marked.unread).toBe(0)
    expect(plain.markedUnread).toBeUndefined()
  })

  it('marks a chat that belongs to no chat list as a preview row', () => {
    const listed = mapChat(makeContext(), {
      id: 9,
      title: 'Listed',
      type: { _: 'chatTypePrivate' },
      chat_lists: [{ _: 'chatListMain' }],
    })
    const preview = mapChat(makeContext(), { id: 10, type: { _: 'chatTypeSupergroup' } })

    // Only the exception travels: absent means listed, so a mock row need not fill it.
    expect(listed.listed).toBeUndefined()
    expect(preview.listed).toBe(false)
  })

  it('treats a zero countdown and an inherited default as unmuted', () => {
    const open = mapChat(makeContext(), {
      id: 3,
      type: { _: 'chatTypeSupergroup', is_channel: false },
      notification_settings: {
        _: 'chatNotificationSettings',
        use_default_mute_for: false,
        mute_for: 0,
      },
    })
    const inherited = mapChat(makeContext(), {
      id: 4,
      type: { _: 'chatTypeSupergroup', is_channel: false },
      notification_settings: {
        _: 'chatNotificationSettings',
        use_default_mute_for: true,
        mute_for: 0,
      },
    })

    expect(open.muted).toBe(false)
    expect(inherited.muted).toBe(false)
  })

  it('remembers the title for later sender resolution', () => {
    const ctx = makeContext()
    mapChat(ctx, { id: 5, title: 'Remembered', type: { _: 'chatTypePrivate' } })

    expect(ctx.chatTitles.get(5)).toBe('Remembered')
  })

  it('carries the peer user id of a private chat for the contact list', () => {
    const chat = mapChat(makeContext(), {
      id: 5,
      title: 'Ada',
      type: { _: 'chatTypePrivate', user_id: 42 },
    })

    expect(chat.userId).toBe(42)
    expect(chat.kind).toBe('private')
  })

  it('attaches a downloaded avatar URL from the cache', () => {
    const ctx = makeContext({ chatAvatarUrls: new Map([[5, 'wx-media://f/abc']]) })
    const chat = mapChat(ctx, { id: 5, title: 'x', type: { _: 'chatTypePrivate' } })

    expect(chat.avatarUrl).toBe('wx-media://f/abc')
  })

  it('omits optional fields instead of writing null/undefined', () => {
    const chat = mapChat(makeContext(), { id: 2, type: { _: 'chatTypePrivate' } })

    expect(chat).not.toHaveProperty('lastMessageText')
    expect(chat).not.toHaveProperty('lastMessageAt')
    expect(chat).not.toHaveProperty('avatarUrl')
    // A private chat whose object carries no peer id must not emit NaN.
    expect(chat).not.toHaveProperty('userId')
    // 0 is "nothing read yet", not message 0: the unread divider needs the null.
    expect(chat).not.toHaveProperty('lastReadInboxMessageId')
    expect(chat.unread).toBe(0)
    expect(chat.pinned).toBe(false)
    expect(chat.muted).toBe(false)
  })
})

describe('mapChatKind', () => {
  it('distinguishes private, group, channel and secret chats', () => {
    expect(mapChatKind({ _: 'chatTypePrivate' })).toBe('private')
    expect(mapChatKind({ _: 'chatTypeSecret' })).toBe('private')
    expect(mapChatKind({ _: 'chatTypeSupergroup', is_channel: false })).toBe('group')
    expect(mapChatKind({ _: 'chatTypeSupergroup', is_channel: true })).toBe('channel')
    expect(mapChatKind({ _: 'chatTypeBasicGroup' })).toBe('group')
    expect(mapChatKind(undefined)).toBe('group')
  })
})

describe('mapConnectionState', () => {
  it('maps every TDLib connection state', () => {
    expect(mapConnectionState({ _: 'connectionStateReady' })).toBe('online')
    expect(mapConnectionState({ _: 'connectionStateUpdating' })).toBe('updating')
    expect(mapConnectionState({ _: 'connectionStateConnecting' })).toBe('connecting')
    expect(mapConnectionState({ _: 'connectionStateConnectingToProxy' })).toBe('connecting')
    expect(mapConnectionState({ _: 'connectionStateWaitingForNetwork' })).toBe('offline')
    expect(mapConnectionState(undefined)).toBe('offline')
  })
})

describe('mapConnectionBoot', () => {
  it('keeps the proxy detail the connection state drops', () => {
    expect(mapConnectionBoot({ _: 'connectionStateConnectingToProxy' })).toEqual({
      kind: 'connecting',
      viaProxy: true,
    })
    expect(mapConnectionBoot({ _: 'connectionStateConnecting' })).toEqual({
      kind: 'connecting',
      viaProxy: false,
    })
  })

  it('maps the settled connection states onto boot stages', () => {
    expect(mapConnectionBoot({ _: 'connectionStateReady' })).toEqual({ kind: 'ready' })
    expect(mapConnectionBoot({ _: 'connectionStateUpdating' })).toEqual({ kind: 'updating' })
    expect(mapConnectionBoot({ _: 'connectionStateWaitingForNetwork' })).toEqual({
      kind: 'offline',
    })
    expect(mapConnectionBoot(undefined)).toEqual({ kind: 'connecting', viaProxy: false })
  })
})
