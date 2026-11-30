import type { AdapterEvent } from './adapter'
import type { EventBus } from './updates'

/**
 * Maps domain events onto the `evt:*` channels declared in the protocol (§7.2).
 *
 * `accountId` is the account that produced the event: TDLib clients are
 * independent of each other, and the shell only applies the events of the account
 * it shows (design doc §7.2, 多账号).
 */
export function publishAdapterEvent(bus: EventBus, accountId: number, event: AdapterEvent): void {
  switch (event.type) {
    case 'auth':
      bus.publish('evt:auth', event.state, accountId)
      return
    case 'boot':
      bus.publish('evt:boot', event.state, accountId)
      return
    case 'connection':
      bus.publish('evt:connection', event.state, accountId)
      return
    case 'chats':
      bus.publish('evt:chats', { ops: event.ops }, accountId)
      return
    case 'messages':
      bus.publish('evt:messages', { chatId: event.chatId, ops: event.ops }, accountId)
      return
    case 'avatars':
      bus.publish('evt:avatars', { avatars: event.avatars }, accountId)
      return
    case 'status':
      bus.publish('evt:status', { userId: event.userId, status: event.status }, accountId)
      return
    case 'typing':
      bus.publish(
        'evt:typing',
        {
          chatId: event.chatId,
          userId: event.userId,
          action: event.action,
          until: event.until,
        },
        accountId,
      )
      return
    case 'stickerSets':
      bus.publish('evt:stickerSets', {}, accountId)
      return
    case 'topics':
      bus.publish(
        'evt:topics',
        {
          chatId: event.chatId,
          ...(event.ops === undefined || event.ops.length === 0 ? {} : { ops: event.ops }),
        },
        accountId,
      )
      return
    case 'file':
      bus.publish(
        'evt:file',
        {
          fileId: event.fileId,
          downloaded: event.downloaded,
          total: event.total,
          ...(event.url === undefined ? {} : { url: event.url }),
          ...(event.uploading === undefined ? {} : { uploading: event.uploading }),
          ...(event.completed === undefined ? {} : { completed: event.completed }),
        },
        accountId,
      )
      return
    default:
      return
  }
}
