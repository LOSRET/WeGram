import type { ChatOp } from '@wegram/protocol'

/**
 * 多账号: one account's unread total, for the switcher.
 *
 * TDLib pushes whole chat rows (`upsert`) and removals (`remove`), and a row's
 * own `unread` is authoritative — the read marker, a mute and the server's count
 * all land in it. The map therefore replaces a chat's number instead of adding
 * to it: adding would double-count every update that repeats the same row.
 */
export interface UnreadState {
  readonly byChat: ReadonlyMap<number, number>
  readonly total: number
}

export const NO_UNREAD: UnreadState = { byChat: new Map(), total: 0 }

/** Folds one batch of chat ops into the account's total; returns the same state
 * when nothing moved, so the caller can skip repainting the switcher. */
export function applyChatUnread(state: UnreadState, ops: ChatOp[]): UnreadState {
  if (ops.length === 0) return state
  const byChat = new Map(state.byChat)
  let changed = false
  for (const op of ops) {
    if (op.op === 'upsert') {
      const count = op.chat.unread
      if (byChat.get(op.chat.id) === count) continue
      if (count === 0) byChat.delete(op.chat.id)
      else byChat.set(op.chat.id, count)
      changed = true
    } else if (byChat.delete(op.chatId)) {
      changed = true
    }
  }
  if (!changed) return state
  let total = 0
  for (const count of byChat.values()) total += count
  return { byChat, total }
}
