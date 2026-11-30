import { DATA_DEFAULTS } from '../initialState'
import type { AccountsActions, SliceCreator } from '../types'

export const createAccountsSlice: SliceCreator<AccountsActions> = (set) => ({
  /**
   * 多账号: the list and the active id move as one value. Deriving the id here
   * means the renderer can never hold a list where nothing is active, or where
   * the active row is not the account main is answering for.
   */
  setAccounts: (accounts) =>
    set({
      accounts,
      activeAccountId: accounts.find((account) => account.active)?.id ?? null,
    }),

  switchSession: (auth, accounts) =>
    set((state) => ({
      ...DATA_DEFAULTS,
      auth,
      accounts,
      activeAccountId: accounts.find((account) => account.active)?.id ?? null,
      // App-level state survives a switch: the window, theme, font size and
      // Enter rule are not properties of the account being shown.
      info: state.info,
      theme: state.theme,
      sendKey: state.sendKey,
      messageTextSize: state.messageTextSize,
    })),
})
