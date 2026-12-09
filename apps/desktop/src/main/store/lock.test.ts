import { describe, expect, it } from 'vitest'

import { hashPin, storedAutoLock, verifyPinHash } from './lock'

/**
 * The PIN hash is the whole security of 本地锁: only a scrypt digest is stored, and
 * the comparison must be constant-time and must never throw on a corrupt row.
 */
describe('lock PIN hashing', () => {
  it('stores a salted scrypt digest, never the PIN', () => {
    const hash = hashPin('1234')
    expect(hash.startsWith('scrypt$')).toBe(true)
    expect(hash).not.toContain('1234')
    expect(hash.split('$')).toHaveLength(3)
  })

  it('salts each hash, so two equal PINs answer different rows', () => {
    expect(hashPin('1234')).not.toBe(hashPin('1234'))
  })

  it('accepts the right PIN and refuses every other one', () => {
    const hash = hashPin('4821')
    expect(verifyPinHash('4821', hash)).toBe(true)
    expect(verifyPinHash('4822', hash)).toBe(false)
    expect(verifyPinHash('', hash)).toBe(false)
  })

  it('answers false for a malformed or truncated row instead of throwing', () => {
    expect(verifyPinHash('1234', '')).toBe(false)
    expect(verifyPinHash('1234', '1234')).toBe(false)
    expect(verifyPinHash('1234', 'scrypt$abc')).toBe(false)
    expect(verifyPinHash('1234', 'scrypt$abc$zz')).toBe(false)
    expect(verifyPinHash('1234', 'bcrypt$abc$def')).toBe(false)
  })
})

describe('storedAutoLock', () => {
  it('defaults to five minutes when nothing was chosen', () => {
    expect(storedAutoLock(null)).toBe(5)
    expect(storedAutoLock(undefined)).toBe(5)
    expect(storedAutoLock('')).toBe(5)
  })

  it('reads each stored choice, including 不自动锁定', () => {
    expect(storedAutoLock('0')).toBe(0)
    expect(storedAutoLock('1')).toBe(1)
    expect(storedAutoLock('15')).toBe(15)
    expect(storedAutoLock('30')).toBe(30)
  })

  it('falls back rather than trusting a corrupt row', () => {
    expect(storedAutoLock('10')).toBe(5)
    expect(storedAutoLock('minutes')).toBe(5)
  })
})
