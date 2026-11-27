import type { ChatTopic } from '@wegram/protocol'

import type { UnreadBoundary } from './unreadBoundary'

/**
 * 话题 (design doc §9.12): the small pure rules the topic list and the transcript
 * share — the icon colour, the unread divider's snapshot and the panel's timing.
 *
 * Kept React-free so `pnpm test` can pin them, like every other rule in this folder.
 */

/**
 * The icon colour TDLib sends as 0xRRGGBB. A opaque swatch is always given (the
 * server always sends a colour); a value that is not a colour falls back to the
 * first palette entry rather than rendering `#NaN`.
 */
export function topicSwatch(color: number): string {
  const value = Number.isFinite(color) ? Math.floor(color) : 0
  if (value <= 0 || value > 0xffffff) return '#6fb9f0'
  return `#${value.toString(16).padStart(6, '0')}`
}

/**
 * What the transcript should treat as this topic's unread boundary when it opens.
 * `null` when the topic has nothing unread (no divider), mirroring the chat's own
 * snapshot (`UnreadBoundary`).
 */
export function topicUnreadMarker(topic: ChatTopic | null | undefined): UnreadBoundary | null {
  if (!topic || topic.unread <= 0) return null
  return {
    lastReadInboxMessageId: topic.lastReadInboxMessageId ?? null,
    unread: topic.unread,
  }
}

/** The topic list's row label for the unread badge: nothing at zero. */
export function topicBadge(topic: ChatTopic): number | null {
  return topic.unread > 0 ? topic.unread : null
}

/** What the read rule needs from a row; a `Message` satisfies it. */
export interface TopicReadRow {
  id: number
  outgoing: boolean
}

/**
 * 话题内已读, applied to the topic's own row (design doc §9.12).
 *
 * TDLib maintains no per-topic unread counter: `updateForumTopic` carries the read
 * markers but no `unread_count`, and the topic list only ever refreshes on
 * `evt:topics`, so a topic read to its newest message kept the badge it had when
 * the list loaded (measured 2026-11-28). The rule is the one the fakes already
 * use for a topic (`@wegram/mock-session` `nextReadState`): the marker only moves
 * forward, the counter drops by the incoming rows that were actually on screen,
 * and a report that reached the topic's newest message clears it outright — the
 * reader cannot have counted what the window never loaded.
 */
export function topicReadPatch(
  topic: ChatTopic,
  upToMessageId: number,
  rows: readonly TopicReadRow[],
): ChatTopic {
  const previous = topic.lastReadInboxMessageId ?? 0
  const marker = Math.max(previous, upToMessageId)
  const reachedEnd = topic.lastMessageId !== undefined && marker >= topic.lastMessageId
  const seen = rows.filter(
    (row) => !row.outgoing && row.id > previous && row.id <= upToMessageId,
  ).length
  const unread = reachedEnd ? 0 : Math.max(0, topic.unread - seen)
  const lastReadInboxMessageId = marker > 0 ? marker : undefined
  if (unread === topic.unread && lastReadInboxMessageId === topic.lastReadInboxMessageId) {
    return topic
  }
  return {
    ...topic,
    unread,
    ...(lastReadInboxMessageId === undefined ? {} : { lastReadInboxMessageId }),
  }
}

/** What the arrival rule needs from a message; a `Message` satisfies it. */
export interface TopicArrivalRow {
  id: number
  outgoing: boolean
}

/**
 * One arriving message, applied to the topic row it belongs to.
 *
 * The same reason as `topicReadPatch`: TDLib pushes no per-topic counter, so a
 * badge would sit at the value the last page gave it until something re-read the
 * list. `updateNewMessage` is the only signal an arrival has, and it must not be
 * counted twice: a row at or below the read watermark is already read, a message
 * no newer than the row's own newest was already represented by the page, and
 * our own messages never count. Reaching a newer id also records it, which is
 * what lets the next read decide whether it reached the end of the topic.
 */
export function topicArrival(topic: ChatTopic, message: TopicArrivalRow): ChatTopic {
  if (message.id <= (topic.lastMessageId ?? 0)) return topic
  const counted =
    !message.outgoing && message.id > (topic.lastReadInboxMessageId ?? 0)
  return {
    ...topic,
    lastMessageId: message.id,
    unread: counted ? topic.unread + 1 : topic.unread,
  }
}

/**
 * A re-read row meets the one the list is holding.
 *
 * `getForumTopics` / `getForumTopic` can answer with a snapshot one round trip
 * behind the read this client just reported, and taking it verbatim put the badge
 * back up. A row that carries newer activity is trusted whole; an answer whose
 * marker has not caught up with ours keeps our marker and never raises the
 * counter we already cleared.
 */
export function mergeTopicRow(local: ChatTopic, incoming: ChatTopic): ChatTopic {
  const localMarker = local.lastReadInboxMessageId ?? 0
  const incomingMarker = incoming.lastReadInboxMessageId ?? 0
  const keepNewest = (local.lastMessageId ?? 0) > (incoming.lastMessageId ?? 0)
  /**
   * The local row is ahead when the reader's read has not reached the server's
   * copy yet, or when it already counted an arrival the page predates. Both are
   * the same three fields mithka's `readsAheadOfPage` compares.
   */
  const ahead =
    localMarker > incomingMarker || (keepNewest && local.unread > 0)
  if (!ahead) return incoming
  return {
    ...incoming,
    ...(localMarker > 0 ? { lastReadInboxMessageId: localMarker } : {}),
    ...(keepNewest ? { lastMessageId: local.lastMessageId } : {}),
    unread: keepNewest ? local.unread : Math.min(local.unread, incoming.unread),
  }
}

/**
 * The two read markers a transcript reads, whatever row it belongs to.
 *
 * TDLib keeps a pair per topic (`forumTopic.last_read_inbox/outbox_message_id`)
 * and a chat-level pair that describes the General topic. The transcript's buoy,
 * its 已读/未读 receipt and the "still unread below the fold" count must come from
 * the row the reader is looking at, or a fully read topic keeps shouting
 * "N 条新消息" and its own sent rows stay on 未读 — so the pane takes the pair from
 * the topic row while one is open and from the chat otherwise, then runs the
 * ordinary chat logic on it.
 */
export interface TranscriptReadMarkers {
  /** Highest incoming id the server counts as read; null when it never answered. */
  inboxMessageId: number | null
  /** Highest outgoing id the members have read; 0 when they have read nothing. */
  outboxMessageId: number
}

/** A row that carries the marker pair: a `ChatSummary` or a `ChatTopic`. */
type ReadMarkerSource = {
  lastReadInboxMessageId?: number
  lastReadOutboxMessageId?: number
}

/** The markers of the row the transcript is showing; `null` means "nothing read". */
export function transcriptReadMarkers(scope: ReadMarkerSource | null): TranscriptReadMarkers {
  return {
    inboxMessageId: scope?.lastReadInboxMessageId ?? null,
    outboxMessageId: scope?.lastReadOutboxMessageId ?? 0,
  }
}

/**
 * How long the topic page takes to slide over the message pane. Same 0.2 s as
 * 已归档会话 and 聊天信息 — the three overlays share one beat, and
 * `style-contract.test.ts` pins this number to the stylesheet.
 */
export const TOPICS_PAGE_ANIM_MS = 200
