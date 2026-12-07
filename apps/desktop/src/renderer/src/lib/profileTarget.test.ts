import type { ChatSummary, Message } from '@wegram/protocol'
import { describe, expect, it } from 'vitest'

import { avatarProfileUserId } from './profileTarget'

const group: ChatSummary = {
  id: 2,
  title: '产品群',
  kind: 'group',
  unread: 0,
  pinned: false,
  muted: false,
}

const privateChat: ChatSummary = { ...group, id: 3, kind: 'private', userId: 37 }

function message(id: number, extra: Partial<Message> = {}): Message {
  return {
    id,
    chatId: 2,
    senderId: 27,
    senderName: '阿豪',
    outgoing: false,
    date: 100 + id,
    kind: 'text',
    text: String(id),
    ...extra,
  }
}

describe('avatarProfileUserId', () => {
  it("opens the sender's card for an incoming group message", () => {
    expect(avatarProfileUserId(message(1), group)).toBe(27)
  })

  it("opens the peer's card in a private chat, whatever the row claims", () => {
    // TDLib's sender_id is the peer; a fixture's synthetic sender id is not a user,
    // so the conversation is what names the person.
    expect(avatarProfileUserId(message(2, { chatId: 3, senderId: 3007 }), privateChat)).toBe(37)
  })

  it("draws a chat-sent post's face but offers no card", () => {
    // A channel post, or a group's anonymous administrator: the photo belongs to
    // the chat, and there is no person behind it.
    expect(avatarProfileUserId(message(3, { senderChatId: -1009 }), group)).toBeNull()
  })

  it('leaves our own avatar inert', () => {
    // No 我的资料 sheet exists, and the person card for our own id would offer
    // 备注 / 添加为联系人.
    expect(avatarProfileUserId(message(4, { outgoing: true }), privateChat)).toBeNull()
    expect(avatarProfileUserId(message(5, { outgoing: true }), group)).toBeNull()
  })

  it('has no card for a hidden sender reported as id 0', () => {
    expect(avatarProfileUserId(message(6, { senderId: 0 }), group)).toBeNull()
  })

  it('has no card when the private chat knows no peer id', () => {
    expect(
      avatarProfileUserId(message(7, { chatId: 3 }), { ...privateChat, userId: undefined }),
    ).toBeNull()
  })
})
