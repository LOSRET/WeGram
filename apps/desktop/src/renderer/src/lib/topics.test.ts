import { describe, expect, it } from 'vitest'

import type { ChatTopic } from '@wegram/protocol'

import {
  mergeTopicRow,
  topicArrival,
  topicBadge,
  topicReadPatch,
  topicSwatch,
  topicUnreadMarker,
  transcriptReadMarkers,
} from './topics'

function topic(overrides: Partial<ChatTopic> = {}): ChatTopic {
  return {
    id: 1,
    title: '综合',
    isGeneral: true,
    isClosed: false,
    isPinned: false,
    muted: false,
    iconColor: 0x6fb9f0,
    unread: 0,
    ...overrides,
  }
}

describe('topicSwatch', () => {
  it("turns TDLib's 0xRRGGBB into a CSS colour", () => {
    expect(topicSwatch(0x6fb9f0)).toBe('#6fb9f0')
    expect(topicSwatch(0x000001)).toBe('#000001')
  })

  it('falls back instead of painting #NaN for a value that is not a colour', () => {
    expect(topicSwatch(Number.NaN)).toBe('#6fb9f0')
    expect(topicSwatch(0)).toBe('#6fb9f0')
    expect(topicSwatch(0xffffff + 1)).toBe('#6fb9f0')
  })
})

describe('topicUnreadMarker', () => {
  it('is null when the topic has nothing unread', () => {
    expect(topicUnreadMarker(topic())).toBeNull()
    expect(topicUnreadMarker(null)).toBeNull()
  })

  it("carries the topic's own read boundary", () => {
    expect(topicUnreadMarker(topic({ unread: 3, lastReadInboxMessageId: 1201 }))).toEqual({
      lastReadInboxMessageId: 1201,
      unread: 3,
    })
  })

  it('leaves the boundary null when the server has not reported one', () => {
    expect(topicUnreadMarker(topic({ unread: 2 }))).toEqual({
      lastReadInboxMessageId: null,
      unread: 2,
    })
  })
})

describe('topicBadge', () => {
  it('draws no badge at zero', () => {
    expect(topicBadge(topic())).toBeNull()
    expect(topicBadge(topic({ unread: 4 }))).toBe(4)
  })
})

describe('topicReadPatch', () => {
  /** One page of a topic: incoming 1200, ours 1201, incoming 1202. */
  const rows = [
    { id: 1200, outgoing: false },
    { id: 1201, outgoing: true },
    { id: 1202, outgoing: false },
  ]

  it('clears the counter when the report reached the newest message', () => {
    const row = topic({ unread: 2, lastReadInboxMessageId: 1201, lastMessageId: 1202 })

    expect(topicReadPatch(row, 1202, rows)).toMatchObject({
      unread: 0,
      lastReadInboxMessageId: 1202,
    })
  })

  it('drops only the incoming rows that were on screen', () => {
    const row = topic({ unread: 5, lastReadInboxMessageId: 1200, lastMessageId: 1210 })

    expect(topicReadPatch(row, 1202, rows)).toMatchObject({
      unread: 4,
      lastReadInboxMessageId: 1202,
    })
  })

  it('never moves the marker backwards and never counts below zero', () => {
    const row = topic({ unread: 1, lastReadInboxMessageId: 1202, lastMessageId: 1210 })

    expect(topicReadPatch(row, 1201, rows)).toMatchObject({
      unread: 1,
      lastReadInboxMessageId: 1202,
    })
    expect(topicReadPatch(topic({ unread: 0, lastMessageId: 1210 }), 1202, rows).unread).toBe(0)
  })

  it('returns the same row when the report changes nothing', () => {
    const row = topic({ unread: 0, lastReadInboxMessageId: 1202, lastMessageId: 1202 })

    expect(topicReadPatch(row, 1202, rows)).toBe(row)
  })
})

describe('topicArrival', () => {
  it('counts an incoming arrival newer than the row and records it', () => {
    const row = topic({ unread: 1, lastReadInboxMessageId: 1201, lastMessageId: 1202 })

    expect(topicArrival(row, { id: 1203, outgoing: false })).toMatchObject({
      unread: 2,
      lastMessageId: 1203,
      lastReadInboxMessageId: 1201,
    })
  })

  it('never counts our own message, but records it as the newest', () => {
    const row = topic({ unread: 1, lastMessageId: 1202 })

    expect(topicArrival(row, { id: 1204, outgoing: true })).toMatchObject({
      unread: 1,
      lastMessageId: 1204,
    })
  })

  it('does not count an arrival the read marker already covers', () => {
    const row = topic({ unread: 0, lastReadInboxMessageId: 1205, lastMessageId: 1202 })

    expect(topicArrival(row, { id: 1203, outgoing: false })).toMatchObject({
      unread: 0,
      lastMessageId: 1203,
    })
  })

  it('ignores a row at or below the topic newest (a page, a duplicate)', () => {
    const row = topic({ unread: 1, lastMessageId: 1205 })

    expect(topicArrival(row, { id: 1205, outgoing: false })).toBe(row)
    expect(topicArrival(row, { id: 1200, outgoing: false })).toBe(row)
  })
})

describe('mergeTopicRow', () => {
  it('trusts a row that carries newer activity', () => {
    const local = topic({ unread: 0, lastReadInboxMessageId: 1202, lastMessageId: 1202 })
    const incoming = topic({
      unread: 3,
      lastReadInboxMessageId: 1202,
      lastMessageId: 1210,
      lastMessageText: 'new',
    })

    expect(mergeTopicRow(local, incoming)).toBe(incoming)
  })

  it('does not put a badge back from an answer that is behind our read', () => {
    const local = topic({ unread: 0, lastReadInboxMessageId: 1202, lastMessageId: 1202 })
    const stale = topic({ unread: 9, lastReadInboxMessageId: 1201, lastMessageId: 1202 })

    expect(mergeTopicRow(local, stale)).toMatchObject({
      unread: 0,
      lastReadInboxMessageId: 1202,
    })
  })

  it('keeps an arrival the page predates', () => {
    const local = topic({ unread: 1, lastReadInboxMessageId: 1201, lastMessageId: 1203 })
    const page = topic({ unread: 0, lastReadInboxMessageId: 1201, lastMessageId: 1202 })

    expect(mergeTopicRow(local, page)).toMatchObject({
      unread: 1,
      lastMessageId: 1203,
      lastReadInboxMessageId: 1201,
    })
  })

  it('takes the server row when the markers agree', () => {
    const local = topic({ unread: 4, lastReadInboxMessageId: 1201, lastMessageId: 1202 })
    const incoming = topic({ unread: 1, lastReadInboxMessageId: 1201, lastMessageId: 1202 })

    expect(mergeTopicRow(local, incoming).unread).toBe(1)
  })
})

describe('transcriptReadMarkers', () => {
  it("takes a topic's own pair, so its buoy and receipt match its row", () => {
    expect(
      transcriptReadMarkers(topic({ lastReadInboxMessageId: 1220, lastReadOutboxMessageId: 1210 })),
    ).toEqual({ inboxMessageId: 1220, outboxMessageId: 1210 })
  })

  it("reads the chat's pair when no topic is open", () => {
    expect(
      transcriptReadMarkers({ lastReadInboxMessageId: 1201, lastReadOutboxMessageId: 108 }),
    ).toEqual({ inboxMessageId: 1201, outboxMessageId: 108 })
  })

  it('treats absent markers as "nothing read yet"', () => {
    expect(transcriptReadMarkers(topic())).toEqual({
      inboxMessageId: null,
      outboxMessageId: 0,
    })
    expect(transcriptReadMarkers(null)).toEqual({ inboxMessageId: null, outboxMessageId: 0 })
  })
})
