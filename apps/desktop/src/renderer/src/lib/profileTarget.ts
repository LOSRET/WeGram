import type { ChatSummary, Message } from '@wegram/protocol'

/**
 * 资料卡's transcript entry: the person a row's avatar belongs to, or `null` when
 * the face is not a person's.
 *
 * Four sender shapes reach an avatar and only two of them have a card behind them:
 *
 * - a private chat's incoming rows — the peer, and TDLib's `sender_id` is that
 *   person (the fixture's synthetic sender id is not a user, so the conversation
 *   names them: `chat.userId`);
 * - a person in a group — their own `sender_id`;
 * - a chat (`senderChatId`: a channel post, an anonymous administrator) — the face
 *   is the channel's own photo, and there is nobody to describe;
 * - ourselves (`outgoing`) — the account's own photo. WeGram has no 我的资料 sheet,
 *   and the person card for our own id would offer 备注 / 添加为联系人, so the avatar
 *   stays inert instead of opening the wrong card (design doc §9.9).
 *
 * A hidden or deleted sender arrives as id 0, which is not a user either.
 */
export function avatarProfileUserId(message: Message, chat: ChatSummary): number | null {
  if (message.outgoing) return null
  if (message.senderChatId !== undefined) return null
  if (chat.kind === 'private') return chat.userId ?? null
  return message.senderId > 0 ? message.senderId : null
}
