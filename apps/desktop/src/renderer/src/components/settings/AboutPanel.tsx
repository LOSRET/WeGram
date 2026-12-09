import type { AppInfo, UpdateCheck } from '@wegram/protocol'
import { useEffect, useState } from 'react'

import { errorMessage, invoke } from '@renderer/lib/ipc'

import { SettingsGroup } from './SettingsGroup'
import { SettingsRow } from './SettingsRow'

/** Release notes are the maintainer's Markdown; the panel shows a readable prefix. */
function notesPreview(notes: string | null): string | undefined {
  if (!notes) return undefined
  const flat = notes.replace(/\r/g, '').split('\n').filter(Boolean).slice(0, 4).join(' · ')
  if (!flat) return undefined
  return flat.length > 220 ? `${flat.slice(0, 220)}…` : flat
}

/**
 * 关于: version, the protocol layer, 检查更新 and the non-official disclaimer
 * (§9.11.3).
 *
 * 检查更新 reads the latest GitHub release and compares it with this build; it
 * never downloads or installs anything. The release page opens in the browser, so
 * the app needs no updater and no second copy of the installer.
 */
export function AboutPanel() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [check, setCheck] = useState<UpdateCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void invoke('app:info')
      .then((next) => {
        if (!cancelled) setInfo(next)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const runCheck = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      setCheck(await invoke('update:check'))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const summary =
    check === null
      ? undefined
      : check.available
        ? `发现新版本 v${check.latestVersion ?? ''}`
        : check.latestVersion
          ? `已是最新（v${check.latestVersion}）`
          : '还没有发布正式版本'
  const notes = notesPreview(check?.notes ?? null)

  return (
    <>
      <SettingsGroup title="关于 WeGram">
        <SettingsRow label="版本">{info ? `v${info.appVersion}` : '…'}</SettingsRow>
        <SettingsRow label="协议层">
          {info ? (info.adapter === 'mock' ? 'Mock 适配器（开发）' : 'TDLib') : '…'}
        </SettingsRow>
        <SettingsRow label="检查更新" description={summary}>
          <button
            type="button"
            className="wx-set-button"
            disabled={busy}
            onClick={() => void runCheck()}
          >
            {busy ? '检查中…' : '检查更新'}
          </button>
        </SettingsRow>
        {check?.available ? (
          <SettingsRow label="打开发布页" description={notes}>
            <button
              type="button"
              className="wx-set-button"
              onClick={() => void invoke('update:open')}
            >
              打开发布页
            </button>
          </SettingsRow>
        ) : null}
        <SettingsRow label="开源组件" description="qrcode · lottie-web · TDLib · Electron">
          <span className="wx-set-muted">MIT / Apache-2.0</span>
        </SettingsRow>
      </SettingsGroup>

      {error ? <div className="wx-set-error">{error}</div> : null}

      <p className="wx-set-disclaimer">
        WeGram 是非官方的 Telegram 桌面客户端，与 Telegram Messenger LLP 无隶属关系。所有聊天数据由
        Telegram 服务端提供，本应用不收集、不上传任何内容。
      </p>
    </>
  )
}
