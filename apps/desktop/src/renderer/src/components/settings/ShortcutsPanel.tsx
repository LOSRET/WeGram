import type { ShortcutsState } from '@wegram/protocol'
import { useCallback, useEffect, useState } from 'react'

import { acceleratorFromKey, formatAccelerator } from '@renderer/lib/accelerator'
import { errorMessage, invoke } from '@renderer/lib/ipc'

import { SettingsGroup } from './SettingsGroup'
import { SettingsRow } from './SettingsRow'

/** Which accelerator the next keypress replaces. */
type Capture = 'summon' | 'screenshot'

const ROWS: readonly { kind: Capture; label: string }[] = [
  { kind: 'summon', label: '唤出主窗口' },
  { kind: 'screenshot', label: '截图' },
]

/**
 * 快捷键 (design doc §9.11.3): 唤出主窗口 and 截图, two global accelerators.
 *
 * The capture is a window-level keydown listener in its capture phase: the settings
 * window closes on Esc through useEscapeKey, so the capture has to stop the event
 * before it reaches that listener. Main registers first and only then stores, so a
 * shortcut another program owns comes back as an error and both old keys keep
 * working. 恢复默认 resets the pair in one call.
 */
export function ShortcutsPanel() {
  const [state, setState] = useState<ShortcutsState | null>(null)
  const [capturing, setCapturing] = useState<Capture | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void invoke('shortcuts:get')
      .then((next) => {
        if (!cancelled) setState(next)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const commit = useCallback(async (kind: Capture, accelerator: string): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      // Only the changed key is sent: the other one must keep the value it had,
      // even if this window read it a while ago.
      const next = await invoke(
        'shortcuts:set',
        kind === 'summon' ? { summon: accelerator } : { screenshot: accelerator },
      )
      setState(next)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (!capturing) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setCapturing(null)
        return
      }
      const accelerator = acceleratorFromKey(event)
      // A modifier alone is not a shortcut yet; keep waiting for the real key.
      if (!accelerator) return
      event.preventDefault()
      event.stopPropagation()
      const kind = capturing
      setCapturing(null)
      void commit(kind, accelerator)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [capturing, commit])

  const reset = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      setState(await invoke('shortcuts:reset'))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const value = (kind: Capture): string => {
    const accelerator = state?.[kind]
    return accelerator ? formatAccelerator(accelerator) : '未设置'
  }

  return (
    <>
      <SettingsGroup title="快捷键">
        {ROWS.map(({ kind, label }) => (
          <SettingsRow key={kind} label={label}>
            <button
              type="button"
              className="wx-set-button"
              disabled={busy || state === null}
              onClick={() => setCapturing(kind)}
            >
              {capturing === kind ? '按下快捷键…' : value(kind)}
            </button>
          </SettingsRow>
        ))}
        <SettingsRow label="恢复默认">
          <button
            type="button"
            className="wx-set-button"
            disabled={busy || capturing !== null || state === null}
            onClick={() => void reset()}
          >
            恢复默认
          </button>
        </SettingsRow>
      </SettingsGroup>

      {error ? <div className="wx-set-error">{error}</div> : null}
    </>
  )
}
