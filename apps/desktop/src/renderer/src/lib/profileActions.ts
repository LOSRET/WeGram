import type { UserProfile } from '@wegram/protocol'

/**
 * Which profile actions are legal for one person, independent of the modal's JSX.
 *
 * The card shows a Telegram-style action list, but its labels come from what this
 * client can actually do. TDLib's `can_be_reported` is a bot-only answer, a bot is
 * never in the address book, and `setUserNote` needs an existing contact (or an
 * already-present note). Keeping those rules here lets the bottom list and the
 * 更多 menu agree without duplicating conditionals.
 */
export type ProfileLike = Pick<
  UserProfile,
  'bot' | 'canBeReported' | 'isContact' | 'note' | 'username'
>

export interface ProfileCapabilities {
  /** May open the inline 备注 editor. */
  editNote: boolean
  /** May add this person to the address book. */
  addContact: boolean
  /** May remove this person from the address book. */
  deleteContact: boolean
  /** May block / unblock the person (the returned state picks the wording). */
  block: boolean
  /** May open the report window (TDLib allows bots only). */
  report: boolean
  /** May copy the @username to the clipboard. */
  copyUsername: boolean
}

export function profileCapabilities(profile: ProfileLike): ProfileCapabilities {
  if (profile.bot !== undefined) {
    return {
      editNote: false,
      addContact: false,
      deleteContact: false,
      block: true,
      report: profile.canBeReported,
      copyUsername: Boolean(profile.username),
    }
  }
  return {
    editNote: profile.isContact || Boolean(profile.note),
    addContact: !profile.isContact,
    deleteContact: profile.isContact,
    block: true,
    report: profile.canBeReported,
    copyUsername: Boolean(profile.username),
  }
}
