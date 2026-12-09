import { z } from 'zod'

/**
 * The sticker domain of the IPC contract: the three formats the renderer draws,
 * one sticker from a set, a set itself, and a custom emoji's artwork.
 *
 * Split out of `dto.ts` when the custom-emoji channel pushed that file to its
 * size budget. `MessageMedia` stays in `dto.ts` — a message's media is part
 * of the message domain — and imports `stickerFormatSchema` from here.
 */

/** The three sticker formats the client renders (design doc §9.4). */
export const stickerFormatSchema = z.enum(['webp', 'tgs', 'webm'])
export type StickerFormat = z.infer<typeof stickerFormatSchema>

/** One sticker from a set (design doc §9.4: WebP / TGS / WebM). */
export const stickerSchema = z.object({
  fileId: z.number().int(),
  format: stickerFormatSchema,
  emoji: z.string().optional(),
  width: z.number().int().optional(),
  height: z.number().int().optional(),
  /** Static WebP/JPEG preview, used for grids so animations stay cheap. */
  thumbFileId: z.number().int().optional(),
  /** Format of `thumbFileId`; see `MessageMedia.stickerThumbFormat`. */
  thumbFormat: stickerFormatSchema.optional(),
})
export type Sticker = z.infer<typeof stickerSchema>

export const stickerSetSummarySchema = z.object({
  /** TDLib ids are int64, so they cross IPC as strings. */
  id: z.string(),
  title: z.string(),
  /**
   * The tab's picture: the set's own cover when TDLib has one, else its first
   * sticker (the installed list ships `covers`). Absent only when neither exists,
   * and then the picker shows two characters of the title instead.
   */
  thumbnail: stickerSchema.optional(),
})
export type StickerSetSummary = z.infer<typeof stickerSetSummarySchema>

export const stickerSetSchema = stickerSetSummarySchema.extend({
  /**
   * The set's short name, i.e. the `t.me/addstickers/<name>` share link. TDLib
   * answers an empty string for a set that has none, which the adapter leaves off.
   */
  name: z.string().optional(),
  /** TDLib's `is_installed`: the set sits in this account's 表情 panel. */
  isInstalled: z.boolean(),
  /**
   * TDLib's `is_archived`: still installed but filed away, so it leaves the
   * panel's tab strip until it is unarchived.
   */
  isArchived: z.boolean(),
  stickers: z.array(stickerSchema),
})
export type StickerSet = z.infer<typeof stickerSetSchema>

/**
 * One row of 贴纸管理 (设置 → 数据与存储): a set this account has installed.
 *
 * `stickerSetSummarySchema` is the 表情 panel's tab (id + title + cover) and stays
 * that small because the picker asks once per set; this row adds what a management
 * list needs — the sticker count and whether the set is installed or archived —
 * without dragging the set's contents across IPC.
 */
export const installedStickerSetSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** TDLib's `size`: how many stickers the set holds. */
  size: z.number().int().nonnegative(),
  installed: z.boolean(),
  archived: z.boolean(),
  thumbnail: stickerSchema.optional(),
})
export type InstalledStickerSet = z.infer<typeof installedStickerSetSchema>

/**
 * One custom emoji's artwork, keyed by the id a `customEmoji` text entity carries.
 *
 * Telegram Premium's inline emoji are stickers rather than characters: the message
 * text keeps the base glyph (fallback, 复制, chat-list previews) and the entity
 * points at the art. TDLib answers `getCustomEmojiStickers` in arbitrary order and
 * only for the ids it knows, so every result carries its own id.
 */
export const customEmojiStickerSchema = z.object({
  /** TDLib int64 → string; see `MessageEntity.customEmojiId`. */
  customEmojiId: z.string(),
  sticker: stickerSchema,
})
export type CustomEmojiSticker = z.infer<typeof customEmojiStickerSchema>
