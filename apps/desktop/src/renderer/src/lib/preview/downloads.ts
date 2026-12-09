import { DEFAULT_AUTO_DOWNLOAD } from '@wegram/protocol'
import type { AutoDownloadState, DownloadsState, InvokeChannel } from '@wegram/protocol'

/**
 * 数据与存储's 自动下载 / 保存位置 in the browser preview: the same local choices
 * the Electron app keeps in `ui.db`, held in memory here. TDLib has no readable
 * current preset, so the preview can demo the writes without a network.
 */
let auto: AutoDownloadState = { ...DEFAULT_AUTO_DOWNLOAD }
let savePath: string | null = null

const CHANNELS: ReadonlySet<InvokeChannel> = new Set<InvokeChannel>([
  'downloads:get',
  'downloads:setAuto',
  'downloads:pickPath',
  'downloads:clearPath',
])

export function isDownloadsChannel(channel: InvokeChannel): boolean {
  return CHANNELS.has(channel)
}

function state(): DownloadsState {
  return { auto: { ...auto }, savePath }
}

export async function handlePreviewDownloads(
  channel: InvokeChannel,
  payload: unknown,
): Promise<unknown> {
  const store = (payload ?? {}) as Record<string, unknown>
  switch (channel) {
    case 'downloads:get':
      return state()

    case 'downloads:setAuto': {
      const network = store.network
      const preset = store.preset
      if (
        (network === 'wifi' || network === 'mobile' || network === 'roaming') &&
        (preset === 'off' || preset === 'low' || preset === 'medium' || preset === 'high')
      ) {
        auto = { ...auto, [network]: preset }
      }
      return state()
    }

    case 'downloads:pickPath':
      // The preview has no native dialog; answer a plausible folder once.
      savePath = savePath ?? 'C:\\Users\\Preview\\Downloads'
      return { path: savePath }

    case 'downloads:clearPath':
      savePath = null
      return state()

    default:
      throw { code: 'invalid_payload', message: `unsupported preview channel ${channel}` }
  }
}
