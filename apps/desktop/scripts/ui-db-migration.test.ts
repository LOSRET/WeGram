import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { UiDatabase } from '../src/main/store/ui-db'

/**
 * The single-account `ui.db` → account-keyed migration (design doc §15).
 *
 * This test lives under `scripts/` because it has to build a v1 store with raw
 * SQL, and the architecture rule keeps `node:sqlite` out of `main/` except
 * `ui-db.ts`. What it pins: an existing install keeps its drafts and reading
 * positions, they belong to account 1, and account 1 is the active row — the
 * update path must not lose what the single-account build wrote.
 */
let dir = ''
let file = ''

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'wegram-ui-db-migrate-'))
  file = join(dir, 'ui.db')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function writeLegacyStore(): void {
  const legacy = new DatabaseSync(file)
  legacy.exec(`
    PRAGMA journal_mode = DELETE;
    CREATE TABLE accounts (
      id         INTEGER PRIMARY KEY,
      phone      TEXT,
      first_name TEXT,
      last_name  TEXT,
      username   TEXT,
      is_active  INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE chat_ui_state (
      chat_id          INTEGER PRIMARY KEY,
      draft_text       TEXT,
      draft_entities   TEXT,
      draft_reply_to   INTEGER,
      scroll_anchor_id INTEGER,
      scroll_offset    INTEGER,
      last_painted_at  INTEGER
    );
    CREATE TABLE comment_ui_state (
      chat_id         INTEGER NOT NULL,
      message_id      INTEGER NOT NULL,
      anchor_id       INTEGER NOT NULL,
      anchor_offset   INTEGER NOT NULL DEFAULT 0,
      last_painted_at INTEGER NOT NULL,
      PRIMARY KEY (chat_id, message_id)
    );
    CREATE TABLE topic_ui_state (
      chat_id          INTEGER NOT NULL,
      topic_id         INTEGER NOT NULL,
      draft_text       TEXT,
      draft_reply_to   INTEGER,
      scroll_anchor_id INTEGER,
      scroll_offset    INTEGER,
      last_painted_at  INTEGER,
      PRIMARY KEY (chat_id, topic_id)
    );
    CREATE TABLE app_settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    INSERT INTO app_settings (k, v) VALUES ('theme', 'dark');
    INSERT INTO chat_ui_state
      (chat_id, draft_text, draft_reply_to, scroll_anchor_id, scroll_offset, last_painted_at)
      VALUES (42, '迁移草稿', 7, 12345, 12, 1);
    INSERT INTO comment_ui_state
      (chat_id, message_id, anchor_id, anchor_offset, last_painted_at)
      VALUES (42, 900, 4711, -8, 1);
    INSERT INTO topic_ui_state
      (chat_id, topic_id, draft_text, scroll_anchor_id, scroll_offset, last_painted_at)
      VALUES (42, 3, '话题草稿', 555, 0, 1);
  `)
  legacy.close()
}

describe('ui.db migration', () => {
  it('keeps the single account\'s rows and makes it account 1', () => {
    writeLegacyStore()

    const db = new UiDatabase(file)
    db.open()

    const accounts = db.listAccounts()
    expect(accounts).toHaveLength(1)
    expect(accounts[0]).toMatchObject({
      id: 1,
      dir: 'default',
      active: true,
    })

    expect(db.getDraft(1, 42)).toEqual({ text: '迁移草稿', replyTo: 7 })
    expect(db.getScrollAnchor(1, 42)).toEqual({ messageId: 12345, offset: 12 })
    expect(db.getCommentAnchor(1, 42, 900)).toEqual({ messageId: 4711, offset: -8 })
    expect(db.getTopicDraft(1, 42, 3)).toEqual({ text: '话题草稿' })
    expect(db.getTopicAnchor(1, 42, 3)).toEqual({ messageId: 555, offset: 0 })

    // A second account starts empty — the migrated rows must not leak into it.
    expect(db.getDraft(2, 42)).toBeNull()
    expect(db.getScrollAnchor(2, 42)).toBeNull()

    // A plain app setting is untouched by the layout change.
    expect(db.getSetting('theme')).toBe('dark')

    db.close()
  })

  it('is idempotent: reopening a migrated store changes nothing', () => {
    writeLegacyStore()

    const first = new UiDatabase(file)
    first.open()
    const drafts = [first.getDraft(1, 42), first.getDraft(1, 43)]
    first.close()

    const second = new UiDatabase(file)
    second.open()
    expect([second.getDraft(1, 42), second.getDraft(1, 43)]).toEqual(drafts)
    expect(second.listAccounts()).toHaveLength(1)
    second.close()
  })

  it('finishes the copy when a previous run crashed between rename and copy', () => {
    writeLegacyStore()
    // Simulate the state after renameLegacyTables committed but before copyLegacyRows:
    // the three old tables are renamed and the new schema has not been created yet.
    const crashed = new DatabaseSync(file)
    crashed.exec(`
      ALTER TABLE chat_ui_state RENAME TO chat_ui_state_legacy;
      ALTER TABLE comment_ui_state RENAME TO comment_ui_state_legacy;
      ALTER TABLE topic_ui_state RENAME TO topic_ui_state_legacy;
    `)
    crashed.close()

    const db = new UiDatabase(file)
    db.open()

    expect(db.getDraft(1, 42)).toEqual({ text: '迁移草稿', replyTo: 7 })
    expect(db.getScrollAnchor(1, 42)).toEqual({ messageId: 12345, offset: 12 })
    expect(db.getCommentAnchor(1, 42, 900)).toEqual({ messageId: 4711, offset: -8 })
    expect(db.getTopicDraft(1, 42, 3)).toEqual({ text: '话题草稿' })

    // The legacy tables are gone, so a later open has nothing left to copy.
    const check = new DatabaseSync(file)
    const tables = check
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%_legacy'")
      .all() as Array<{ name: string }>
    expect(tables).toEqual([])
    check.close()

    db.close()
  })
})
