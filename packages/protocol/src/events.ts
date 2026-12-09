import { z } from 'zod'

import { accountListSchema } from './account'
import { bootStateSchema } from './boot'
import { chatOpSchema } from './chat'
import { authStateSchema, connectionStateSchema, userAvatarSchema } from './dto'
import { messageOpSchema } from './message-ops'
import { miniAppControlsSchema, miniAppMenuSchema } from './miniapp'
import { peerStatusSchema } from './presence'
import { topicOpSchema } from './topic'
import { messageTextSizeSchema, proxyStateSchema, sendKeySchema } from './settings'
import { appErrorSchema } from './errors'

/**
 * The event half of the IPC contract (design doc §7.2).
 *
 * Split out of `channels.ts` when that table reached its size budget: the
 * command tables and the event tables are two concerns, and every event still has
 * to be declared here with its schema (the `satisfies` clause below is the
 * compile-time gate). The package index re-exports this module, so consumers keep
 * importing `EventChannel` / `eventChannels` from `@wegram/protocol`.
 */

/** Every event main pushes to the renderer is sequenced, so gaps are detectable (§7.2). */
const globalEnvelope = <S extends z.ZodType>(payload: S) =>
  z.object({ seq: z.number().int(), payload })

/**
 * 多账号: an event that belongs to one account carries its id beside the
 * sequence number.
 *
 * The counter stays one per process (`main/telegram/updates.ts`), so a hole is
 * still a hole regardless of which account produced the neighbours: the shell
 * tracks `seq` before it looks at `accountId`, and only then drops an event that
 * belongs to another account. Splitting the counter per account would make every
 * window see permanent holes.
 */
const accountEnvelope = <S extends z.ZodType>(payload: S) =>
  z.object({
    seq: z.number().int(),
    accountId: z.number().int().positive(),
    payload,
  })

export const eventChannels = [
  'evt:auth',
  /** The startup phase changed; terminal kinds stop the login spinner. */
  'evt:boot',
  'evt:connection',
  /**
   * The resolved theme changed: 设置 → 外观, or the OS while the preference is
   * "follow the system". Every window repaints from it (design doc §9.11.4).
   */
  'evt:theme',
  /**
   * 发送消息's Enter rule or 消息字号 changed; the shell's composers and the
   * transcript read them from here, so neither needs a restart.
   */
  'evt:settings',
  'evt:chats',
  'evt:messages',
  /**
   * Profile photos of other people that finished downloading after their
   * messages were mapped (a group's senders, the peer of a private chat).
   */
  'evt:avatars',
  /** Someone's online / last-seen state changed (a private chat's header). */
  'evt:status',
  'evt:typing',
  'evt:file',
  /** TDLib reloaded the installed sticker sets; the picker refetches them. */
  'evt:stickerSets',
  /**
   * A forum's topic list changed (TDLib updateForumTopicInfo / updateForumTopic):
   * a rename, an icon, a pin, a close, unread counters or a deletion. The list
   * re-reads its page instead of patching a row, because TDLib's update carries
   * only part of a topic's state.
   */
  'evt:topics',
  /**
   * The viewer asked the shell to show a message (定位到聊天位置). Main raises the
   * shell window first, then publishes this; the viewer window stays open.
   */
  'evt:locate',
  /** Native Mini App chrome changed; only the `#miniapp` host renderer draws it. */
  'evt:miniappControls',
  /**
   * A Mini App's ⋯ card is being opened again in the layer that is already
   * loaded: its rows, theme and anchor (design doc §9.4.1). Directed at the
   * `#miniappmenu` page, which re-renders instead of reloading.
   */
  'evt:miniappMenu',
  /**
   * 数据与存储 deleted cached files (清理缓存, or 缓存上限 trimming). Every
   * `wx-media://` URL the shell cached may point into a file that no longer
   * exists, so it drops them and lets the visible bubbles download again.
   */
  'evt:mediaCleared',
  'evt:error',
  /**
   * The proxy in force changed by itself — the operating system's proxy appeared,
   * disappeared or started answering again. 网络与代理 and the login modal repaint
   * from it; a manual change answers its own IPC call instead.
   */
  'evt:proxy',
  /**
   * 本地锁 (design doc §9.11.3): the shell is now behind its lock screen, or the
   * PIN was accepted. Global — a lock covers every window of this installation,
   * not one account's stream.
   */
  'evt:lock',
  /**
   * 多账号: the account list changed in a way the switcher draws — an account was
   * added, removed, logged out, activated, or its unread total moved. The shell
   * repaints the switcher from it; no other channel carries account metadata.
   */
  'evt:accounts',
] as const

export type EventChannel = (typeof eventChannels)[number]

/**
 * The channels that belong to one account. Everything else describes the app as a
 * whole (theme, proxy, the Mini App window's chrome) and is addressed to every
 * window.
 */
export const accountScopedEvents = [
  'evt:auth',
  'evt:boot',
  'evt:connection',
  'evt:chats',
  'evt:messages',
  'evt:avatars',
  'evt:status',
  'evt:typing',
  'evt:file',
  'evt:stickerSets',
  'evt:topics',
] as const

export type AccountScopedEventChannel = (typeof accountScopedEvents)[number]
/** An event channel that is delivered to every window. */
export type GlobalEventChannel = Exclude<EventChannel, AccountScopedEventChannel>

export function isAccountScoped(channel: EventChannel): channel is AccountScopedEventChannel {
  return (accountScopedEvents as readonly EventChannel[]).includes(channel)
}

export const eventSchemas = {
  'evt:auth': accountEnvelope(authStateSchema),
  'evt:boot': accountEnvelope(bootStateSchema),
  'evt:connection': accountEnvelope(connectionStateSchema),
  'evt:theme': globalEnvelope(z.object({ theme: z.enum(['light', 'dark']) })),
  'evt:settings': globalEnvelope(
    z.object({ sendKey: sendKeySchema, messageTextSize: messageTextSizeSchema }),
  ),
  'evt:chats': accountEnvelope(z.object({ ops: z.array(chatOpSchema) })),
  'evt:messages': accountEnvelope(
    z.object({ chatId: z.number().int(), ops: z.array(messageOpSchema) }),
  ),
  'evt:avatars': accountEnvelope(z.object({ avatars: z.array(userAvatarSchema) })),
  'evt:status': accountEnvelope(
    z.object({ userId: z.number().int(), status: peerStatusSchema }),
  ),
  'evt:typing': accountEnvelope(
    z.object({
      chatId: z.number().int(),
      userId: z.number().int(),
      action: z.string(),
      until: z.number(),
    }),
  ),
  'evt:file': accountEnvelope(
    z.object({
      fileId: z.number().int(),
      downloaded: z.number(),
      total: z.number(),
      /** Set once the file is fully local; a `wx-media://` URL for the renderer. */
      url: z.string().optional(),
      /** Bytes are going up rather than down (media being sent). */
      uploading: z.boolean().optional(),
      completed: z.boolean().optional(),
    }),
  ),
  'evt:stickerSets': accountEnvelope(z.object({})),
  /**
   * 话题 (design doc §9.12). `ops` are whole rows a write returned (a topic read);
   * with no `ops` the update is a half object and the list re-reads its page.
   */
  'evt:topics': accountEnvelope(
    z.object({
      chatId: z.number().int(),
      ops: z.array(topicOpSchema).optional(),
    }),
  ),
  'evt:mediaCleared': globalEnvelope(z.object({})),
  'evt:locate': globalEnvelope(
    z.object({
      chatId: z.number().int(),
      messageId: z.number().int(),
      /** 话题 (design doc §9.12): a hit inside a forum opens that topic first. */
      topicId: z.number().int().positive().optional(),
    }),
  ),
  'evt:miniappControls': globalEnvelope(miniAppControlsSchema),
  'evt:miniappMenu': globalEnvelope(miniAppMenuSchema),
  'evt:error': globalEnvelope(appErrorSchema),
  'evt:proxy': globalEnvelope(proxyStateSchema),
  'evt:lock': globalEnvelope(z.object({ locked: z.boolean() })),
  'evt:accounts': globalEnvelope(z.object({ accounts: accountListSchema })),
} satisfies Record<EventChannel, z.ZodType>

export type EventEnvelope<C extends EventChannel> = z.output<(typeof eventSchemas)[C]>
export type EventPayload<C extends EventChannel> = EventEnvelope<C>['payload']
