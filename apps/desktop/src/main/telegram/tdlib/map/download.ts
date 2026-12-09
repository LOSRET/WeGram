import type { AutoDownloadPreset } from '@wegram/protocol'

import type { TdObject } from '../client'

/**
 * 自动下载's preset → `setAutoDownloadSettings` payload.
 *
 * `getAutoDownloadSettingsPresets` returns three templates (low / medium / high);
 * choosing one means writing that template to the network type. `off` keeps the
 * template the network would otherwise use but turns auto-download off, so the
 * size caps survive and switching back on does not silently reset them.
 */
export function autoDownloadSettingsFor(
  presets: TdObject | undefined,
  preset: AutoDownloadPreset,
  fallback: 'low' | 'medium' | 'high',
): TdObject {
  const key = preset === 'off' ? fallback : preset
  const template = presets?.[key]
  const base: TdObject =
    typeof template === 'object' && template !== null ? (template as TdObject) : {}
  return {
    ...base,
    _: 'autoDownloadSettings',
    is_auto_download_enabled: preset !== 'off',
  }
}
