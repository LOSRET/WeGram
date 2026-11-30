import type { ChatSummary } from '@wegram/protocol'
import { describe, expect, it } from 'vitest'

import { applyChatUnread, NO_UNREAD } from './unread'

function chat(id: number, unread: number): ChatSummary {
  return {
    id,
    title: `chat ${id}`,
    kind: 'private',
    unread,
    pinned: false,
    muted: false,
  }
}

describe('applyChatUnread', () => {
  it('sums the rows it knows', () => {
    const state = applyChatUnread(NO_UNREAD, [
      { op: 'upsert', chat: chat(1, 3) },
      { op: 'upsert', chat: chat(2, 4) },
    ])
    expect(state.total).toBe(7)
    expect(state.byChat.get(2)).toBe(4)
  })

  it('replaces a repeated row instead of counting it twice', () => {
    const first = applyChatUnread(NO_UNREAD, [{ op: 'upsert', chat: chat(1, 3) }])
    const again = applyChatUnread(first, [{ op: 'upsert', chat: chat(1, 3) }])
    expect(again).toBe(first)
    const read = applyChatUnread(first, [{ op: 'upsert', chat: chat(1, 0) }])
    expect(read.total).toBe(0)
    expect(read.byChat.has(1)).toBe(false)
  })

  it('drops a removed chat from the total', () => {
    const state = applyChatUnread(NO_UNREAD, [
      { op: 'upsert', chat: chat(1, 3) },
      { op: 'upsert', chat: chat(2, 4) },
      { op: 'remove', chatId: 1 },
    ])
    expect(state.total).toBe(4)
    expect(state.byChat.has(1)).toBe(false)
  })

  it('answers the same state for an empty or no-op batch', () => {
    const state = applyChatUnread(NO_UNREAD, [{ op: 'upsert', chat: chat(1, 3) }])
    expect(applyChatUnread(state, [])).toBe(state)
    expect(applyChatUnread(state, [{ op: 'remove', chatId: 99 }])).toBe(state)
  })
})
