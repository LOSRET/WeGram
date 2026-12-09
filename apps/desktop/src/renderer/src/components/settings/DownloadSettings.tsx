import type { AutoDownloadNetwork, AutoDownloadPreset, DownloadsState } from '@wegram/protocol'
import { useEffect, useState } from 'react'

import { errorMessage, invoke } from '@renderer/lib/ipc'

import { SettingsGroup } from './SettingsGroup'
import { SettingsRow } from './SettingsRow'
import { SettingsSelect } from './SettingsSelect'

const NETWORKS: readonly { network: AutoDownloadNetwork; label: string }[] = [
  { network: 'wifi', label: 'Wi-Fi' },
  { network: 'mobile', label: '移动网络' },
  { network: 'roaming', label: '漫游' },
]

const PRESET_OPTIONS: readonly { value: AutoDownloadPreset; label: string }[] = [
  { value: 'off', label: '关闭' },
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
]

/**
 * 数据与存储 → 自动下载 / 保存位置 (design doc §9.11.3).
 *
 * TDLib keeps no readable "current preset", so the choice lives in ui.db and is
 * replayed onto TDLib on change and once per signed-in session. The panel paints
 * the local choice, which is exactly the value that was written.
 */
export function DownloadSettings() {
  const [state, setState] = useState<DownloadsState | null>(null)
  const [busy, setBusy] = useState<AutoDownloadNetwork | null>(null)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void invoke('downloads:get')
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

  const change = async (
    network: AutoDownloadNetwork,
    preset: AutoDownloadPreset,
  ): Promise<void> => {
    setBusy(network)
    setError(null)
    try {
      setState(await invoke('downloads:setAuto', { network, preset }))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(null)
    }
  }

  const clearPath = async (): Promise<void> => {
    setPicking(true)
    setError(null)
    try {
      setState(await invoke('downloads:clearPath'))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setPicking(false)
    }
  }

  const pickPath = async (): Promise<void> => {
    setPicking(true)
    setError(null)
    try {
      const { path } = await invoke('downloads:pickPath')
      if (path) setState((current) => (current ? { ...current, savePath: path } : current))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setPicking(false)
    }
  }

  return (
    <>
      <SettingsGroup title="自动下载">
        {state ? (
          NETWORKS.map(({ network, label }) => (
            <SettingsRow key={network} label={label}>
              <SettingsSelect
                label={label + '自动下载'}
                value={state.auto[network]}
                options={PRESET_OPTIONS}
                disabled={busy !== null}
                onChange={(next) => void change(network, next)}
              />
            </SettingsRow>
          ))
        ) : (
          <p className="wx-set-muted">正在读取自动下载设置…</p>
        )}
      </SettingsGroup>

      <SettingsGroup title="保存位置">
        <SettingsRow
          label="保存位置"
          description={state?.savePath ?? '默认文件夹'}
        >
          {state?.savePath ? (
            <button
              type="button"
              className="wx-set-button"
              disabled={picking}
              onClick={() => void clearPath()}
            >
              默认
            </button>
          ) : null}
          <button
            type="button"
            className="wx-set-button"
            disabled={picking || state === null}
            onClick={() => void pickPath()}
          >
            {picking ? '选择中…' : '更改'}
          </button>
        </SettingsRow>
      </SettingsGroup>

      {error ? <div className="wx-set-error">{error}</div> : null}
    </>
  )
}
