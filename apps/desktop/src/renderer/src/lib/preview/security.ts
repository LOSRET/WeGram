import {
  blockedSenderKindSchema,
  privacyItemSchema,
  privacyPresetWriteSchema,
} from '@wegram/protocol'
import type { InvokeChannel } from '@wegram/protocol'
import { blockedSeed } from '@wegram/mock-fixtures'
import { createFakeSecurity } from '@wegram/mock-session'

/**
 * 隐私与安全 + 登录设备 in the browser preview.
 *
 * The state machine and the demo rows come from `@wegram/mock-session`, the same
 * module the Electron mock adapter binds, so the two fakes cannot disagree about
 * what 联系人 means or which session is current. Only the seam plumbing lives
 * here; the preview has no avatars for blocked senders, so those rows draw their
 * initials.
 */
const security = createFakeSecurity({
  blocked: blockedSeed,
  now: Math.floor(Date.now() / 1000),
})

const CHANNELS: ReadonlySet<InvokeChannel> = new Set<InvokeChannel>([
  'privacy:get',
  'privacy:set',
  'blocked:list',
  'blocked:remove',
  'sessions:list',
  'sessions:terminate',
  'sessions:terminateOthers',
])

export function isSecurityChannel(channel: InvokeChannel): boolean {
  return CHANNELS.has(channel)
}

export async function handlePreviewSecurity(
  channel: InvokeChannel,
  payload: unknown,
): Promise<unknown> {
  const store = (payload ?? {}) as Record<string, unknown>
  switch (channel) {
    case 'privacy:get':
      return security.privacy()

    case 'privacy:set': {
      const item = privacyItemSchema.safeParse(store.item)
      const preset = privacyPresetWriteSchema.safeParse(store.preset)
      if (!item.success || !preset.success) {
        throw { code: 'invalid_payload', message: '未知的隐私设置' }
      }
      return { preset: security.setPrivacy(item.data, preset.data) }
    }

    case 'blocked:list': {
      const all = security.blocked()
      const offset = typeof store.offset === 'number' ? Math.max(0, store.offset) : 0
      const limit = typeof store.limit === 'number' ? store.limit : 50
      return { senders: all.slice(offset, offset + limit), total: all.length }
    }

    case 'blocked:remove': {
      const kind = blockedSenderKindSchema.safeParse(store.kind)
      const id = typeof store.id === 'number' ? store.id : Number.NaN
      if (!kind.success || !Number.isInteger(id)) {
        throw { code: 'invalid_payload', message: '未知的黑名单条目' }
      }
      security.unblock(kind.data, id)
      return undefined
    }

    case 'sessions:list':
      return security.sessions()

    case 'sessions:terminate': {
      if (typeof store.id !== 'string') {
        throw { code: 'invalid_payload', message: '未知的登录设备' }
      }
      security.terminate(store.id)
      return undefined
    }

    case 'sessions:terminateOthers':
      security.terminateOthers()
      return undefined

    default:
      throw { code: 'invalid_payload', message: `unsupported preview channel ${channel}` }
  }
}
