/**
 * 多账号: the migrated first account.
 *
 * The single-account build wrote `userData/tdlib/default`, so the update path
 * adopts that directory as account 1 instead of moving a real TDLib database.
 * Everything that predates the account table (drafts, reading positions, the one
 * client) belongs to it.
 */
export const FIRST_ACCOUNT_ID = 1

/** The directory `createAdapter` used before accounts existed. */
export const FIRST_ACCOUNT_DIR = 'default'
