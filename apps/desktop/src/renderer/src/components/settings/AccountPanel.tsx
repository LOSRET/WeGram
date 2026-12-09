import type {
  PasswordState,
  Self,
  SelfProfile,
  SessionDevice,
  SessionsState,
} from '@wegram/protocol'
import { useCallback, useEffect, useState } from 'react'

import { Avatar } from '@renderer/components/Avatar'
import { ConfirmDialog } from '@renderer/components/ConfirmDialog'
import { sessionMeta } from '@renderer/lib/sessionInfo'
import { errorMessage, invoke } from '@renderer/lib/ipc'

import { ProfileEditDialog } from './ProfileEditDialog'
import { SettingsGroup } from './SettingsGroup'
import { SettingsRow } from './SettingsRow'
import { TwoStepDialog } from './TwoStepDialog'

function displayName(me: Self): string {
  return [me.firstName, me.lastName].filter(Boolean).join(' ') || '未命名'
}

/** What the confirm sheet is asking about; null when it is closed. */
type Confirm =
  { kind: 'session'; session: SessionDevice } | { kind: 'others' } | { kind: 'logout' } | null

/**
 * 账号与安全 (design doc §9.11.3): the reader's identity, 编辑资料, 两步验证, 登录设备
 * and 退出登录.
 *
 * 登录设备 is TDLib's session list; 下线 and 退出所有其他设备 go through a confirm
 * sheet because both sign another device out for real. The profile and the cloud
 * password live in their own sheets (ProfileEditDialog / TwoStepDialog) — this
 * panel only owns the rows and the state they return.
 */
export function AccountPanel() {
  const [me, setMe] = useState<Self | null>(null)
  const [profile, setProfile] = useState<SelfProfile | null>(null)
  const [password, setPassword] = useState<PasswordState | null>(null)
  const [editingProfile, setEditingProfile] = useState(false)
  const [editingPassword, setEditingPassword] = useState(false)
  const [sessions, setSessions] = useState<SessionsState | null>(null)
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void invoke('auth:me')
      .then((next) => {
        if (!cancelled) setMe(next)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    void invoke('profile:get')
      .then((next) => {
        if (!cancelled) setProfile(next)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    void invoke('password:get')
      .then((next) => {
        if (!cancelled) setPassword(next)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const loadSessions = useCallback(async (): Promise<void> => {
    const next = await invoke('sessions:list')
    setSessions(next)
  }, [])

  useEffect(() => {
    let cancelled = false
    void invoke('sessions:list')
      .then((next) => {
        if (!cancelled) setSessions(next)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const logout = async (): Promise<void> => {
    try {
      await invoke('auth:logout')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const runConfirm = async (): Promise<void> => {
    const action = confirm
    if (!action) return
    setConfirm(null)

    if (action.kind === 'logout') {
      setBusy('logout')
      await logout()
      setBusy(null)
      return
    }

    const key = action.kind === 'session' ? action.session.id : 'others'
    setBusy(key)
    setError(null)
    try {
      if (action.kind === 'session') {
        await invoke('sessions:terminate', { id: action.session.id })
      } else {
        await invoke('sessions:terminateOthers')
      }
      await loadSessions()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(null)
    }
  }

  const others = sessions?.sessions.filter((session) => !session.current) ?? []
  const profileName = profile
    ? [profile.firstName, profile.lastName].filter(Boolean).join(' ') || '未命名'
    : me
      ? displayName(me)
      : '…'

  return (
    <>
      <SettingsGroup title="账号">
        <div className="wx-set-profile">
          {me ? (
            <Avatar
              url={profile?.avatarUrl ?? me.avatarUrl}
              name={profileName}
              colorId={me.id}
              className="wx-set-profile__avatar"
            />
          ) : (
            <span className="wx-set-profile__avatar" />
          )}
          <span className="wx-set-profile__text">
            <span className="wx-set-profile__name">{me ? profileName : '…'}</span>
            <span className="wx-set-profile__handle">
              {profile
                ? profile.username
                  ? `@${profile.username}`
                  : '未设置 Telegram 号'
                : me?.username
                  ? `@${me.username}`
                  : '未设置 Telegram 号'}
            </span>
          </span>
        </div>
        <SettingsRow label="编辑资料">
          <button
            type="button"
            className="wx-set-button"
            disabled={profile === null}
            onClick={() => setEditingProfile(true)}
          >
            编辑
          </button>
        </SettingsRow>
        <SettingsRow label="两步验证">
          <button
            type="button"
            className="wx-set-button"
            disabled={password === null}
            onClick={() => setEditingPassword(true)}
          >
            {password?.hasPassword ? '管理' : '设置'}
          </button>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="登录设备">
        {sessions === null ? <p className="wx-set-muted">正在读取登录设备…</p> : null}
        {sessions?.sessions.map((session) => (
          <SettingsRow key={session.id} label={session.name} description={sessionMeta(session)}>
            {session.current ? (
              <span className="wx-set-muted">当前设备</span>
            ) : (
              <button
                type="button"
                className="wx-set-button"
                disabled={busy !== null}
                onClick={() => setConfirm({ kind: 'session', session })}
              >
                {busy === session.id ? '下线中…' : '下线'}
              </button>
            )}
          </SettingsRow>
        ))}
        {others.length > 0 ? (
          <SettingsRow label="退出所有其他设备">
            <button
              type="button"
              className="wx-set-button wx-set-button--danger"
              disabled={busy !== null}
              onClick={() => setConfirm({ kind: 'others' })}
            >
              {busy === 'others' ? '退出中…' : '退出'}
            </button>
          </SettingsRow>
        ) : null}
      </SettingsGroup>

      <SettingsGroup title="登录">
        <SettingsRow label="退出登录">
          <button
            className="wx-set-button wx-set-button--danger"
            disabled={busy === 'logout'}
            onClick={() => setConfirm({ kind: 'logout' })}
          >
            退出登录
          </button>
        </SettingsRow>
      </SettingsGroup>

      {error ? <div className="wx-set-error">{error}</div> : null}

      {confirm ? (
        <ConfirmDialog
          title={
            confirm.kind === 'logout'
              ? '退出登录'
              : confirm.kind === 'others'
                ? '退出所有其他设备'
                : `下线 ${confirm.session.name}？`
          }
          confirmLabel={confirm.kind === 'logout' ? '退出登录' : '下线'}
          danger
          onConfirm={() => void runConfirm()}
          onCancel={() => setConfirm(null)}
        />
      ) : null}

      {editingProfile && profile && me ? (
        <ProfileEditDialog
          profile={profile}
          colorId={me.id}
          onSaved={setProfile}
          onClose={() => setEditingProfile(false)}
        />
      ) : null}
      {editingPassword && password ? (
        <TwoStepDialog
          state={password}
          onChanged={setPassword}
          onClose={() => setEditingPassword(false)}
        />
      ) : null}
    </>
  )
}
