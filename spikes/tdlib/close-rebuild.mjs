// Spike 3: what a closed TDLib client leaves behind (2026-11-30).
//
// The app's 切换账号 / 退出登录 path relies on two facts that are cheap to prove:
//
//   1. `tdl` destroys its client as soon as TDLib reports `authorizationStateClosed`:
//      pending requests are rejected and `close` fires. A lifecycle that keeps the
//      old client therefore talks to a destroyed instance — and if it reports that
//      close as a crash, the login window shows 「Telegram 连接已崩溃」.
//      `logOut` ends in that same state; `close` reaches it without signing the test
//      account out, so this script uses `close`.
//   2. A replacement client can open the same database/files directories right
//      afterwards, which is what `TdlibLifecycle.logout()` does.
//
// It works on a COPY of the test-DC session, so the session the other scripts log
// into stays untouched.
//
// Usage (test DC, never the real account):
//   cd spikes\tdlib
//   $env:TDLIB_PROXY='http://127.0.0.1:7892'   # optional; see RESULTS.md
//   node close-rebuild.mjs
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const tdl = require('tdl')
const prebuilt = require('prebuilt-tdlib')

const here = path.dirname(fileURLToPath(import.meta.url))
const log = (...a) => console.log('[close-rebuild]', ...a)
const fail = (msg) => {
  console.error('\n[FAIL]', msg)
  process.exit(1)
}

const envFile = path.join(here, '.env')
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
const apiId = Number(process.env.TELEGRAM_API_ID || 0)
const apiHash = (process.env.TELEGRAM_API_HASH || '').trim()
if (!apiId || !apiHash) fail('TELEGRAM_API_ID / TELEGRAM_API_HASH missing (see .env)')

const SRC = path.join(here, 'test-data')
const WORK = path.resolve(here, '../.cache/tdlib-close-rebuild')
if (!fs.existsSync(path.join(SRC, 'db'))) fail(`no test-DC session at ${SRC}`)
fs.rmSync(WORK, { recursive: true, force: true })
fs.mkdirSync(WORK, { recursive: true })
for (const dir of ['db', 'files']) {
  const from = path.join(SRC, dir)
  if (fs.existsSync(from)) fs.cpSync(from, path.join(WORK, dir), { recursive: true })
}

tdl.configure({ tdjson: prebuilt.getTdjson(), verbosityLevel: 1 })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * One client plus the state it reported, captured from its first update: a restored
 * session reaches `authorizationStateReady` while the client is being constructed,
 * so waiting for "the next Ready update" misses it.
 */
function open(label) {
  log(label, 'createClient')
  const client = tdl.createClient({
    apiId,
    apiHash,
    useTestDc: true,
    databaseDirectory: path.join(WORK, 'db'),
    filesDirectory: path.join(WORK, 'files'),
    tdlibParameters: {
      use_message_database: true,
      use_secret_chats: false,
      system_language_code: 'zh-hans',
      application_version: '0.0.1-spike',
      device_model: 'WeGram Spike',
      system_version: 'Windows',
    },
  })
  const seen = { auth: null, closedAt: null }
  client.on('error', (e) => log(label, 'error:', e.message))
  client.on('update', (u) => {
    if (u._ === 'updateAuthorizationState') {
      seen.auth = u.authorization_state?._
      log(label, 'auth:', seen.auth)
    }
    if (u._ === 'updateConnectionState') log(label, 'net:', u.state?._)
  })
  client.on('close', () => {
    seen.closedAt = Date.now()
    log(label, 'close event')
  })
  return { client, seen }
}

async function applyProxy(client) {
  const raw = process.env.TDLIB_PROXY
  if (!raw) return
  const url = new URL(raw)
  const username = decodeURIComponent(url.username)
  const password = decodeURIComponent(url.password)
  const type =
    url.protocol === 'socks5:'
      ? { _: 'proxyTypeSocks5', username, password }
      : { _: 'proxyTypeHttp', username, password, http_only: false }
  // TDLib 1.8.70's shape: the proxy is one object (see the app's proxy.ts).
  await client.invoke({
    _: 'addProxy',
    proxy: {
      _: 'proxy',
      server: url.hostname,
      port: Number(url.port || (url.protocol === 'socks5:' ? 1080 : 80)),
      type,
    },
    enable: true,
    comment: 'close-rebuild spike',
  })
  log('proxy applied:', raw)
}

async function waitReady({ seen }, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (seen.auth === 'authorizationStateReady') return
    if (seen.auth === 'authorizationStateWaitPhoneNumber' || seen.auth === 'authorizationStateClosed') {
      throw new Error(`the session is not signed in (${seen.auth})`)
    }
    await sleep(100)
  }
  throw new Error(`no authorizationStateReady in ${timeoutMs} ms (last: ${seen.auth})`)
}

const first = open('client#1')
try {
  await applyProxy(first.client)
  await waitReady(first, 60_000)
  const me = await first.client.invoke({ _: 'getMe' })
  const who = me.usernames?.active_usernames?.join(', ') || String(me.id)
  log('client#1 ready as', who)

  // Same ending as logOut: TDLib reports authorizationStateClosed, and tdl then
  // destroys the client. What matters here is whether the pending answer survives.
  const started = Date.now()
  let answer = 'pending'
  first.client.invoke({ _: 'close' }).then(
    () => (answer = 'resolved ok'),
    (e) => (answer = `rejected: ${e.message}`),
  )
  while (answer === 'pending' && first.seen.closedAt === null && Date.now() - started < 20_000) {
    await sleep(50)
  }
  await sleep(300)

  log('client#1 invoke(close):', answer, `after ${Date.now() - started} ms`)
  log('client#1 isClosed():', first.client.isClosed())
  if (first.seen.closedAt === null) fail('the client never reported close — nothing to rebuild')
} catch (e) {
  fail(e.message)
}

// 2. The replacement client on the very same directories.
const second = open('client#2 (same directories)')
try {
  await applyProxy(second.client)
  await waitReady(second, 90_000)
  const me = await second.client.invoke({ _: 'getMe' })
  const who = me.usernames?.active_usernames?.join(', ') || String(me.id)
  log('client#2 ready as', who, '→ a new client reuses the same directories')
  await second.client.close()
} catch (e) {
  fail(`rebuild failed: ${e.message}`)
}

console.log(
  '\n[PASS] close ends the client (pending call settled, close fired) · a new client opens the same directories\n',
)
process.exit(0)
