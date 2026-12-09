import { describe, expect, it } from 'vitest'

import { sessionLastActive, sessionMeta } from './sessionInfo'

const NOW = new Date(2026, 11, 9, 12, 0, 0)
const at = (date: Date): number => Math.floor(date.getTime() / 1000)
const secondsAgo = (seconds: number): number => at(NOW) - seconds

describe('sessionLastActive', () => {
  it('never paints 1970 for a session TDLib never saw active', () => {
    expect(sessionLastActive(0, NOW)).toBe('从未活跃')
  })

  it('says 刚刚 for the last minute and minutes for the last hour', () => {
    expect(sessionLastActive(secondsAgo(20), NOW)).toBe('刚刚在线')
    expect(sessionLastActive(secondsAgo(18 * 60), NOW)).toBe('18 分钟前在线')
  })

  it('uses a clock today and 昨天 for yesterday', () => {
    const morning = new Date(2026, 11, 9, 9, 6, 0)
    expect(sessionLastActive(at(morning), NOW)).toBe('今天 09:06 在线')
    const yesterday = new Date(2026, 11, 8, 22, 41, 0)
    expect(sessionLastActive(at(yesterday), NOW)).toBe('昨天 22:41 在线')
  })

  it('falls back to the date beyond a week', () => {
    const old = new Date(2026, 10, 20, 8, 0, 0)
    expect(sessionLastActive(at(old), NOW)).toBe('11月20日在线')
  })
})

describe('sessionMeta', () => {
  it('drops empty parts', () => {
    expect(
      sessionMeta(
        {
          id: 's',
          current: true,
          unconfirmed: false,
          name: 'Telegram iOS 11.11',
          application: 'Telegram iOS 11.11',
          platform: '',
          kind: 'phone',
          location: '',
          ip: '',
          lastActiveAt: at(NOW),
          loggedInAt: at(NOW),
        },
        NOW,
      ),
    ).toBe('当前在线')
  })

  it('names the platform, the city and the last activity, and flags an unconfirmed row', () => {
    expect(
      sessionMeta(
        {
          id: 's',
          current: false,
          unconfirmed: true,
          name: 'iPhone 16 Pro',
          application: 'Telegram iOS 11.11',
          platform: 'iOS 18.2',
          kind: 'phone',
          location: 'Shanghai, China',
          ip: '203.0.113.7',
          lastActiveAt: secondsAgo(120),
          loggedInAt: at(NOW),
        },
        NOW,
      ),
    ).toBe('iOS 18.2 · Shanghai · 2 分钟前在线 · 等待确认')
  })

  it('leaves the app version out of the row', () => {
    const meta = sessionMeta(
      {
        id: 's',
        current: true,
        unconfirmed: false,
        name: 'WeGram Desktop',
        application: 'WeGram 0.3.1',
        platform: 'Windows 11',
        kind: 'desktop',
        location: 'Shanghai, China',
        ip: '203.0.113.7',
        lastActiveAt: at(NOW),
        loggedInAt: at(NOW),
      },
      NOW,
    )
    expect(meta).toBe('Windows 11 · Shanghai · 当前在线')
  })
})
