import type { Message } from '@wegram/protocol'
import { describe, expect, it } from 'vitest'

import { mergePinnedPage } from './pinned'

function message(id: number): Message {
  return {
    id,
    chatId: 1,
    date: id,
    outgoing: false,
    senderId: 2,
    senderName: 'Ada',
    text: `message ${id}`,
    kind: 'text',
  }
}

describe('mergePinnedPage', () => {
  it('replaces the rows on a fresh open', () => {
    const next = mergePinnedPage([message(9)], [message(8), message(7)], true)
    expect(next.map((item) => item.id)).toEqual([8, 7])
  })

  it('appends an older page without repeating a boundary row', () => {
    const current = [message(8), message(7)]
    const next = mergePinnedPage(current, [message(7), message(5), message(3)], false)
    expect(next.map((item) => item.id)).toEqual([8, 7, 5, 3])
  })

  it('keeps the current rows when a page brings nothing new', () => {
    const current = [message(8), message(7)]
    const next = mergePinnedPage(current, [message(7)], false)
    expect(next.map((item) => item.id)).toEqual([8, 7])
  })
})
