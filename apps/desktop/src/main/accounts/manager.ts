import type { AuthState, BootState, ConnectionState, ProxyConfig, Self } from '@wegram/protocol'

import type { StoredAccount, UiDatabase } from '../store/ui-db'
import { createAdapter } from '../telegram'
import type { AdapterEvent, TelegramAdapter } from '../telegram/adapter'
import type { Logger } from '../util'
import { sessionFor } from './dirs'
import { FIRST_ACCOUNT_DIR } from './ids'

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
}

export class AccountManager {
  private readonly runtimes = new Map<number, AccountRuntime>()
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
      default:
        return
    }
  }

  /**
   * The account row is the switcher's data, so it learns who signed in. TDLib
   * has no "my profile" event; `authorizationStateReady` carries it once.
   */
  private rememberProfile(runtime: AccountRuntime, me: Self): void {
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
   * Starts every account's client.
   *
   * Development is the exception: the mock adapter serves one fixture identity,
   * so a second instance would present the same demo account twice. Only the
   * active row starts there, and a mock second account is a UI fixture that does
   * not exist yet.
   */
  async startAll(): Promise<void> {
    const runtimes = this.all()
    const startable =
      runtimes[0]?.adapter.kind === 'mock'
        ? runtimes.filter((runtime) => runtime.account.id === this.activeId)
        : runtimes
    const results = await Promise.allSettled(startable.map((runtime) => runtime.adapter.start()))
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        const id = startable[index]?.account.id ?? 0
        this.deps.logger.error(
          `account ${id} failed to start:`,
          result.reason instanceof Error ? result.reason.message : String(result.reason),
        )
      }
    })
  }

  /** The proxy in force is one decision, but every client needs the answer. */
  async setProxy(config: ProxyConfig | null): Promise<void> {
    await Promise.allSettled(this.all().map((runtime) => runtime.adapter.setProxy(config)))
  }

  async stopAll(): Promise<void> {
    await Promise.allSettled(this.all().map((runtime) => runtime.adapter.stop()))
  }
}
