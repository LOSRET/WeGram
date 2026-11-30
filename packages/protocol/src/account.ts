import { z } from 'zod'

import { authStateSchema } from './dto'

/**
 * 多账号 (design doc §15): one Telegram account the app keeps signed in.
 *
 * TDLib has no account list of its own — an account *is* a client instance with
 * its own database directory — so this row is the app's model of "which clients
 * exist", not something the protocol could answer. `dir` is the storage
 * directory under `userData/tdlib/`; the first account keeps `default`, which is
 * what the single-account build already wrote, so an update never has to move a
 * real session.
 */
export const accountSchema = z.object({
  id: z.number().int().positive(),
  /** Directory under `userData/tdlib/`; unique per account. */
  dir: z.string().min(1),
  firstName: z.string(),
  lastName: z.string().optional(),
  username: z.string().optional(),
  phone: z.string().optional(),
  /** `wx-media://` URL of the profile photo; absent until it is downloaded. */
  avatarUrl: z.string().optional(),
  /** Unread messages across every chat of this account; the rail badge sums them. */
  unread: z.number().int().nonnegative(),
  /** 消息通知 is off for this account. */
  muted: z.boolean(),
  /** The account the shell is showing; exactly one row is true. */
  active: z.boolean(),
  /**
   * A client that finished signing in. 添加账号 creates the row before its login
   * window does anything, and a row left behind by an interrupted add has no
   * client at all — the switcher offers to delete exactly those.
   */
  signedIn: z.boolean(),
  /**
   * Which implementation serves it. A development build can mix a mock fixture
   * account with a real one, so this is per row rather than per process.
   */
  kind: z.enum(['tdlib', 'mock']),
})
export type Account = z.infer<typeof accountSchema>

export const accountListSchema = z.array(accountSchema)

/**
 * Switching accounts is not a re-login: every account's TDLib client stays
 * alive, so the answer is the new account's authorization snapshot (the shell
 * seeds its header from it) plus the refreshed list for the switcher.
 */
export const accountSwitchResultSchema = z.object({
  auth: authStateSchema,
  accounts: accountListSchema,
})
export type AccountSwitchResult = z.infer<typeof accountSwitchResultSchema>

/**
 * The account channels, in their own table like `network.ts`.
 *
 * Adding an account is two steps: `accounts:add` creates its directory and
 * client and opens the login window for it, and the ordinary `auth:*` steps then
 * run against that client — main routes them by the window that sent them, so no
 * channel carries an account id.
 *
 * `accounts:logout` and `accounts:remove` differ in what survives: logging out
 * wipes the account's TDLib database (that is what `logOut` does) but keeps its
 * row and directory, while removing deletes both. Both answer the new list.
 */
export const accountInvokeChannels = [
  'accounts:list',
  'accounts:switch',
  'accounts:add',
  'accounts:logout',
  'accounts:remove',
] as const

export type AccountInvokeChannel = (typeof accountInvokeChannels)[number]

const noPayload = z.void()

export const accountInvokeSchemas = {
  'accounts:list': { request: noPayload, response: accountListSchema },
  'accounts:switch': {
    request: z.object({ id: z.number().int().positive() }),
    response: accountSwitchResultSchema,
  },
  /** Opens the login window for a fresh account; answers the row that was created. */
  'accounts:add': { request: noPayload, response: z.object({ id: z.number().int().positive() }) },
  /**
   * 退出该账号 answers like a switch when another account takes over: the shell
   * has to repaint its header and its list for that one. With no other account
   * left the authorization snapshot is idle/closed and the shell goes away.
   */
  'accounts:logout': {
    request: z.object({ id: z.number().int().positive() }),
    response: accountSwitchResultSchema,
  },
  'accounts:remove': {
    request: z.object({ id: z.number().int().positive() }),
    response: accountListSchema,
  },
} satisfies Record<AccountInvokeChannel, { request: z.ZodType; response: z.ZodType }>
