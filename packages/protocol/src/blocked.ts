import { z } from 'zod'

/**
 * 黑名单 (design doc §9.11.3): the senders this account has blocked.
 *
 * TDLib keeps the list per block list (`blockListMain` is the only one 设置
 * shows) and answers message senders — a person or a chat — rather than users, so
 * a blocked channel is a first-class row. Titles and photos come mapped from the
 * adapter, exactly like a chat row.
 */

export const blockedSenderKindSchema = z.enum(['user', 'chat'])
export type BlockedSenderKind = z.infer<typeof blockedSenderKindSchema>

export const blockedSenderSchema = z.object({
  kind: blockedSenderKindSchema,
  id: z.number().int(),
  title: z.string(),
  /** A person's @username, when TDLib knows one. */
  username: z.string().optional(),
  /** The second line: `@username`, or 群组 / 频道 for a chat. */
  subtitle: z.string().optional(),
})
export type BlockedSender = z.infer<typeof blockedSenderSchema>

export const blockedListSchema = z.object({
  senders: z.array(blockedSenderSchema),
  /** TDLib's `total_count`; a page can be shorter than the list. */
  total: z.number().int().nonnegative(),
})
export type BlockedList = z.infer<typeof blockedListSchema>

/**
 * `blocked:remove` takes the sender the panel drew, not a user id: a blocked
 * channel is removed from the same list as a person. Unblocking is the same
 * TDLib call as blocking with a null list, and the panel re-reads the page.
 */
export const blockedInvokeChannels = ['blocked:list', 'blocked:remove'] as const

export const blockedInvokeSchemas = {
  'blocked:list': {
    request: z.object({
      offset: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().max(100).optional(),
    }),
    response: blockedListSchema,
  },
  'blocked:remove': {
    request: z.object({ kind: blockedSenderKindSchema, id: z.number().int() }),
    response: z.void(),
  },
}
