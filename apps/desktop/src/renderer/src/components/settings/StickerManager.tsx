import type { InstalledStickerSet } from '@wegram/protocol'
import { useCallback, useEffect, useState } from 'react'

import { errorMessage, invoke } from '@renderer/lib/ipc'

import { ChevronDownIcon } from '../WechatIcons'
import { SettingsRow } from './SettingsRow'

/**
 * 贴纸管理 (设置 → 数据与存储, design doc §9.11.3 batch C).
 *
 * TDLib's installed sets are account state, so the list is read whenever the
 * group is expanded and 移除 writes `changeStickerSet` (installed: false). Removing a
 * pack never touches chat history — a sticker already sent keeps its artwork through
 * the message's own file id, exactly like the official client.
 *
 * The group starts folded. Hundreds of installed packs used to push 清理缓存 to the
 * bottom of 数据与存储; a collapsed header also means opening the panel does not call
 * `stickers:installed` until the reader asks to see the packs.
 */
export function StickerManager() {
  const [open, setOpen] = useState(false)
  const [sets, setSets] = useState<InstalledStickerSet[] | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (): Promise<void> => {
    setSets(await invoke('stickers:installed'))
  }, [])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setError(null)
    void invoke('stickers:installed')
      .then((next) => {
        if (!cancelled) setSets(next)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    return () => {
      cancelled = true
    }
  }, [open])

  const remove = async (set: InstalledStickerSet): Promise<void> => {
    setRemoving(set.id)
    setError(null)
    try {
      await invoke('stickers:changeSet', { setId: set.id, installed: false })
      // Re-read instead of splicing the row: the account's list is TDLib's answer,
      // and another device may have changed it in the meantime.
      await load()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setRemoving(null)
    }
  }

  return (
    <section className="wx-set-group">
      <button
        type="button"
        className="wx-set-group__fold"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span>贴纸包</span>
        {sets ? <span className="wx-set-group__fold-meta">{sets.length} 个</span> : null}
        <ChevronDownIcon
          size={10}
          className={`wx-set-group__fold-icon${open ? ' wx-set-group__fold-icon--up' : ''}`}
        />
      </button>
      {open ? (
        <div className="wx-set-group__rows">
          {sets === null ? <p className="wx-set-muted">正在读取贴纸包…</p> : null}
          {sets && sets.length === 0 ? <p className="wx-set-muted">还没有安装贴纸包</p> : null}
          {sets?.map((set) => (
            <SettingsRow
              key={set.id}
              label={set.title}
              description={`${set.size} 张${set.archived ? ' · 已归档' : ''}`}
            >
              <button
                type="button"
                className="wx-set-button"
                disabled={removing !== null}
                onClick={() => void remove(set)}
              >
                {removing === set.id ? '移除中…' : '移除'}
              </button>
            </SettingsRow>
          ))}
          {error ? <div className="wx-set-error">{error}</div> : null}
        </div>
      ) : error ? (
        <div className="wx-set-error">{error}</div>
      ) : null}
    </section>
  )
}
