import type { AutoDownloadNetwork, AutoDownloadState } from '@wegram/protocol'

import type { TdObject } from '../client'
import { autoDownloadSettingsFor } from '../map/download'
import type { ActionDeps } from './deps'

/**
 * 自动下载 (design doc §9.11.3): replay main's three local choices onto TDLib.
 *
 * The presets are read once per call — they are the templates the user's account
 * defines, so a change made on another device is honoured as the new template for
 * the presets we did not touch.
 */

const NETWORKS: readonly AutoDownloadNetwork[] = ['wifi', 'mobile', 'roaming']

const NETWORK_TYPES: Record<AutoDownloadNetwork, string> = {
  wifi: 'networkTypeWiFi',
  mobile: 'networkTypeMobile',
  roaming: 'networkTypeMobileRoaming',
}

/** Which preset a network falls back to when 自动下载 is off. */
const FALLBACKS: Record<AutoDownloadNetwork, 'low' | 'medium' | 'high'> = {
  wifi: 'high',
  mobile: 'medium',
  roaming: 'low',
}

export async function setAutoDownload(deps: ActionDeps, state: AutoDownloadState): Promise<void> {
  const presets = (await deps.invoke({
    _: 'getAutoDownloadSettingsPresets',
  })) as TdObject | undefined
  for (const network of NETWORKS) {
    await deps.invoke({
      _: 'setAutoDownloadSettings',
      settings: autoDownloadSettingsFor(presets, state[network], FALLBACKS[network]),
      type: { _: NETWORK_TYPES[network] },
    })
  }
}
