import type { AppSettings, AppSettingsPatch } from '@wegram/protocol'
import { useCallback, useEffect, useRef, useState } from 'react'

import { AccountPanel } from '@renderer/components/settings/AccountPanel'
import { AboutPanel } from '@renderer/components/settings/AboutPanel'
import { GeneralPanel } from '@renderer/components/settings/GeneralPanel'
import { NetworkPanel } from '@renderer/components/settings/NetworkPanel'
import { NotificationPanel } from '@renderer/components/settings/NotificationPanel'
import { PrivacyPanel } from '@renderer/components/settings/PrivacyPanel'
import { ShortcutsPanel } from '@renderer/components/settings/ShortcutsPanel'
import { SettingsNav } from '@renderer/components/settings/SettingsNav'
import type { SettingsSection } from '@renderer/components/settings/SettingsNav'
import { StoragePanel } from '@renderer/components/settings/StoragePanel'
import { useEscapeKey } from '@renderer/lib/useEscapeKey'
import { errorMessage, invoke } from '@renderer/lib/ipc'

type SectionKey =
  | 'account'
  | 'general'
  | 'notifications'
  | 'shortcuts'
  | 'storage'
  | 'network'
  | 'privacy'
  | 'about'

/**
 * The groups that exist, in design doc §9.11.3's order — all eight, with batch C's
 * last rows (编辑资料, 两步验证, 截图, 本地锁, 贴纸管理, 检查更新) in place.
 */
const SECTIONS: readonly (SettingsSection & { key: SectionKey })[] = [
  { key: 'account', label: '账号与安全' },
  { key: 'general', label: '通用' },
  { key: 'notifications', label: '消息通知' },
  { key: 'shortcuts', label: '快捷键' },
  { key: 'storage', label: '数据与存储' },
  { key: 'network', label: '网络与代理' },
  { key: 'privacy', label: '隐私与安全' },
  { key: 'about', label: '关于' },
]

/**
 * 设置, the standalone window (design doc §9.11).
 *
 * It is a second React root and owns no shell state: it fetches what it draws
 * through the settings domain (like the login and 群二维码 windows) and follows the
 * theme through `evt:theme`, so the window that changes the theme is guaranteed to
 * repaint itself too.
 */
export function SettingsWindow() {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [section, setSection] = useState<SectionKey>('account')
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let cancelled = false
    void invoke('settings:get')
      .then((next) => {
        if (cancelled) return
        setSettings(next)
        document.documentElement.dataset['theme'] = next.theme
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(
    () =>
      window.tg.on('evt:theme', (event) => {
        document.documentElement.dataset['theme'] = event.payload.theme
        setSettings((current) => (current ? { ...current, theme: event.payload.theme } : current))
      }),
    [],
  )

  // Esc closes this window only; the shell stays exactly where it is.
  useEscapeKey(() => void invoke('settings:close'), { preventDefault: true })

  /**
   * The fade under the top strip follows the scroller, which is what the client
   * does: at rest the pane shows no fade at all (the first row opens crisp) and it
   * reaches full strength within the first 32 px, so a row leaving the top edge
   * dissolves instead of being cut. This runs on every scroll frame, so it writes
   * one CSS variable instead of setting state — a re-render here would repaint the
   * whole panel while scrolling. (design doc §9.11.2)
   */
  const followScroll = useCallback((): void => {
    const body = bodyRef.current
    const root = rootRef.current
    if (!body || !root) return
    root.style.setProperty('--wx-set-fade', String(Math.min(1, body.scrollTop / 32)))
  }, [])

  // A shorter panel clamps the scroller without firing a scroll event, so re-read the
  // position whenever the pane changes; otherwise the fade can stay lit over a pane
  // that is at its top.
  useEffect(() => {
    followScroll()
  }, [section, followScroll])

  // The writable half only: `canLaunchAtLogin` is an answer from main, never
  // something this window sends back (design doc §9.11.4).
  const patch = useCallback(async (next: AppSettingsPatch): Promise<void> => {
    setSettings((current) => (current ? { ...current, ...next } : current))
    try {
      await invoke('settings:set', { patch: next })
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }, [])

  return (
    <div className="wx-settings" ref={rootRef}>
      {/* The window is frameless: the top 40 px is the grab strip. */}
      <div className="wx-settings__drag" />
      <button
        type="button"
        className="wx-settings__close"
        title="关闭"
        aria-label="关闭"
        onClick={() => void invoke('settings:close')}
      >
        ×
      </button>

      <SettingsNav
        sections={SECTIONS}
        active={section}
        onSelect={(key) => {
          // Only a key from this table may become the active section; the nav's
          // callback carries a plain string because it is generic over its items.
          const next = SECTIONS.find((candidate) => candidate.key === key)
          if (next) setSection(next.key)
        }}
      />

      <div className="wx-settings__body" ref={bodyRef} onScroll={followScroll}>
        {error ? <div className="wx-set-error">{error}</div> : null}
        {section === 'account' ? <AccountPanel /> : null}
        {section === 'general' && settings ? (
          <GeneralPanel settings={settings} onChange={(next) => void patch(next)} />
        ) : null}
        {section === 'notifications' ? <NotificationPanel /> : null}
        {section === 'shortcuts' ? <ShortcutsPanel /> : null}
        {section === 'storage' ? <StoragePanel /> : null}
        {section === 'network' ? <NetworkPanel onError={setError} /> : null}
        {section === 'privacy' ? <PrivacyPanel /> : null}
        {section === 'about' ? <AboutPanel /> : null}
      </div>

      {/* The content column fades out as it leaves the scroller's top edge instead of
          being cut by the window frame (design doc §9.11.2). */}
      <div className="wx-settings__fade" aria-hidden="true" />
    </div>
  )
}
