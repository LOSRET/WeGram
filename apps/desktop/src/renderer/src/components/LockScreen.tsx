import type { FormEvent } from 'react'
import { useEffect, useRef, useState } from 'react'

import { errorMessage, invoke } from '@renderer/lib/ipc'

/**
 * 本地锁's cover (design doc §9.11.3): the account stays loaded behind it, so the
 * reader comes back to the same conversation after unlocking.
 *
 * Esc deliberately does nothing — useEscapeKey is not used here, because closing
 * the cover is what the PIN exists to prevent. The window itself stays open; a
 * second window (设置, the viewer) is closed by main when the lock engages.
 */
export function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (busy || pin.length < 4) return
    setBusy(true)
    setError(null)
    try {
      const next = await invoke('lock:unlock', { pin })
      if (!next.locked) onUnlocked()
    } catch (failure) {
      setError(errorMessage(failure))
      setPin('')
    } finally {
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  return (
    <div className="wx-lock" role="dialog" aria-modal="true" aria-label="WeGram 已锁定">
      <form className="wx-lock__card" onSubmit={(event) => void submit(event)}>
        <div className="wx-lock__brand">WeGram</div>
        <div className="wx-lock__title">已锁定</div>
        <p className="wx-lock__hint">输入本地锁密码继续</p>
        <input
          ref={inputRef}
          className="wx-input wx-lock__input"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          maxLength={8}
          placeholder="4–8 位数字密码"
          value={pin}
          onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
        />
        {error ? <div className="wx-lock__error">{error}</div> : null}
        <button className="wx-lock__button" type="submit" disabled={busy || pin.length < 4}>
          {busy ? '解锁中…' : '解锁'}
        </button>
      </form>
    </div>
  )
}
