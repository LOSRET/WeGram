import { z } from 'zod'

/**
 * 隐私与安全: the six privacy rules 设置 shows (design doc §9.11.3).
 *
 * TDLib stores each rule as an ordered list of allow/restrict rules
 * (`userPrivacySettingRules`). The settings panel only offers the three presets
 * the official client's simple mode offers — 所有人 / 联系人 / 没有人 — and paints
 * anything else (a rule set with named exceptions) as 自定义 without rewriting it
 * behind the reader's back.
 */

export const privacyItemSchema = z.enum([
  'phoneNumber',
  'lastSeen',
  'profilePhoto',
  'forwardLink',
  'chatInvites',
  'voiceMessages',
])
export type PrivacyItem = z.infer<typeof privacyItemSchema>

export const privacyPresetSchema = z.enum(['everyone', 'contacts', 'nobody', 'custom'])
export type PrivacyPreset = z.infer<typeof privacyPresetSchema>

/** The three presets a write can name; 自定义 is only ever an answer. */
export const privacyPresetWriteSchema = z.enum(['everyone', 'contacts', 'nobody'])
export type PrivacyPresetWrite = z.infer<typeof privacyPresetWriteSchema>

/**
 * What `privacy:get` answers. One field per row, in the panel's order; an
 * explicit object (rather than a record) keeps the contract readable and makes a
 * forgotten item a compile error in the adapter.
 */
export const privacyStateSchema = z.object({
  phoneNumber: privacyPresetSchema,
  lastSeen: privacyPresetSchema,
  profilePhoto: privacyPresetSchema,
  forwardLink: privacyPresetSchema,
  chatInvites: privacyPresetSchema,
  voiceMessages: privacyPresetSchema,
})
export type PrivacyState = z.infer<typeof privacyStateSchema>

/**
 * The 隐私 channels, in their own table like `notification.ts`.
 *
 * `privacy:set` writes one preset and answers what TDLib stored for that item:
 * the server normalises rules, so the panel paints the answer instead of its
 * guess. A 自定义 rule set is never sent — the panel offers no fourth option.
 */
export const privacyInvokeChannels = ['privacy:get', 'privacy:set'] as const

export const privacyInvokeSchemas = {
  'privacy:get': { request: z.void(), response: privacyStateSchema },
  'privacy:set': {
    request: z.object({ item: privacyItemSchema, preset: privacyPresetWriteSchema }),
    response: z.object({ preset: privacyPresetSchema }),
  },
}
