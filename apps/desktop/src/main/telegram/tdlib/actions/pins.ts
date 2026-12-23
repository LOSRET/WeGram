import type { ChatPinnedMessage, ChatPinnedMessagesPage } from '@wegram/protocol'

import type { TdObject } from '../client'
import { asArray } from '../json'
import { previewContent } from '../map/content'
import { mapMessage } from '../map/message'
import type { ActionDeps } from './deps'
import { topicRef } from './message-input'

/**
 * 置顶消息: the chat's pinned message as 群公告 reads it, plus pin / unpin.
 *
 * Split out of `chats.ts` when the pin batch pushed that file over its size
 * budget. Telegram lets a chat keep several pins; the newest one is the group's
 * announcement and what the bar above the transcript previews, while the
 * 置顶消息列表 page reads them all.
 */

/** Most pins one page asks TDLib for (its own ceiling for searchChatMessages). */
const PINNED_PAGE_LIMIT = 50

/**
 * The newest pinned message, or null when nothing is pinned (TDLib answers 404).
 *
 * A forum topic keeps its own pin, and `getChatPinnedMessage` has no topic
 * parameter — the topic's pin is the newest message matching
 * `searchMessagesFilterPinned` inside it, which is what the official client asks.
 */
export async function pinnedMessage(
  deps: ActionDeps,
  chatId: number,
  topicId?: number,
): Promise<ChatPinnedMessage | null> {
  if (topicId !== undefined) {
    try {
      const found = await deps.invoke({
        _: 'searchChatMessages',
        chat_id: chatId,
        topic_id: { _: 'messageTopicForum', forum_topic_id: topicId },
        query: '',
        sender_id: null,
        from_message_id: 0,
        offset: 0,
        limit: 1,
        filter: { _: 'searchMessagesFilterPinned' },
      })
      const pinned = asArray<TdObject>(found?.messages)[0]
      if (!pinned?.id) return null
      return { messageId: Number(pinned.id), text: previewContent(pinned.content) }
    } catch {
      return null
    }
  }
  let message: TdObject | undefined
  try {
    message = await deps.invoke({ _: 'getChatPinnedMessage', chat_id: chatId })
  } catch {
    return null
  }
  if (!message?.id) return null
  return { messageId: Number(message.id), text: previewContent(message.content) }
}

/**
 * 置顶消息列表 (design doc §9.14): every pinned message of the chat or forum
 * topic, newest message first. `searchChatMessages` with TDLib's pinned filter
 * is what the official clients ask; an empty query with this filter means
 * "every pin". `next_from_message_id` is the cursor for the next older page
 * (0 = no more pins), and `total_count` is approximate (-1 = unknown).
 */
export async function pinnedMessages(
  deps: ActionDeps,
  input: { chatId: number; topicId?: number; fromMessageId?: number },
): Promise<ChatPinnedMessagesPage> {
  const response = await deps.invoke({
    _: 'searchChatMessages',
    chat_id: input.chatId,
    topic_id: topicRef(input.topicId),
    query: '',
    sender_id: null,
    from_message_id: input.fromMessageId ?? 0,
    offset: 0,
    limit: PINNED_PAGE_LIMIT,
    filter: { _: 'searchMessagesFilterPinned' },
  })
  const rawMessages: TdObject[] = asArray(response.messages)
  return {
    messages: await Promise.all(
      rawMessages.map((raw) => mapMessage(deps.mapper, input.chatId, raw)),
    ),
    nextFromMessageId: Number(response.next_from_message_id ?? 0),
    total: typeof response.total_count === 'number' ? response.total_count : -1,
  }
}

/**
 * 置顶消息 / 取消置顶.
 *
 * `unpinChatMessage` wants the message's id, so an unpin resolves the newest pin
 * first — the bar's × then does not have to carry the id around. Notification-free
 * on purpose: pinning is a quiet action, and the reader is the one doing it.
 */
export async function setPinnedMessage(
  deps: ActionDeps,
  chatId: number,
  messageId: number | null,
  topicsOnly?: number,
): Promise<ChatPinnedMessage | null> {
  if (messageId === null) {
    const current = await pinnedMessage(deps, chatId, topicsOnly)
    if (!current) return null
    await deps.invoke({
      _: 'unpinChatMessage',
      chat_id: chatId,
      message_id: current.messageId,
    })
    return null
  }
  await deps.invoke({
    _: 'pinChatMessage',
    chat_id: chatId,
    message_id: messageId,
    disable_notification: true,
    only_for_self: false,
  })
  return pinnedMessage(deps, chatId, topicsOnly)
}
