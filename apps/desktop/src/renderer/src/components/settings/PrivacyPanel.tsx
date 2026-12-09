import type {
  BlockedList,
  BlockedSender,
  LockAutoMinutes,
  LockState,
  PrivacyItem,
  PrivacyPreset,
  PrivacyPresetWrite,
  PrivacyState,
} from '@wegram/protocol'
import { useCallback, useEffect, useState } from 'react'

import { errorMessage, invoke } from '@renderer/lib/ipc'

import { LockPinDialog } from './LockPinDialog'
import type { LockPinMode } from './LockPinDialog'
import { SettingsGroup } from './SettingsGroup'
import { SettingsRow } from './SettingsRow'
import { SettingsSelect } from './SettingsSelect'

/** The six rows, in the order the design doc lists them. */
const ITEMS: readonly { item: PrivacyItem; label: string }[] = [
  { item: 'phoneNumber', label: '手机号' },
  { item: 'lastSeen', label: '最后上线时间' },
  { item: 'profilePhoto', label: '头像' },
  { item: 'forwardLink', label: '转发消息' },
  { item: 'chatInvites', label: '群组邀请' },
  { item: 'voiceMessages', label: '语音消息' },
]

const PRESET_LABELS: Record<PrivacyPreset, string> = {
  everyone: '所有人',
  contacts: '联系人',
  nobody: '没有人',
  custom: '自定义',
}

const WRITABLE: readonly PrivacyPresetWrite[] = ['everyone', 'contacts', 'nobody']

/** 本地锁's idle choices; the value is the stored minute count as a string. */
const AUTO_LOCK_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '0', label: '不自动锁定' },
  { value: '1', label: '1 分钟' },
  { value: '5', label: '5 分钟' },
  { value: '15', label: '15 分钟' },
  { value: '30', label: '30 分钟' },
]

function isWritable(preset: PrivacyPreset): preset is PrivacyPresetWrite {
  return (WRITABLE as readonly string[]).includes(preset)
}

/**
 * A select's options: the three presets always, plus 自定义 only when that is the
 * value TDLib answered. Offering 自定义 as a choice would promise a fourth state
 * the panel cannot write — picking it is a no-op.
 */
function presetOptions(current: PrivacyPreset): { value: PrivacyPreset; label: string }[] {
  const values: PrivacyPreset[] = [...WRITABLE]
  if (current === 'custom') values.push('custom')
  return values.map((value) => ({ value, label: PRESET_LABELS[value] }))
}

/**
 * 隐私与安全, batch B (design doc §9.11.3): the six privacy rules and 黑名单.
 *
 * The rules belong to the account (a second device shows the same answer), so the
 * panel paints what TDLib answers rather than a local copy. 自定义 is read-only on
 * purpose: a rule set with named exceptions must survive until the reader
 * explicitly picks one of the three presets.
 */
export function PrivacyPanel() {
  const [privacy, setPrivacy] = useState<PrivacyState | null>(null)
  const [blocked, setBlocked] = useState<BlockedList | null>(null)
  const [busy, setBusy] = useState<PrivacyItem | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [lock, setLock] = useState<LockState | null>(null)
  const [lockMode, setLockMode] = useState<LockPinMode | null>(null)
  const [lockBusy, setLockBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void invoke('privacy:get')
      .then((next) => {
        if (!cancelled) setPrivacy(next)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const loadBlocked = useCallback(async (): Promise<BlockedList> => {
    const next = await invoke('blocked:list', { limit: 50 })
    setBlocked(next)
    return next
  }, [])

  useEffect(() => {
    let cancelled = false
    void invoke('lock:get')
      .then((next) => {
        if (!cancelled) setLock(next)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void invoke('blocked:list', { limit: 50 })
      .then((next) => {
        if (!cancelled) setBlocked(next)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const change = async (item: PrivacyItem, preset: PrivacyPreset): Promise<void> => {
    if (!isWritable(preset)) return
    setBusy(item)
    setError(null)
    try {
      const answer = await invoke('privacy:set', { item, preset })
      setPrivacy((current) => (current ? { ...current, [item]: answer.preset } : current))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(null)
    }
  }

  const remove = async (sender: BlockedSender): Promise<void> => {
    const key = `${sender.kind}:${sender.id}`
    setRemoving(key)
    setError(null)
    try {
      await invoke('blocked:remove', { kind: sender.kind, id: sender.id })
      // Re-read the page: TDLib's total and page offset are the server's answer,
      // not a local decrement.
      await loadBlocked()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setRemoving(null)
    }
  }

  const changeAutoLock = async (value: string): Promise<void> => {
    setLockBusy(true)
    setError(null)
    try {
      setLock(
        await invoke('lock:set', {
          enabled: true,
          autoLockMinutes: Number(value) as LockAutoMinutes,
        }),
      )
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setLockBusy(false)
    }
  }

  const lockNow = async (): Promise<void> => {
    setError(null)
    try {
      await invoke('lock:lock')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <>
      <SettingsGroup title="隐私">
        {privacy ? (
          ITEMS.map(({ item, label }) => (
            <SettingsRow key={item} label={label}>
              <SettingsSelect
                label={label}
                value={privacy[item]}
                options={presetOptions(privacy[item])}
                disabled={busy !== null}
                onChange={(next) => void change(item, next)}
              />
            </SettingsRow>
          ))
        ) : (
          <p className="wx-set-muted">正在读取隐私设置…</p>
        )}
      </SettingsGroup>

      <SettingsGroup title="黑名单">
        {blocked === null ? <p className="wx-set-muted">正在读取黑名单…</p> : null}
        {blocked && blocked.senders.length === 0 ? (
          <p className="wx-set-muted">黑名单是空的</p>
        ) : null}
        {blocked?.senders.map((sender) => {
          const key = `${sender.kind}:${sender.id}`
          return (
            <SettingsRow
              key={key}
              label={sender.title}
              description={sender.subtitle}
            >
              <button
                type="button"
                className="wx-set-button"
                disabled={removing !== null}
                onClick={() => void remove(sender)}
              >
                {removing === key ? '移出中…' : '移出'}
              </button>
            </SettingsRow>
          )
        })}
        {blocked && blocked.total > blocked.senders.length ? (
          <p className="wx-set-note">
            共 {blocked.total} 个，只显示前 {blocked.senders.length} 个。
          </p>
        ) : null}
      </SettingsGroup>

      <SettingsGroup title="本地锁">
        <SettingsRow label="本地锁">
          {lock ? (
            <button
              type="button"
              className={`wx-set-button${lock.enabled ? ' wx-set-button--danger' : ''}`}
              disabled={lockBusy}
              onClick={() => setLockMode(lock.enabled ? 'disable' : 'enable')}
            >
              {lock.enabled ? '关闭' : '开启'}
            </button>
          ) : null}
        </SettingsRow>
        {lock?.enabled ? (
          <>
            <SettingsRow label="修改密码">
              <button
                type="button"
                className="wx-set-button"
                disabled={lockBusy}
                onClick={() => setLockMode('change')}
              >
                修改
              </button>
            </SettingsRow>
            <SettingsRow label="自动锁定">
              <SettingsSelect
                label="自动锁定"
                value={String(lock.autoLockMinutes)}
                options={AUTO_LOCK_OPTIONS}
                disabled={lockBusy}
                onChange={(next) => void changeAutoLock(next)}
              />
            </SettingsRow>
            <SettingsRow label="立即锁定">
              <button type="button" className="wx-set-button" onClick={() => void lockNow()}>
                锁定
              </button>
            </SettingsRow>
          </>
        ) : null}
      </SettingsGroup>

      {error ? <div className="wx-set-error">{error}</div> : null}

      {lockMode ? (
        <LockPinDialog
          mode={lockMode}
          onDone={setLock}
          onClose={() => setLockMode(null)}
        />
      ) : null}
    </>
  )
}
