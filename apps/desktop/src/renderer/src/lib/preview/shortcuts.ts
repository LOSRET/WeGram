import { DEFAULT_SCREENSHOT_SHORTCUT, DEFAULT_SUMMON_SHORTCUT } from '@wegram/protocol'
import type { InvokeChannel, ShortcutsState } from '@wegram/protocol'

/**
 * 快捷键 in the browser preview: state only. A page cannot register a global
 * accelerator, so the preview shows what the change would store and stops there —
 * including the screenshot key, whose overlay only exists in the desktop shell.
 */
let summon: string | null = DEFAULT_SUMMON_SHORTCUT
let screenshot: string | null = DEFAULT_SCREENSHOT_SHORTCUT

const CHANNELS: ReadonlySet<InvokeChannel> = new Set<InvokeChannel>([
  'shortcuts:get',
  'shortcuts:set',
  'shortcuts:reset',
])

export function isShortcutsChannel(channel: InvokeChannel): boolean {
  return CHANNELS.has(channel)
}

function state(): ShortcutsState {
  return { summon, screenshot }
}

export async function handlePreviewShortcuts(
  channel: InvokeChannel,
  payload: unknown,
): Promise<unknown> {
  const store = (payload ?? {}) as Record<string, unknown>
  switch (channel) {
    case 'shortcuts:get':
      return state()

    case 'shortcuts:set': {
      // Same rule as main: the two accelerators may not be equal, or one of them
      // would silently not be listening.
      const nextSummon =
        store.summon === null
          ? null
          : typeof store.summon === 'string' && store.summon.trim()
            ? store.summon.trim()
            : summon
      const nextScreenshot =
        store.screenshot === null
          ? null
          : typeof store.screenshot === 'string' && store.screenshot.trim()
            ? store.screenshot.trim()
            : screenshot
      if (nextSummon !== null && nextSummon === nextScreenshot) {
        throw { code: 'invalid_payload', message: '两个快捷键不能相同' }
      }
      summon = nextSummon
      screenshot = nextScreenshot
      return state()
    }

    case 'shortcuts:reset':
      summon = DEFAULT_SUMMON_SHORTCUT
      screenshot = DEFAULT_SCREENSHOT_SHORTCUT
      return state()

    default:
      throw { code: 'invalid_payload', message: `unsupported preview channel ${channel}` }
  }
}
