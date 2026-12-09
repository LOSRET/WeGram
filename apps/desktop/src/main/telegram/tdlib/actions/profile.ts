import type { ProfileWrite } from '@wegram/protocol'

import type { TdObject } from '../client'
import type { ActionDeps } from './deps'

/**
 * 编辑资料 (design doc §9.11.3): this account's own name, username and bio.
 *
 * TDLib has no "update profile" call — `setName`, `setUsername` and `setBio` are
 * three writes with their own validation, and an account may legitimately be
 * refused one of them (a username taken by somebody else) while the name is fine.
 * The adapter therefore writes only what changed and re-reads the result: the
 * panel paints TDLib's answer, never the form.
 */

/** TDLib's bio text (a formatted text with entities; we only need its words). */
export async function readSelfBio(deps: ActionDeps): Promise<string> {
  const me = (await deps.invoke({ _: 'getMe' })) as TdObject
  const full = (await deps.invoke({ _: 'getUserFullInfo', user_id: me.id })) as TdObject
  return typeof full?.bio?.text === 'string' ? full.bio.text : ''
}

/**
 * Writes the three fields that differ from `current`, in the order the official
 * client uses (name, username, bio): a refused username leaves a renamed account
 * instead of a half-written one, and the caller reports the refusal.
 */
export async function writeSelfProfile(
  deps: ActionDeps,
  input: ProfileWrite,
  current: { firstName: string; lastName: string; username: string; bio: string },
): Promise<void> {
  if (input.firstName !== current.firstName || input.lastName !== current.lastName) {
    await deps.invoke({
      _: 'setName',
      first_name: input.firstName,
      last_name: input.lastName,
    })
  }
  if (input.username !== current.username) {
    await deps.invoke({ _: 'setUsername', username: input.username })
  }
  if (input.bio !== current.bio) {
    await deps.invoke({ _: 'setBio', bio: input.bio })
  }
}

/**
 * 更换头像: TDLib's `inputChatPhotoStatic` takes a local file and does the
 * resizing and encoding itself, so main hands it the picked picture unchanged.
 * The new photo arrives as an ordinary update; the adapter re-reads `getMe` and
 * asks its avatar cache for the new picture.
 */
export async function setSelfProfilePhoto(deps: ActionDeps, filePath: string): Promise<void> {
  await deps.invoke({
    _: 'setProfilePhoto',
    photo: {
      _: 'inputChatPhotoStatic',
      photo: { _: 'inputFileLocal', path: filePath },
    },
  })
}
