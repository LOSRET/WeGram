import type { PasswordState } from '@wegram/protocol'
import type { FormEvent } from 'react'
import { useState } from 'react'

import { Modal } from '@renderer/components/Modal'
import { errorMessage, invoke } from '@renderer/lib/ipc'

type Mode = 'set' | 'change' | 'disable'

/**
 * 两步验证 (design doc §9.11.3): TDLib's cloud password, in one sheet.
 *
 * 设置, 修改 and 关闭 are the same TDLib call with different arguments, so they share
 * one form and one submit. The password is write-only: this component sends it and
 * never receives it back — the answer is TDLib's state (set / hint / recovery email).
 */
export function TwoStepDialog({
  state,
  onChanged,
  onClose,
}: {
  state: PasswordState
  onChanged: (next: PasswordState) => void
  onClose: () => void
}) {
  const [mode, setMode] = useState<Mode>(state.hasPassword ? 'change' : 'set')
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [hint, setHint] = useState(state.hint)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (busy) return
    if (mode !== 'set' && current === '') {
      setError('请输入当前密码')
      return
    }
    if (mode !== 'disable') {
      if (next.length < 4) {
        setError('新密码至少 4 位')
        return
      }
      if (next !== confirm) {
        setError('两次输入的新密码不一致')
        return
      }
    }
    setBusy(true)
    setError(null)
    try {
      const answer =
        mode === 'disable'
          ? await invoke('password:set', { currentPassword: current, newPassword: '' })
          : await invoke('password:set', {
              ...(mode === 'change' ? { currentPassword: current } : {}),
              newPassword: next,
              hint,
            })
      onChanged(answer)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <Modal
      as="form"
      className="wx-modal wx-set-dialog"
      label="两步验证"
      onClose={onClose}
      onSubmit={(event) => void submit(event)}
    >
      <div className="wx-dialog__title">两步验证</div>

      {state.hasPassword ? (
        <div className="wx-set-dialog__modes">
          <button
            type="button"
            className={mode === 'change' ? 'is-active' : undefined}
            onClick={() => setMode('change')}
          >
            修改密码
          </button>
          <button
            type="button"
            className={mode === 'disable' ? 'is-active' : undefined}
            onClick={() => setMode('disable')}
          >
            关闭两步验证
          </button>
        </div>
      ) : null}

      {mode !== 'set' ? (
        <label className="wx-set-dialog__field">
          <span className="wx-set-dialog__label">当前密码</span>
          <input
            className="wx-input"
            type="password"
            value={current}
            autoComplete="off"
            autoFocus
            onChange={(event) => setCurrent(event.target.value)}
          />
        </label>
      ) : null}

      {mode !== 'disable' ? (
        <>
          <label className="wx-set-dialog__field">
            <span className="wx-set-dialog__label">新密码</span>
            <input
              className="wx-input"
              type="password"
              value={next}
              autoComplete="new-password"
              onChange={(event) => setNext(event.target.value)}
            />
          </label>
          <label className="wx-set-dialog__field">
            <span className="wx-set-dialog__label">确认新密码</span>
            <input
              className="wx-input"
              type="password"
              value={confirm}
              autoComplete="new-password"
              onChange={(event) => setConfirm(event.target.value)}
            />
          </label>
          <label className="wx-set-dialog__field">
            <span className="wx-set-dialog__label">密码提示（可选）</span>
            <input
              className="wx-input"
              value={hint}
              maxLength={256}
              placeholder="登录时显示的提示，不要写密码本身"
              onChange={(event) => setHint(event.target.value)}
            />
          </label>
        </>
      ) : null}

      {error ? <div className="wx-set-error">{error}</div> : null}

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
