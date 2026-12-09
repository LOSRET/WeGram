import type { SelfProfile } from '@wegram/protocol'
import type { FormEvent } from 'react'
import { useState } from 'react'

import { Avatar } from '@renderer/components/Avatar'
import { Modal } from '@renderer/components/Modal'
import { errorMessage, invoke } from '@renderer/lib/ipc'

/**
 * 编辑资料 (design doc §9.11.3): the account's own name, username, bio and photo.
 *
 * TDLib validates each field on its own, so the sheet stays open with TDLib's
 * reason instead of closing on a refused username. The photo is the exception: it
 * is chosen and uploaded the moment 更换头像 is pressed (a cancelled dialog changes
 * nothing), which the hint under the button says.
 */
export function ProfileEditDialog({
  profile,
  colorId,
  onSaved,
  onClose,
}: {
  profile: SelfProfile
  /** The account id seeds the avatar's placeholder colour, like the header's. */
  colorId: number
  /** Every answer is the stored profile, so the panel repaints what TDLib kept. */
  onSaved: (next: SelfProfile) => void
  onClose: () => void
}) {
  const [firstName, setFirstName] = useState(profile.firstName)
  const [lastName, setLastName] = useState(profile.lastName)
  const [username, setUsername] = useState(profile.username)
  const [bio, setBio] = useState(profile.bio)
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl)
  const [busy, setBusy] = useState<'photo' | 'save' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const displayName = [firstName, lastName].filter(Boolean).join(' ') || '未命名'

  const pickPhoto = async (): Promise<void> => {
    setBusy('photo')
    setError(null)
    try {
      const answer = await invoke('profile:pickPhoto')
      if (answer.profile) {
        setAvatarUrl(answer.profile.avatarUrl)
        onSaved(answer.profile)
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(null)
    }
  }

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (busy !== null || firstName.trim() === '') return
    setBusy('save')
    setError(null)
    try {
      const next = await invoke('profile:set', {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        username: username.trim().replace(/^@+/, ''),
        // TDLib refuses line feeds in a bio; a pasted multi-line text becomes one.
        bio: bio.replace(/[\r\n]+/g, ' ').trim(),
      })
      onSaved(next)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(null)
    }
  }

  return (
    <Modal
      as="form"
      className="wx-modal wx-set-dialog"
      label="编辑资料"
      onClose={onClose}
      onSubmit={(event) => void submit(event)}
    >
      <div className="wx-dialog__title">编辑资料</div>

      <div className="wx-set-dialog__avatar">
        <Avatar
          url={avatarUrl}
          name={displayName}
          colorId={colorId}
          className="wx-set-profile__avatar"
        />
        <span className="wx-set-dialog__avatar-text">
          <button
            type="button"
            className="wx-set-button"
            disabled={busy !== null}
            onClick={() => void pickPhoto()}
          >
            {busy === 'photo' ? '上传中…' : '更换头像'}
          </button>
        </span>
      </div>

      <label className="wx-set-dialog__field">
        <span className="wx-set-dialog__label">名字</span>
        <input
          className="wx-input"
          value={firstName}
          maxLength={64}
          autoFocus
          spellCheck={false}
          onChange={(event) => setFirstName(event.target.value)}
        />
      </label>
      <label className="wx-set-dialog__field">
        <span className="wx-set-dialog__label">姓氏</span>
        <input
          className="wx-input"
          value={lastName}
          maxLength={64}
          spellCheck={false}
          onChange={(event) => setLastName(event.target.value)}
        />
      </label>
      <label className="wx-set-dialog__field">
        <span className="wx-set-dialog__label">用户名</span>
        <input
          className="wx-input"
          value={username}
          maxLength={32}
          spellCheck={false}
          placeholder="留空则不显示 @用户名"
          onChange={(event) => setUsername(event.target.value)}
        />
      </label>
      <label className="wx-set-dialog__field">
        <span className="wx-set-dialog__label">简介</span>
        <textarea
          className="wx-input wx-set-dialog__area"
          value={bio}
          maxLength={255}
          rows={3}
          placeholder="介绍一下自己"
          onChange={(event) => setBio(event.target.value)}
        />
      </label>

      {error ? <div className="wx-set-error">{error}</div> : null}

      <div className="wx-dialog__actions">
        <button type="button" onClick={onClose}>
          取消
        </button>
        <button
          type="submit"
          className="wx-dialog__confirm"
          disabled={busy !== null || firstName.trim() === ''}
        >
          {busy === 'save' ? '保存中…' : '保存'}
        </button>
      </div>
    </Modal>
  )
}
