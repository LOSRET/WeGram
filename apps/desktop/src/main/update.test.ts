import { describe, expect, it } from 'vitest'

import { isNewerVersion, versionParts } from './update'

describe('versionParts', () => {
  it('accepts the tags the release workflow writes', () => {
    expect(versionParts('v0.2.7')).toEqual({ core: [0, 2, 7], prerelease: '' })
    expect(versionParts('1.0')).toEqual({ core: [1, 0, 0], prerelease: '' })
    expect(versionParts('v1.2.3-beta.1')).toEqual({ core: [1, 2, 3], prerelease: 'beta.1' })
  })

  it('rejects anything that is not a version', () => {
    expect(versionParts('latest')).toBeNull()
    expect(versionParts('v1.2.3.4')).toBeNull()
    expect(versionParts('')).toBeNull()
  })
})

describe('isNewerVersion', () => {
  it('compares the numeric core', () => {
    expect(isNewerVersion('0.2.7', '0.2.8')).toBe(true)
    expect(isNewerVersion('0.2.7', '0.3.0')).toBe(true)
    expect(isNewerVersion('0.2.7', '1.0.0')).toBe(true)
    expect(isNewerVersion('0.2.7', '0.2.7')).toBe(false)
    expect(isNewerVersion('0.2.8', '0.2.7')).toBe(false)
  })

  it('ranks a release above its prereleases', () => {
    expect(isNewerVersion('0.2.7-beta.1', '0.2.7')).toBe(true)
    expect(isNewerVersion('0.2.7', '0.2.7-beta.1')).toBe(false)
  })

  it('never claims an update from an unreadable tag', () => {
    expect(isNewerVersion('0.2.7', 'latest')).toBe(false)
    expect(isNewerVersion('wegram', '9.9.9')).toBe(false)
  })
})
