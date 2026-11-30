import { join } from 'node:path'

import type { StoredAccount } from '../store/ui-db'
import { FIRST_ACCOUNT_ID } from './ids'

export interface AccountSession {
  /** The directory TDLib keeps its `db/` and `files/` under. */
  sessionDir: string
  /** TDLib's `use_test_dc`. */
  testDc: boolean
}

export interface AccountSessionEnv {
  userDataDir: string
  /** `WEGRAM_TDLIB_DIR`: an already-authorized session, development only. */
  override?: string
  /** `WEGRAM_TDLIB_TEST_DC`: development only. */
  testDc: boolean
}

const TEST_DC_ON = /^(1|true|yes|on)$/i

/** The dev switch's accepted spellings, parsed in exactly one place. */
export function envTestDc(value: string | undefined): boolean {
  return TEST_DC_ON.test(value?.trim() ?? '')
}

/**
 * Where one account's TDLib session lives.
 *
 * Account 1 is the migrated one, which is why both development overrides only
 * ever touch it: `WEGRAM_TDLIB_DIR` exists to point the app at a session a
 * spike script already authorized, and the test data centers are a separate
 * account space — a test-DC client cannot open a production database, so the
 * switch must never leak onto another account's directory.
 *
 * The test-DC session keeps its own `tdlib/test` directory (what the
 * single-account build used): pointing it at `tdlib/default` would make a test
 * client open the real database, which is the one mistake that matters.
 */
export function sessionFor(account: StoredAccount, env: AccountSessionEnv): AccountSession {
  const first = account.id === FIRST_ACCOUNT_ID
  if (first && env.override) return { sessionDir: env.override, testDc: env.testDc }
  if (first && env.testDc) {
    return { sessionDir: join(env.userDataDir, 'tdlib', 'test'), testDc: true }
  }
  return { sessionDir: join(env.userDataDir, 'tdlib', account.dir), testDc: false }
}
