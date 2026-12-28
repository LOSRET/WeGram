import type {
  Account,
  AuthState,
  BootState,
  ConnectionState,
  ProxyConfig,
  Self,
} from '@wegram/protocol'

import type { StoredAccount, UiDatabase } from '../store/ui-db'
import { createAdapter } from '../telegram'
import type { AdapterEvent, TelegramAdapter } from '../telegram/adapter'
import type { Logger } from '../util'
import { sessionFor } from './dirs'
import { FIRST_ACCOUNT_DIR, FIRST_ACCOUNT_ID } from './ids'

/**
 * 多账号: how many accounts one app keeps. Three is the official desktop client's
 * free limit; a cap also bounds what each extra TDLib client costs (its own
 * connection, database and cache).
 */
export const MAX_ACCOUNTS = 3
import { applyChatUnread, NO_UNREAD } from './unread'
import type { UnreadState } from './unread'

/**
 * 多账号 (design doc §15): one TDLib client per account, all in this process.
 *
 * TDLib has no account list of its own — an account *is* a client with its own
 * database directory — so the manager owns the app-side list (ui.db's `accounts`
 * table), creates one adapter per row, and remembers each one's authorization,
 * boot and connection snapshots. The shell shows one of them at a time.
 *
 * Every account's client is started: a background account keeps receiving its
 * messages, which is what makes its unread count and its desktop notifications
 * possible. Only the active account's domain events reach IPC (the renderer
 * holds one account's data), while `auth`/`boot`/`connection` are forwarded for
 * whichever account the caller cares about — today the active one.
 */
export interface AccountRuntime {
  account: StoredAccount
  readonly adapter: TelegramAdapter
  auth: AuthState
  boot: BootState
  connection: ConnectionState
  /** 切换器's badge: this account's unread rows, summed as they arrive. */
  unread: UnreadState
  /** The client has been started (or is starting); `start` is idempotent. */
  started: boolean
}

export interface AccountManagerDeps {
  userDataDir: string
  uiDb: UiDatabase
  logger: Logger
  apiId?: number
  apiHash?: string
  allowMock: boolean
  applicationVersion?: string
  initialProxy: ProxyConfig | null
  initialPreferIpv6: boolean
  /** `WEGRAM_TDLIB_TEST_DC` already parsed (see dirs.ts `envTestDc`). */
  envTestDc: boolean
  /** `WEGRAM_TDLIB_DIR`, an already-authorized session for account 1. */
  envSessionDir?: string
  /** Every event of every account, tagged with the account that produced it. */
  onEvent(accountId: number, event: AdapterEvent): void
  /** The rows changed (added, activated, removed) and the switcher should repaint. */
  onAccountsChanged?(): void
}

export class AccountManager {
  private readonly runtimes = new Map<number, AccountRuntime>()
  /**
   * 多账号: which account a window's auth calls belong to. The login window is
   * bound to the account it signs in, so `auth:*` from it can land on a client
   * that is not the active one — that is what lets 添加账号 leave the current
   * account on screen.
   */
  private readonly senders = new Map<number, number>()
  private activeId = 0

  constructor(private readonly deps: AccountManagerDeps) {}

  /**
   * Reads the account list and creates one client per row.
   *
   * A fresh install has no rows: the single-account directory (`tdlib/default`)
   * becomes account 1, which is exactly what the pre-multi-account build wrote.
   * The row the last run activated is activated again; otherwise the first one.
   */
  load(): void {
    let rows = this.deps.uiDb.listAccounts()
    if (rows.length === 0) {
      this.deps.uiDb.createAccount(FIRST_ACCOUNT_DIR)
      rows = this.deps.uiDb.listAccounts()
    }
    const active = rows.find((row) => row.active) ?? rows[0]
    if (!active) throw new Error('no account row could be created')
    this.activeId = active.id
    this.deps.uiDb.setActiveAccount(active.id)
    for (const row of rows) {
      this.runtimes.set(row.id, this.createRuntime(row))
    }
    this.deps.logger.info(
      `${this.runtimes.size} account(s) loaded, active ${active.id} (${active.dir})`,
    )
  }

  private createRuntime(account: StoredAccount): AccountRuntime {
    const session = sessionFor(account, {
      userDataDir: this.deps.userDataDir,
      ...(this.deps.envSessionDir === undefined ? {} : { override: this.deps.envSessionDir }),
      testDc: this.deps.envTestDc,
    })
    const adapter = createAdapter({
      ...(this.deps.apiId === undefined ? {} : { apiId: this.deps.apiId }),
      ...(this.deps.apiHash === undefined ? {} : { apiHash: this.deps.apiHash }),
      userDataDir: this.deps.userDataDir,
      sessionDir: session.sessionDir,
      useTestDc: session.testDc,
      initialProxy: this.deps.initialProxy,
      initialPreferIpv6: this.deps.initialPreferIpv6,
      allowMock: this.deps.allowMock,
      ...(this.deps.applicationVersion === undefined
        ? {}
        : { applicationVersion: this.deps.applicationVersion }),
    })
    const runtime: AccountRuntime = {
      account,
      adapter,
      auth: { kind: 'idle' },
      boot: { kind: 'starting' },
      connection: 'offline',
      unread: NO_UNREAD,
      started: false,
    }
    adapter.onEvent((event) => {
      this.record(runtime, event)
      this.deps.onEvent(account.id, event)
    })
    return runtime
  }

  /** Keeps each client's own view of itself: the shell asks the active one. */
  private record(runtime: AccountRuntime, event: AdapterEvent): void {
    switch (event.type) {
      case 'auth':
        runtime.auth = event.state
        if (event.state.kind === 'ready') this.rememberProfile(runtime, event.state.me)
        return
      case 'boot':
        runtime.boot = event.state
        return
      case 'connection':
        runtime.connection = event.state
        return
      /**
       * 多账号: a background account's chat rows are the only source of its
       * unread total (its events never reach the renderer). Repaint the switcher
       * only when the sum moves — TDLib re-sends rows constantly while syncing.
       */
      case 'chats': {
        const next = applyChatUnread(runtime.unread, event.ops)
        if (next === runtime.unread) return
        const totalMoved = next.total !== runtime.unread.total
        runtime.unread = next
        if (totalMoved) this.deps.onAccountsChanged?.()
        return
      }
      default:
        return
    }
  }

  /**
   * The account row is the switcher's data, so it learns who signed in. TDLib
   * has no "my profile" event; `authorizationStateReady` carries it once.
   */
  private rememberProfile(runtime: AccountRuntime, me: Self): void {
    // A cancelled 添加账号 removes the row while its client may still finish the
    // mock QR login; saving the profile then would resurrect the row through the
    // upsert (seen in the 2026-11-30 run: a deleted account came back signed in).
    if (!this.runtimes.has(runtime.account.id)) return
    const account = runtime.account
    const firstName = me.firstName
    const lastName = me.lastName ?? null
    const username = me.username ?? null
    const phone = me.phone ?? null
    if (
      account.firstName === firstName &&
      account.lastName === lastName &&
      account.username === username &&
      account.phone === phone
    ) {
      return
    }
    runtime.account = { ...account, firstName, lastName, username, phone }
    this.deps.uiDb.saveAccount(runtime.account)
  }

  all(): AccountRuntime[] {
    return [...this.runtimes.values()]
  }

  /**
   * The rows the switcher paints: the stored profile plus what the signed-in
   * client knows about itself (a name that was typed on another device).
   * `active` is derived from the manager so the list can never disagree with
   * which client the shell talks to.
   */
  views(): Account[] {
    return this.all().map((runtime) => {
      const me = runtime.auth.kind === 'ready' ? runtime.auth.me : null
      const firstName = runtime.account.firstName ?? me?.firstName ?? ''
      // The mock adapter serves one fixture identity, so two mock rows would read
      // as the same account. Naming the second one keeps the switcher honest until
      // the fixtures grow a per-account seed.
      const name =
        runtime.adapter.kind === 'mock' && runtime.account.id !== FIRST_ACCOUNT_ID
          ? `${firstName} · 账号 ${runtime.account.id}`
          : firstName
      const lastName = runtime.account.lastName ?? me?.lastName ?? null
      const username = runtime.account.username ?? me?.username ?? null
      const phone = runtime.account.phone ?? me?.phone ?? null
      const avatarUrl = me?.avatarUrl
      return {
        id: runtime.account.id,
        dir: runtime.account.dir,
        firstName: name,
        ...(lastName === null || lastName === '' ? {} : { lastName }),
        ...(username === null || username === '' ? {} : { username }),
        ...(phone === null || phone === '' ? {} : { phone }),
        ...(avatarUrl === undefined ? {} : { avatarUrl }),
        unread: runtime.unread.total,
        muted: runtime.account.muted,
        active: runtime.account.id === this.activeId,
        signedIn: runtime.auth.kind === 'ready',
        kind: runtime.adapter.kind,
      }
    })
  }

  /**
   * 添加账号: a fresh row and its client. The caller activates it and opens the
   * login window; the directory name is the only thing chosen here.
   */
  async add(): Promise<AccountRuntime> {
    const dir = this.freeDir()
    const id = this.deps.uiDb.createAccount(dir)
    const row = this.deps.uiDb.listAccounts().find((candidate) => candidate.id === id)
    if (!row) throw new Error(`account row ${id} was not created`)
    const runtime = this.createRuntime(row)
    this.runtimes.set(id, runtime)
    // The login window's `auth:*` calls need a live client; a failure is a
    // BootState the window paints, never a rejected add.
    await this.start(runtime)
    this.deps.onAccountsChanged?.()
    return runtime
  }

  private async start(runtime: AccountRuntime): Promise<void> {
    if (runtime.started) return
    runtime.started = true
    try {
      await runtime.adapter.start()
    } catch (error) {
      runtime.started = false
      this.deps.logger.error(
        `account ${runtime.account.id} failed to start:`,
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  /** `a2`, `a3`, … — the first candidate no other account owns. */
  private freeDir(): string {
    const used = new Set(this.all().map((runtime) => runtime.account.dir))
    let index = 2
    while (used.has(`a${index}`)) index += 1
    return `a${index}`
  }

  /**
   * Makes `accountId` the one the shell shows. The client stays alive: switching
   * accounts never reconnects and never logs out.
   */
  activate(accountId: number): AccountRuntime {
    const runtime = this.runtimes.get(accountId)
    if (!runtime) throw new Error(`no account ${accountId}`)
    this.activeId = accountId
    this.deps.uiDb.setActiveAccount(accountId)
    this.deps.onAccountsChanged?.()
    return runtime
  }

  /** Drops an account row; its client must already have been stopped by the caller. */
  remove(accountId: number): void {
    if (!this.runtimes.delete(accountId)) return
    this.deps.uiDb.deleteAccount(accountId)
    this.deps.onAccountsChanged?.()
  }

  bindSender(senderId: number, accountId: number): void {
    this.senders.set(senderId, accountId)
  }

  accountForSender(senderId: number): number | undefined {
    return this.senders.get(senderId)
  }

  unbindSender(senderId: number): void {
    this.senders.delete(senderId)
  }

  /** Another account the shell could show after one is signed out. */
  firstOther(accountId: number): AccountRuntime | undefined {
    return this.all().find((runtime) => runtime.account.id !== accountId)
  }

  active(): AccountRuntime {
    const runtime = this.runtimes.get(this.activeId)
    if (!runtime) throw new Error(`no account ${this.activeId}`)
    return runtime
  }

  activeIdValue(): number {
    return this.activeId
  }

  find(accountId: number): AccountRuntime | undefined {
    return this.runtimes.get(accountId)
  }

  isActive(accountId: number): boolean {
    return accountId === this.activeId
  }

  /**
   * Starts every account's client, so a background account keeps receiving its
   * messages and can be switched to without a reconnect.
   */
  async startAll(): Promise<void> {
    await Promise.all(this.all().map((runtime) => this.start(runtime)))
  }

  /** The proxy in force is one decision, but every client needs the answer. */
  async setProxy(config: ProxyConfig | null): Promise<void> {
    await Promise.allSettled(this.all().map((runtime) => runtime.adapter.setProxy(config)))
  }

  /** 优先使用 IPv6: the same rule — one setting, every client. */
  async setPreferIpv6(prefer: boolean): Promise<void> {
    await Promise.allSettled(this.all().map((runtime) => runtime.adapter.setPreferIpv6(prefer)))
  }

  async stopAll(): Promise<void> {
    await Promise.allSettled(this.all().map((runtime) => runtime.adapter.stop()))
  }
}
