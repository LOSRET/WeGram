import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { UiDatabase } from './ui-db'

/**
 * `ui.db`'s per-account rules (design doc §15).
 *
 * TDLib chat ids are unique inside one account only, so the same chat id in two
 * accounts must keep two drafts and two reading positions; the account rows
 * themselves are the list the switcher paints.
 */
let dir = ''
let file = ''

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'wegram-ui-db-'))
  file = join(dir, 'ui.db')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('ui.db', () => {
  it('round-trips a draft and a reading position', () => {
    const db = new UiDatabase(file)
    db.open()

    expect(db.getDraft(1, 42)).toBeNull()
    db.saveDraft(1, 42, { text: '草稿内容', replyTo: 7 })
    expect(db.getDraft(1, 42)).toEqual({ text: '草稿内容', replyTo: 7 })

    db.saveDraft(1, 42, null)
    expect(db.getDraft(1, 42)).toBeNull()

    db.saveScrollAnchor(1, 42, 12345, 12)
    expect(db.getScrollAnchor(1, 42)).toEqual({ messageId: 12345, offset: 12 })

    db.saveCommentAnchor(1, 42, 900, 4711, -8)
    expect(db.getCommentAnchor(1, 42, 900)).toEqual({ messageId: 4711, offset: -8 })
    expect(db.getCommentAnchor(1, 42, 901)).toBeNull()
    expect(db.getScrollAnchor(1, 42)).toEqual({ messageId: 12345, offset: 12 })

    db.saveTopicDraft(1, 42, 3, { text: '话题草稿' })
    expect(db.getTopicDraft(1, 42, 3)).toEqual({ text: '话题草稿' })
    db.saveTopicAnchor(1, 42, 3, 555, 0)
    expect(db.getTopicAnchor(1, 42, 3)).toEqual({ messageId: 555, offset: 0 })

    db.close()

    const reopened = new UiDatabase(file)
    reopened.open()
    expect(reopened.getScrollAnchor(1, 42)).toEqual({ messageId: 12345, offset: 12 })
    reopened.close()
  })

  it('keeps two accounts apart on the same chat id', () => {
    const db = new UiDatabase(file)
    db.open()

    db.saveDraft(1, 42, { text: '一號草稿' })
    db.saveDraft(2, 42, { text: '二號草稿' })
    db.saveScrollAnchor(1, 42, 100)
    db.saveScrollAnchor(2, 42, 200)

    expect(db.getDraft(1, 42)).toEqual({ text: '一號草稿' })
    expect(db.getDraft(2, 42)).toEqual({ text: '二號草稿' })
    expect(db.getScrollAnchor(1, 42)?.messageId).toBe(100)
    expect(db.getScrollAnchor(2, 42)?.messageId).toBe(200)

    // Clearing one account's draft must not touch the other's.
    db.saveDraft(1, 42, null)
    expect(db.getDraft(1, 42)).toBeNull()
    expect(db.getDraft(2, 42)).toEqual({ text: '二號草稿' })

    db.close()
  })

  it('stores the account list and its active row', () => {
    const db = new UiDatabase(file)
    db.open()

    const first = db.createAccount('default', 1000)
    const second = db.createAccount('a2', 2000)
    expect(db.listAccounts().map((account) => account.dir)).toEqual(['default', 'a2'])

    db.saveAccount({
      id: first,
      dir: 'default',
      firstName: 'Alice',
      lastName: null,
      username: 'alice',
      phone: '+100',
      unread: 3,
      muted: false,
      active: false,
      createdAt: 1000,
    })
    db.setActiveAccount(second)

    const accounts = db.listAccounts()
    expect(accounts[0]).toMatchObject({ id: first, firstName: 'Alice', unread: 3, active: false })
    expect(accounts[1]).toMatchObject({ id: second, active: true })

    db.deleteAccount(second)
    expect(db.listAccounts().map((account) => account.id)).toEqual([first])

    db.close()
  })

  it('round-trips the expression picker fold preference and defaults to unfolded', () => {
    const db = new UiDatabase(file)
    db.open()

    // No row (a fresh install) and junk both mean the measured unfolded card.
    expect(db.getPickerFolded()).toBe(false)
    db.setSetting('picker.folded', 'folded-ish')
    expect(db.getPickerFolded()).toBe(false)

    db.setPickerFolded(true)
    expect(db.getPickerFolded()).toBe(true)
    db.setPickerFolded(false)
    expect(db.getPickerFolded()).toBe(false)

    db.setPickerFolded(true)
    db.close()

    const reopened = new UiDatabase(file)
    reopened.open()
    expect(reopened.getPickerFolded()).toBe(true)
    reopened.close()
  })
})
