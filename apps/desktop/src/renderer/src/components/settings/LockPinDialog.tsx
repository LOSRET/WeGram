import type { LockState } from '@wegram/protocol'
import type { FormEvent } from 'react'
import { useState } from 'react'

import { Modal } from '@renderer/components/Modal'
import { errorMessage, invoke } from '@renderer/lib/ipc'

export type LockPinMode = 'enable' | 'change' | 'disable'

/**
 * 本地锁's PIN sheet (design doc §9.11.3): 开启, 修改密码 and 关闭.
 *
 * All three are one `lock:set` call with different arguments, because they share
 * the validation main performs (a disable and a change both need the current PIN).
 * The PIN never leaves this sheet: main stores a scrypt hash and only answers the
 * lock's state.
 */
export function LockPinDialog({
  mode,
  onDone,
  onClose,
}: {
  mode: LockPinMode
  onDone: (next: LockState) => void
  onClose: () => void
}) {
  const [current, setCurrent] = useState('')
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const needsNew = mode !== 'disable'
  const title =
    mode === 'enable' ? '开启本地锁' : mode === 'change' ? '修改本地锁密码' : '关闭本地锁'

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (busy) return
    if (mode !== 'enable' && current === '') {
      setError('请输入当前密码')
      return
    }
    if (needsNew) {
      if (!/^\d{4,8}$/.test(pin)) {
        setError('密码需为 4–8 位数字')
        return
      }
      if (pin !== confirm) {
        setError('两次输入的密码不一致')
        return
      }
    }
    setBusy(true)
    setError(null)
    try {
      const next =
        mode === 'disable'
          ? await invoke('lock:set', { enabled: false, currentPin: current })
          : mode === 'change'
            ? await invoke('lock:set', {
                enabled: true,
                currentPin: current,
                pin,
              })
            : await invoke('lock:set', { enabled: true, pin })
      onDone(next)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <Modal
      as="form"
      className="wx-modal--small wx-info-dialog"
      label={title}
      onClose={onClose}
      onSubmit={(event) => void submit(event)}
    >
      <div className="wx-dialog__title">{title}</div>
      {mode !== 'enable' ? (
        <input
          className="wx-input"
          type="password"
          inputMode="numeric"
          maxLength={8}
          autoFocus
          autoComplete="current-password"
          placeholder="当前密码"
          value={current}
          onChange={(event) => setCurrent(event.target.value.replace(/\D/g, ''))}
        />
      ) : null}
      {needsNew ? (
        <>
          <input
            className="wx-input"
            type="password"
            inputMode="numeric"
            maxLength={8}
            autoFocus={mode === 'enable'}
            autoComplete="new-password"
            placeholder="4–8 位数字密码"
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
          />
          <input
            className="wx-input"
            type="password"
            inputMode="numeric"
            maxLength={8}
            autoComplete="new-password"
            placeholder="再输一次"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value.replace(/\D/g, ''))}
          />
        </>
      ) : null}
      {error ? <div className="wx-info-dialog__error">{error}</div> : null}
      <div className="wx-dialog__actions">
        <button type="button" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="wx-dialog__confirm" disabled={busy}>
          {busy ? '保存中…' : mode === 'disable' ? '关闭' : '保存'}
        </button>
      </div>
    </Modal>
  )
}
