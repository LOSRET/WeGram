import { AppError } from '@wegram/protocol'
import type {
  BlockedList,
  BlockedSender,
  BlockedSenderKind,
  PrivacyItem,
  PrivacyPreset,
  PasswordState,
  PrivacyPresetWrite,
  PrivacyState,
} from '@wegram/protocol'

import type { TdObject } from '../client'
import { asArray } from '../json'
import { privacyPresetOf, privacyRulesFor } from '../map/security'
import { contactName } from '../map/user'
import { fetchChatSummary } from './chats'
import type { ActionDeps } from './deps'

/**
 * 隐私与安全 (design doc §9.11.3): the six rules the panel draws and the block
 * list.
 *
 * TDLib identifies a rule by a `userPrivacySetting*` object and stores an ordered
 * rule list per setting, so each row is one read and one write of its own — a
 * write never touches a setting the reader did not open.
 */

const PRIVACY_SETTINGS: Record<PrivacyItem, string> = {
  phoneNumber: 'userPrivacySettingShowPhoneNumber',
  lastSeen: 'userPrivacySettingShowStatus',
  profilePhoto: 'userPrivacySettingShowProfilePhoto',
  forwardLink: 'userPrivacySettingShowLinkInForwardedMessages',
  chatInvites: 'userPrivacySettingAllowChatInvites',
  voiceMessages: 'userPrivacySettingAllowPrivateVoiceAndVideoNoteMessages',
}

async function readPrivacyItem(deps: ActionDeps, item: PrivacyItem): Promise<PrivacyPreset> {
  const answer = (await deps.invoke({
    _: 'getUserPrivacySettingRules',
    setting: { _: PRIVACY_SETTINGS[item] },
  })) as TdObject | undefined
  return privacyPresetOf(answer?.rules)
}

/** All six rows, read together so the panel paints one consistent state. */
export async function privacyState(deps: ActionDeps): Promise<PrivacyState> {
  const [phoneNumber, lastSeen, profilePhoto, forwardLink, chatInvites, voiceMessages] =
    await Promise.all([
      readPrivacyItem(deps, 'phoneNumber'),
      readPrivacyItem(deps, 'lastSeen'),
      readPrivacyItem(deps, 'profilePhoto'),
      readPrivacyItem(deps, 'forwardLink'),
      readPrivacyItem(deps, 'chatInvites'),
      readPrivacyItem(deps, 'voiceMessages'),
    ])
  return { phoneNumber, lastSeen, profilePhoto, forwardLink, chatInvites, voiceMessages }
}

/**
 * Writes one preset and re-reads that setting: TDLib normalises the rule list, so
 * the answer — not the request — is what the panel paints.
 */
export async function setPrivacy(
  deps: ActionDeps,
  item: PrivacyItem,
  preset: PrivacyPresetWrite,
): Promise<PrivacyPreset> {
  await deps.invoke({
    _: 'setUserPrivacySettingRules',
    setting: { _: PRIVACY_SETTINGS[item] },
    rules: privacyRulesFor(preset),
  })
  return readPrivacyItem(deps, item)
}

/**
 * 黑名单: one page of `getBlockedMessageSenders` (`blockListMain`).
 *
 * A sender is a person or a chat. A row TDLib can no longer resolve still appears
 * with a neutral title — dropping it would leave a blocked sender the reader can
 * never unblock.
 */
export async function blockedSenders(
  deps: ActionDeps,
  input: { offset?: number; limit?: number },
): Promise<BlockedList> {
  const answer = (await deps.invoke({
    _: 'getBlockedMessageSenders',
    block_list: { _: 'blockListMain' },
    offset: input.offset ?? 0,
    limit: input.limit ?? 50,
  })) as TdObject | undefined
  const senders = asArray<TdObject>(answer?.senders)
  const rows = await Promise.all(
    senders.map(async (sender): Promise<BlockedSender | null> => {
      if (sender._ === 'messageSenderUser') {
        const id = Number(sender.user_id)
        if (!Number.isFinite(id)) return null
        try {
          const user = (await deps.invoke({ _: 'getUser', user_id: id })) as TdObject
          const username: string | undefined = user.usernames?.active_usernames?.[0]
          return {
            kind: 'user',
            id,
            title: contactName(user),
            ...(username ? { username } : {}),
            ...(username ? { subtitle: `@${username}` } : {}),
          }
        } catch {
          return { kind: 'user', id, title: `用户 ${id}` }
        }
      }
      if (sender._ === 'messageSenderChat') {
        const id = Number(sender.chat_id)
        if (!Number.isFinite(id)) return null
        try {
          const summary = await fetchChatSummary(deps, id)
          return {
            kind: 'chat',
            id,
            title: summary.title,
            subtitle: summary.kind === 'channel' ? '频道' : '群组',
          }
        } catch {
          return { kind: 'chat', id, title: `会话 ${id}`, subtitle: '会话' }
        }
      }
      return null
    }),
  )

  const total = Number(answer?.total_count)
  return {
    senders: rows.filter((row): row is BlockedSender => row !== null),
    total: Number.isFinite(total) && total >= 0 ? Math.floor(total) : rows.length,
  }
}

/**
 * 两步验证 (design doc §9.11.3): TDLib's password state, mapped to what a panel may
 * paint. The hint is the account's own words; the password never leaves TDLib.
 */
export async function passwordState(deps: ActionDeps): Promise<PasswordState> {
  const state = (await deps.invoke({ _: 'getPasswordState' })) as TdObject
  const pending = Number(state.pending_reset_date)
  return {
    hasPassword: state.has_password === true,
    hint: typeof state.password_hint === 'string' ? state.password_hint : '',
    hasRecoveryEmail: state.has_recovery_email_address === true,
    pendingResetDate: Number.isFinite(pending) && pending > 0 ? Math.floor(pending) : 0,
  }
}

/**
 * 设置 / 修改 / 关闭 两步验证. TDLib's `setPassword` is one method for all three:
 * an empty `new_password` removes the password, and a change needs the old one.
 * A wrong password comes back as TDLib's PASSWORD_HASH_INVALID, which is the one
 * failure the panel must phrase as 「当前密码不正确」 rather than as a protocol dump.
 */
export async function setPassword(
  deps: ActionDeps,
  input: { currentPassword?: string; newPassword: string; hint?: string },
): Promise<PasswordState> {
  try {
    await deps.invoke({
      _: 'setPassword',
      old_password: input.currentPassword ?? '',
      new_password: input.newPassword,
      new_hint: input.hint ?? '',
      // The recovery email is not part of this batch: changing it needs a
      // confirmation code, and TDLib applies nothing until that code arrives.
      set_recovery_email_address: false,
      new_recovery_email_address: '',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/PASSWORD_HASH_INVALID|PASSWORD_IS_EMPTY/i.test(message)) {
      throw new AppError('invalid_payload', '当前密码不正确')
    }
    throw error
  }
  return passwordState(deps)
}

/** 移出黑名单: the same TDLib call as blocking, with a null list. */
export async function unblockSender(
  deps: ActionDeps,
  sender: { kind: BlockedSenderKind; id: number },
): Promise<void> {
  await deps.invoke({
    _: 'setMessageSenderBlockList',
    sender_id:
      sender.kind === 'user'
        ? { _: 'messageSenderUser', user_id: sender.id }
        : { _: 'messageSenderChat', chat_id: sender.id },
    block_list: null,
  })
}
