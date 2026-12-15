import { describe, expect, it } from 'vitest'

import { profileCapabilities, type ProfileLike } from './profileActions'

function person(overrides: Partial<ProfileLike> = {}): ProfileLike {
  return {
    canBeReported: false,
    isContact: true,
    username: 'ada_lovelace',
    ...overrides,
  }
}

describe('profileCapabilities', () => {
  it('gives a contact note editing, blocking, deletion and username copy', () => {
    expect(profileCapabilities(person())).toEqual({
      editNote: true,
      addContact: false,
      deleteContact: true,
      block: true,
      report: false,
      copyUsername: true,
    })
  })

  it('offers add-contact instead of note editing to a stranger without a note', () => {
    expect(profileCapabilities(person({ isContact: false, username: undefined }))).toEqual({
      editNote: false,
      addContact: true,
      deleteContact: false,
      block: true,
      report: false,
      copyUsername: false,
    })
  })

  it('keeps a pre-existing note editable even when isContact is false', () => {
    expect(profileCapabilities(person({ isContact: false, note: '旧备注' }))).toMatchObject({
      editNote: true,
      addContact: true,
      deleteContact: false,
    })
  })

  it('never treats a bot as an address-book contact, but keeps block and report', () => {
    expect(
      profileCapabilities({
        bot: { commands: [] },
        canBeReported: true,
        isContact: false,
        username: 'wegram_helper',
      }),
    ).toEqual({
      editNote: false,
      addContact: false,
      deleteContact: false,
      block: true,
      report: true,
      copyUsername: true,
    })
  })
})
