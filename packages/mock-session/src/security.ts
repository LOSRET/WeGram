/**
 * The fake session's 隐私与安全 surface: the six privacy presets, the block list
 * and 登录设备's session rows.
 *
 * Both fakes serve this state, so the browser preview and the Electron mock
 * answer identically — and neither can drift into "the preview allows everybody
 * while the app says contacts". Account data (who is blocked) is injected by the
 * caller; this module owns only the state and the writes.
 */

export type FakePrivacyItem =
  'phoneNumber' | 'lastSeen' | 'profilePhoto' | 'forwardLink' | 'chatInvites' | 'voiceMessages'

/** 自定义 is a read-only answer; a fake write only ever names the other three. */
export type FakePrivacyPreset = 'everyone' | 'contacts' | 'nobody' | 'custom'
export type FakePrivacyWrite = Exclude<FakePrivacyPreset, 'custom'>

export type FakePrivacyState = Record<FakePrivacyItem, FakePrivacyPreset>

export type FakeBlockedSenderKind = 'user' | 'chat'
export type FakeSessionKind = 'phone' | 'tablet' | 'desktop' | 'web' | 'other'

export interface FakeBlockedSender {
  kind: FakeBlockedSenderKind
  id: number
  title: string
  username?: string
  subtitle?: string
}

export interface FakeSession {
  id: string
  current: boolean
  unconfirmed: boolean
  name: string
  application: string
  platform: string
  kind: FakeSessionKind
  location: string
  ip: string
  lastActiveAt: number
  loggedInAt: number
}

export interface FakeSessionsState {
  sessions: FakeSession[]
  inactiveTtlDays: number
}

export interface FakeSecurityInput {
  /** The account's blocked senders, resolved from the shared fixture dataset. */
  blocked: readonly FakeBlockedSender[]
  /** Unix seconds; both fakes pass their own clock. */
  now: number
}

const DEFAULT_PRIVACY: FakePrivacyState = {
  phoneNumber: 'contacts',
  lastSeen: 'everyone',
  profilePhoto: 'everyone',
  forwardLink: 'everyone',
  chatInvites: 'everyone',
  voiceMessages: 'everyone',
}

const DAY = 86_400
const MINUTE = 60

/**
 * The fake account's sessions, in TDLib's order (current first). One unconfirmed
 * row exists on purpose: 登录设备 must be able to say 「等待确认」 without a real
 * second device.
 */
function seedSessions(now: number): FakeSession[] {
  return [
    {
      id: 'mock-session-current',
      current: true,
      unconfirmed: false,
      name: 'WeGram Desktop',
      application: 'WeGram 0.3.1',
      platform: 'Windows 11',
      kind: 'desktop',
      location: 'Shanghai, China',
      ip: '203.0.113.7',
      lastActiveAt: now - 12,
      loggedInAt: now - 4 * DAY,
    },
    {
      id: 'mock-session-iphone',
      current: false,
      unconfirmed: false,
      name: 'iPhone 16 Pro',
      application: 'Telegram iOS 11.11',
      platform: 'iOS 18.2',
      kind: 'phone',
      location: 'Shanghai, China',
      ip: '198.51.100.24',
      lastActiveAt: now - 18 * MINUTE,
      loggedInAt: now - 26 * DAY,
    },
    {
      id: 'mock-session-mac',
      current: false,
      unconfirmed: false,
      name: 'MacBook Pro',
      application: 'Telegram macOS 11.3',
      platform: 'macOS 15.2',
      kind: 'desktop',
      location: 'Hangzhou, China',
      ip: '192.0.2.90',
      lastActiveAt: now - 3 * 3600,
      loggedInAt: now - 9 * DAY,
    },
    {
      id: 'mock-session-web',
      current: false,
      unconfirmed: false,
      name: 'Chrome',
      application: 'Telegram Web 2.4',
      platform: 'Windows 11',
      kind: 'web',
      location: 'Shenzhen, China',
      ip: '198.51.100.61',
      lastActiveAt: now - 2 * DAY,
      loggedInAt: now - 40 * DAY,
    },
    {
      id: 'mock-session-ipad',
      current: false,
      unconfirmed: true,
      name: 'iPad Air',
      application: 'Telegram iOS 11.11',
      platform: 'iPadOS 18.2',
      kind: 'tablet',
      location: 'Shanghai, China',
      ip: '203.0.113.19',
      lastActiveAt: 0,
      loggedInAt: now - 2 * DAY,
    },
  ]
}

export function createFakeSecurity(input: FakeSecurityInput) {
  const privacy: FakePrivacyState = { ...DEFAULT_PRIVACY }
  let blocked: FakeBlockedSender[] = input.blocked.map((sender) => ({ ...sender }))
  const sessions = seedSessions(input.now)

  return {
    privacy: (): FakePrivacyState => ({ ...privacy }),

    /** Writes one preset; 自定义 is never writable and answers the stored value. */
    setPrivacy: (item: FakePrivacyItem, preset: FakePrivacyWrite): FakePrivacyPreset => {
      if (item in privacy) privacy[item] = preset
      return privacy[item]
    },

    blocked: (): FakeBlockedSender[] => blocked.map((sender) => ({ ...sender })),

    unblock: (kind: FakeBlockedSenderKind, id: number): void => {
      blocked = blocked.filter((sender) => sender.kind !== kind || sender.id !== id)
    },

    sessions: (): FakeSessionsState => ({
      sessions: sessions.map((session) => ({ ...session })),
      inactiveTtlDays: 180,
    }),

    /** 下线 one device; the current row is never terminated. */
    terminate: (id: string): void => {
      const index = sessions.findIndex((session) => session.id === id && !session.current)
      if (index >= 0) sessions.splice(index, 1)
    },

    /** 退出所有其他设备. */
    terminateOthers: (): void => {
      for (let index = sessions.length - 1; index >= 0; index -= 1) {
        if (!sessions[index]?.current) sessions.splice(index, 1)
      }
    },
  }
}

export type FakeSecurity = ReturnType<typeof createFakeSecurity>
