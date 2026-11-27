import { GENERAL_TOPIC_ID } from '@wegram/protocol'

import { mergeTopicRow, topicArrival, topicReadPatch } from '../../lib/topics'
import type { SliceCreator, TopicActions } from '../types'

/**
 * 话题 (design doc §9.12): the list a forum shows and which topic the reader is in.
 *
 * The list is cached per chat and refreshed when `evt:topics` says TDLib changed
 * something — a rename, a pin, a close or a deletion only arrive as half an
 * object, so re-reading the page is the honest answer (`noteTopicsChanged`).
 */
export const createTopicsSlice: SliceCreator<TopicActions> = (set) => ({
  /**
   * A page (or a refresh) replaces the list — membership is the server's — but a
   * row the reader has already read must not be rewound by it: `getForumTopics`
   * can answer from a snapshot older than the read this client just reported, and
   * taking its counter verbatim put the badge back up. Rows are merged one by one
   * through `mergeTopicRow`.
   */
  setTopics: (chatId, topics) =>
    set((state) => {
      const existing = state.topicsByChat[chatId]
      if (existing === undefined || existing.length === 0) {
        return { topicsByChat: { ...state.topicsByChat, [chatId]: topics } }
      }
      const byId = new Map(existing.map((topic) => [topic.id, topic]))
      return {
        topicsByChat: {
          ...state.topicsByChat,
          [chatId]: topics.map((topic) => {
            const local = byId.get(topic.id)
            return local === undefined ? topic : mergeTopicRow(local, topic)
          }),
        },
      }
    }),

  /** One more page: rows already known keep their position, new ones append. */
  mergeTopics: (chatId, topics) =>
    set((state) => {
      const existing = state.topicsByChat[chatId] ?? []
      const seen = new Set(existing.map((topic) => topic.id))
      const fresh = topics.filter((topic) => !seen.has(topic.id))
      if (fresh.length === 0) return {}
      return {
        topicsByChat: { ...state.topicsByChat, [chatId]: [...existing, ...fresh] },
      }
    }),

  /**
   * `evt:topics` with whole rows, or the read patch the pane applies itself.
   *
   * A row is patched in place — never appended: the cached list may be one page of
   * a search, and a row that is not in it does not belong to that answer. With no
   * cached list there is nothing to patch; the first page that is fetched carries
   * these rows anyway.
   */
  applyTopicOps: (chatId, ops) =>
    set((state) => {
      const existing = state.topicsByChat[chatId]
      if (existing === undefined || ops.length === 0) return {}
      /** The open topic's transcript is the only source of "what was on screen". */
      const transcript = state.messagesByChat[chatId] ?? []
      const next = existing.map((topic) => {
        let row = topic
        for (const op of ops) {
          if (op.op === 'upsert' && op.topic.id === topic.id) {
            row = mergeTopicRow(row, op.topic)
            continue
          }
          if (op.op === 'read' && op.topicId === topic.id) {
            const rows = transcript.filter(
              (message) => (message.topicId ?? GENERAL_TOPIC_ID) === topic.id,
            )
            row = topicReadPatch(row, op.upToMessageId, rows)
          }
        }
        return row
      })
      if (next.every((topic, index) => topic === existing[index])) return {}
      return { topicsByChat: { ...state.topicsByChat, [chatId]: next } }
    }),

  noteTopicMessages: (chatId, ops) =>
    set((state) => {
      if (ops.length === 0) return {}
      const chat =
        state.chats.find((item) => item.id === chatId) ??
        state.archivedChats.find((item) => item.id === chatId)
      // A flat chat has no rows to move, and a forum whose list was never read
      // has no badge on screen: its own page is the first thing it counts from.
      if (chat?.forum !== true) return {}
      const existing = state.topicsByChat[chatId]
      if (existing === undefined || existing.length === 0) return {}
      let changed = false
      const next = existing.map((topic) => {
        let row = topic
        for (const op of ops) {
          if (op.op !== 'new') continue
          if ((op.message.topicId ?? GENERAL_TOPIC_ID) !== topic.id) continue
          const updated = topicArrival(row, op.message)
          if (updated !== row) {
            row = updated
            changed = true
          }
        }
        return row
      })
      if (!changed) return {}
      return { topicsByChat: { ...state.topicsByChat, [chatId]: next } }
    }),

  /**
   * `evt:topics` without rows: bump the version the list hook watches. A rename is
   * part of the same stream and arrives as half an object, so one bump covers it.
   */
  noteTopicsChanged: () =>
    set((state) => ({ topicsVersion: state.topicsVersion + 1 })),

  /**
   * Entering a topic only selects it: the transcript in memory stays as it is, and
   * `historyTopicByChat` keeps saying which topic it belongs to. `useChatHistory`
   * compares the two — a mismatch is "fetch this topic's first page" and the pane
   * draws a loading state rather than another topic's rows. Dropping the rows here
   * instead made a reopened forum flash "not synced" while the query's cached page
   * and the emptied store disagreed.
   */
  setActiveTopic: (topicId) => set({ activeTopicId: topicId }),

  setForumLayout: (chatId, layout) =>
    set((state) => ({
      forumLayoutByChat: { ...state.forumLayoutByChat, [chatId]: layout },
    })),
})