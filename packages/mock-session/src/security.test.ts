import { describe, expect, it } from 'vitest'

import { createFakeSecurity } from './security'

const NOW = 1_700_000_000

function security() {
  return createFakeSecurity({
    now: NOW,
    blocked: [
      { kind: 'user', id: 22, title: 'Ben Carter', subtitle: '@ben_carter' },
      { kind: 'chat', id: 5, title: 'Telegram News', subtitle: '频道' },
    ],
  })
}

describe('privacy presets', () => {
  it('starts from the demo defaults and writes one item at a time', () => {
    const fake = security()
    expect(fake.privacy().phoneNumber).toBe('contacts')
    expect(fake.privacy().lastSeen).toBe('everyone')
    expect(fake.setPrivacy('phoneNumber', 'nobody')).toBe('nobody')
    expect(fake.privacy().phoneNumber).toBe('nobody')
    // The other rows are untouched by one write.
    expect(fake.privacy().lastSeen).toBe('everyone')
  })
})

describe('block list', () => {
  it('serves the injected senders and removes exactly one', () => {
    const fake = security()
    expect(fake.blocked()).toHaveLength(2)
    fake.unblock('user', 22)
    expect(fake.blocked()).toEqual([
      { kind: 'chat', id: 5, title: 'Telegram News', subtitle: '频道' },
    ])
  })

  it('does nothing for a sender that is not blocked', () => {
    const fake = security()
    fake.unblock('user', 999)
    expect(fake.blocked()).toHaveLength(2)
  })
})

describe('sessions', () => {
  it('puts the current session first and keeps one unconfirmed row', () => {
    const state = security().sessions()
    expect(state.sessions[0]?.current).toBe(true)
    expect(state.sessions.some((session) => session.unconfirmed)).toBe(true)
    expect(state.inactiveTtlDays).toBeGreaterThan(0)
  })

  it('terminates another device but never the current one', () => {
    const fake = security()
    fake.terminate('mock-session-iphone')
    expect(fake.sessions().sessions.some((session) => session.id === 'mock-session-iphone')).toBe(
      false,
    )
    fake.terminate('mock-session-current')
    expect(fake.sessions().sessions.some((session) => session.current)).toBe(true)
  })

  it('leaves only the current session after 退出所有其他设备', () => {
    const fake = security()
    fake.terminateOthers()
    const sessions = fake.sessions().sessions
    expect(sessions).toHaveLength(1)
    expect(sessions[0]?.current).toBe(true)
  })
})
