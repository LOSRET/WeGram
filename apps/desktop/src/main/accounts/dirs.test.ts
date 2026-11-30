import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import type { StoredAccount } from '../store/ui-db'
import { envTestDc, sessionFor } from './dirs'

function account(id: number, dir: string): StoredAccount {
  return {
    id,
    dir,
    firstName: null,
    lastName: null,
    username: null,
    phone: null,
    unread: 0,
    muted: false,
    active: id === 1,
    createdAt: 1,
  }
}

const root = 'C:\\Users\\me\\AppData\\Roaming\\WeGram'

describe('sessionFor', () => {
  it('gives every account its own directory', () => {
    expect(sessionFor(account(2, 'a2'), { userDataDir: root, testDc: false })).toEqual({
      sessionDir: join(root, 'tdlib', 'a2'),
      testDc: false,
    })
  })

  it('gives the test data centers their own directory, for account 1 only', () => {
    // A test-DC client cannot open the production database, so the switch must
    // not reuse tdlib/default either.
    expect(sessionFor(account(1, 'default'), { userDataDir: root, testDc: true })).toEqual({
      sessionDir: join(root, 'tdlib', 'test'),
      testDc: true,
    })
    expect(sessionFor(account(2, 'a2'), { userDataDir: root, testDc: true })).toEqual({
      sessionDir: join(root, 'tdlib', 'a2'),
      testDc: false,
    })
  })

  it('redirects account 1 to an already-authorized session, and nothing else', () => {
    const override = join(root, '..', 'spikes', 'tdlib', 'data')
    expect(
      sessionFor(account(1, 'default'), { userDataDir: root, override, testDc: false }),
    ).toEqual({ sessionDir: override, testDc: false })
    expect(sessionFor(account(2, 'a2'), { userDataDir: root, override, testDc: false })).toEqual({
      sessionDir: join(root, 'tdlib', 'a2'),
      testDc: false,
    })
  })
})

describe('envTestDc', () => {
  it('accepts the documented spellings', () => {
    for (const value of ['1', 'true', 'yes', 'on', 'TRUE', ' On ']) {
      expect(envTestDc(value)).toBe(true)
    }
    for (const value of [undefined, '', '0', 'false', 'no', 'off']) {
      expect(envTestDc(value)).toBe(false)
    }
  })
})
