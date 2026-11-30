import { errorMessage, invoke } from '@renderer/lib/ipc'
import { useAppStore } from '@renderer/store/useAppStore'
import { useState } from 'react'

import { Popup } from './ContextMenu'

interface AppMenuProps {
  x: number
  y: number
  onClose: () => void
  onOpenSettings: () => void
}

/**
 * WeChat 4.x only exposes a three-line "settings" button at the bottom of the
 * rail. Theme and sign-out live behind it because the strip has no title bar to
 * hang them on.
 *
 * 多账号 adds the account rows above them: the ticked one is what the shell is
 * showing, a click moves the shell to another account (its client is already
 * running), and 添加账号 opens a login window for a fresh one.
 */
export function AppMenu({ x, y, onClose, onOpenSettings }: AppMenuProps) {
  const theme = useAppStore((state) => state.theme)
  const info = useAppStore((state) => state.info)
  const accounts = useAppStore((state) => state.accounts)
  const activeAccountId = useAppStore((state) => state.activeAccountId)
  const [busy, setBusy] = useState(false)
  /** Rows left behind by an add that never finished (cancelled, or the app quit). */
  const stale = accounts.filter((account) => !account.signedIn && !account.active)

  const toggleTheme = async (): Promise<void> => {
    onClose()
    const store = useAppStore.getState()
    const next = store.theme === 'light' ? 'dark' : 'light'
    store.setTheme(next)
    try {
      await invoke('settings:set', { patch: { theme: next } })
    } catch (error) {
      store.setError(errorMessage(error))
    }
  }

  /**
   * 切换账号 is a pointer move: every account's client stays connected, so the
   * answer carries the new account's authorization snapshot and the refreshed
   * list. The store is reset first — chats, drafts and reading positions belong
   * to the account that was showing — and `activeAccountId` remounts the shell,
   * which fetches the new account's list.
   */
  const switchAccount = async (id: number): Promise<void> => {
    if (id === activeAccountId) {
      onClose()
      return
    }
    setBusy(true)
    try {
      const result = await invoke('accounts:switch', { id })
      useAppStore.getState().switchSession(result.auth, result.accounts)
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
    } finally {
      setBusy(false)
      onClose()
    }
  }

  /**
   * Drops a row whose login never finished. Main refuses the active account and
   * any signed-in one (its TDLib session on disk would be orphaned).
   */
  const removeAccount = async (id: number): Promise<void> => {
    onClose()
    try {
      const next = await invoke('accounts:remove', { id })
      useAppStore.getState().setAccounts(next)
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
    }
  }

  /**
   * 添加账号 opens a login window bound to a fresh account; the shell stays on the
   * account the reader is looking at, and 进入 in that window switches.
   */
  const addAccount = async (): Promise<void> => {
    onClose()
    try {
      await invoke('accounts:add')
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
    }
  }

  /**
   * 退出该账号: another account takes over when there is one, otherwise main
   * closes the shell and shows the login window. Either way the answer (or the
   * missing shell) repaints everything from main's own state.
   */
  const logout = async (): Promise<void> => {
    setBusy(true)
    try {
      if (activeAccountId === null) {
        await invoke('auth:logout')
        useAppStore.getState().reset()
      } else {
        const result = await invoke('accounts:logout', { id: activeAccountId })
        useAppStore.getState().switchSession(result.auth, result.accounts)
      }
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
    } finally {
      setBusy(false)
      onClose()
    }
  }

  return (
    <Popup x={x} y={y} onClose={onClose}>
      {accounts.map((account) => (
        <button
          key={account.id}
          className="wx-context-menu__item"
          onClick={() => void switchAccount(account.id)}
          disabled={busy}
        >
          {account.active ? '✓ ' : ''}
          {accountName(account)}
          {account.unread > 0 ? ` (${account.unread})` : ''}
        </button>
      ))}
      {stale.length > 0 ? (
        <div className="wx-context-menu__caption">未完成的登录</div>
      ) : null}
      {stale.map((account) => (
        <button
          key={`remove-${account.id}`}
          className="wx-context-menu__item wx-context-menu__item--danger"
          onClick={() => void removeAccount(account.id)}
        >
          删除「{accountName(account)}」
        </button>
      ))}
      {accounts.length > 0 ? (
        <button className="wx-context-menu__item" onClick={() => void addAccount()}>
          添加账号
        </button>
      ) : null}
      <div className="wx-context-menu__separator" />
      <button
        className="wx-context-menu__item"
        onClick={() => {
          onClose()
          onOpenSettings()
        }}
      >
        设置
      </button>
      <button className="wx-context-menu__item" onClick={() => void toggleTheme()}>
        {theme === 'light' ? '深色模式' : '浅色模式'}
      </button>
      <button
        className="wx-context-menu__item wx-context-menu__item--danger"
        onClick={() => void logout()}
        disabled={busy}
      >
        {busy ? '正在退出…' : '退出当前账号'}
      </button>
      <div className="wx-context-menu__separator" />
      <div className="wx-context-menu__caption">
        {info?.adapter === 'mock' ? 'Mock 适配器' : 'TDLib'} · v{info?.appVersion ?? 'dev'}
      </div>
    </Popup>
  )
}

/** What the switcher calls an account: its name, else its phone, else its row. */
function accountName(account: { id: number; firstName: string; phone?: string }): string {
  if (account.firstName) return account.firstName
  if (account.phone) return account.phone
  return `账号 ${account.id}`
}
