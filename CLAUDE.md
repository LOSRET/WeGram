# CLAUDE.md

Guidance for coding agents in this repository. `AGENTS.md` is a symlink to this file.

## Find the context before editing

Do not read the whole handoff, design doc, or layer notes before changing something. Start
from the change and expand only where the evidence leads:

1. Run `pnpm where "<feature, Chinese UI phrase, symbol, or channel>"` (for example
   `pnpm where "回复键盘 one_time"`). It returns matching feature cards, change recipes, code
   candidates grouped by layer, related tests, and literal/channel hits. `pnpm where` with no
   query lists every card.
2. Read the matching `docs/agent/features/*.md` card first. It names the user-visible entry
   points, the vertical slice across protocol → adapter/main → renderer, the invariants that
   have already broken, and the narrow tests. Then read only the relevant recipe in
   `docs/agent/recipes/` and only the file ranges / symbols the card and query point to.
3. Read the concise layer guide for the layer you actually touch:
   `packages/protocol/AGENTS.md`, `apps/desktop/src/main/AGENTS.md`,
   `apps/desktop/src/renderer/AGENTS.md`. They hold the layer's ownership map and
   cross-cutting invariants; feature details live in the matching cards. The full pre-slim
   layer notes (main/renderer) are archived under `docs/agent/reference/` for on-demand lookup.
   The root rules below always apply.
4. `docs/agent/ROUTER.md` is the human-readable task router; `docs/agent/README.md` explains
   the lookup tool, card format, maintenance rules, and checks. If no card matches, use
   `pnpm where` on a likely symbol/channel, or search the code and then add a card when the
   area is likely to be touched again.
5. Reference material is on demand: `docs/技术方案.md` is the authoritative design (change
   the design there first when the product behaviour changes); `docs/HANDOFF.md` holds
   measured behaviour, UI metrics and dated history; `docs/archive/root-guide-2026-12-16.md`
   and `docs/agent/reference/*-layer-notes-full.md` are frozen pre-slim snapshots. Do not load
   them wholesale by default.

**Keep the map alive.** If a change alters a feature's entry points, data flow, or a
load-bearing invariant, update its feature card in the same change. If exported symbols,
top-level declarations or internal imports change, run `pnpm map:build` (the generated
`docs/agent/code-map.json` is checked by `pnpm map:check`). Do not put growing status/history
in this file: keep the root entry under 180 lines / 18 KB and put detail in a card or
reference. Keep every directory-level `AGENTS.md` under 140 lines / 18 KB. `pnpm map:check`
validates the generated map, links, frontmatter, required card headings, discovery from the
router, and the documented size budgets.

## Repository at a glance

pnpm workspace. W1 + W2 + the W3 main body are implemented; `docs/HANDOFF.md` §1 and §9 hold
the current state and gaps.

- `docs/技术方案.md` — authoritative Chinese design; change it before changing a designed behaviour.
- `packages/protocol` — IPC contract: zod DTOs, literal channel tables, `AppError`; exported straight from `src/index.ts`, no build step.
- `packages/adapter-contract` — the `TelegramAdapter` seam (`adapter.ts`: interface, `AdapterEvent`, `AdapterEmitter`); types plus a tiny emitter.
- `packages/mock-adapter` / `packages/mock-session` / `packages/mock-fixtures` — the fake adapter, the pure session rules shared with the browser preview, and the demo account both serve. Development only.
- `apps/desktop/src/main` — Electron main: adapter wiring, IPC, stores, media protocol, windows, tray/notifications, Mini App, proxy/lock.
- `apps/desktop/src/preload` — whitelisted `window.tg.invoke` / `window.tg.on`; the Mini App guest preload is separate (`preload/miniapp.ts`).
- `apps/desktop/src/renderer` — React 19 + Tailwind v4 UI; hash routes select the shell or a side window (`main.tsx`).
- `spikes/tdlib` — measured TDLib behaviour on this machine; packaging constraints in `RESULTS.md`.

## Non-negotiable rules

**Done and verification**

- `pnpm verify` is the gate: `check:version → map:check → lint → typecheck → test → build`. It must pass before reporting success. While iterating use the narrow command; when reporting say exactly what ran and what was skipped. A real-TDLib write is not proven until it ran on a test DC.
- `pnpm verify` covers pure tests only; UI/timing bugs are exercised through the mock adapter in the real Electron window or browser preview. Check the relevant card's verification section.

**Types and boundaries**

- Protocol first: a new field/channel goes into `packages/protocol` before it is used. A new IPC command goes into the `invokeChannels`/`invokeSchemas` tables (domain tables under `src/*.ts` are spread in); events into `eventChannels`/`eventSchemas` in `events.ts`. Never concatenate a channel name; preload whitelists literal names.
- Validate every external input at the boundary: IPC payloads through zod, TDLib JSON in `map/*`, media/TGS bytes as untrusted. No raw TDLib JSON reaches the renderer — map to protocol DTOs in the adapter.
- No non-null assertions (`x!`) and no `as` to silence the checker; narrow with a runtime check. No new `any`: use `unknown` plus a zod parse. Types are inferred from schemas (`z.infer`), no parallel interfaces and no `z.any()`.
- No empty `catch {}` and no catch that only logs. Errors cross boundaries as `AppError`; the renderer gets a code, not a stack. No `console.log` on shipped paths — use the existing logger/error channel.
- Only `apps/desktop/src/main/telegram/tdlib/**` may import `tdl`/`prebuilt-tdlib`; only `apps/desktop/src/main/store/ui-db.ts` may use `node:sqlite`; Electron/Node/TDLib imports are forbidden in the renderer. ESLint enforces these. Everything else talks to the `TelegramAdapter` seam.
- No new dependency without asking. No reuse of another app's Telegram api_id/api_hash.

**Privacy, storage and side effects**

- Password/MTProxy-secret values cross IPC only as `MASK` (`'***'`) and are stored through `main/security/secrets.ts` (DPAPI/safeStorage). 两步验证 passwords are write-only; 本地锁 stores only a scrypt hash, never a PIN.
- All SQL lives in `apps/desktop/src/main/store/ui-db.ts`; keep its DELETE-journaling and `UiDatabase.write()` recovery rules. `store/settings.ts` holds only what must exist before a window (proxy config incl. sealed secret, TDLib network options). UI-only state (drafts, theme, anchors, media cache, prefs) lives in `ui.db` through `main/store/prefs.ts` or the specific store methods.
- The renderer never sees a filesystem path: local media is `wx-media://f/<token>` minted only by adapters through `main/media/registry.ts`; `main/media/protocol.ts` resolves tokens, never request paths, and keeps Range support. A `wx-media` token may be a file id while TDLib downloads; it is not always a path.
- Every event carries `seq`; the renderer detects gaps and re-syncs. Account-scoped events use the account envelope/counter rules in `packages/protocol/AGENTS.md`.
- Keep long scroll panes on `components/OverlayScrollbar.tsx`; never gate content visibility on `requestAnimationFrame` alone (pair it with a timeout fallback). See the transcript and media cards for timing pitfalls.
- Auth/window lifetime follows authorization and the single window-factory/lifecycle rules: a user-driven sign-in opens the shell directly; a session restored at startup waits for the profile step; create the next window before closing the old one. See `features/login-accounts-windows.md`.
- TDLib writes never touch the real account: the session in `spikes/tdlib/data` is read-only (`getMe`/`getChats`/history only). Writes run on Telegram test DCs (`WEGRAM_TDLIB_TEST_DC=1` / `pnpm tdlib:test-dc*`, separate session dir) or on the mock adapter (`WEGRAM_ADAPTER=mock`, `-Mock`, browser preview). Credentials decide the real adapter; mock is development-only and refused in packaged builds.

**Code organisation**

- One file = one reason to change. Working size ~350 counted lines, hard cap 1100 (ESLint `max-lines`, blank/comment-only lines skipped). Core single-concern exemptions need all three: a reasoned `eslint-disable max-lines` header, a row in the layer `AGENTS.md`, and a design-doc note. Feature growth still splits.
- Split by responsibility, never by line count. Keep public import paths stable with directory indexes; no `utils.ts`/`helpers.ts` dumps. Pure rules (time, size, geometry, ordering, cacheability) go to React-free/Electron-free modules and get tests in the same change. Move comments with the code they explain.
- A split changes no behaviour/contract. A move updates the touched layer note, `docs/HANDOFF.md` §8, and the relevant feature card. Read `docs/HANDOFF.md` §8 before restructuring; do not undo deliberate dedupes (§8.4).
- Match surrounding style; every changed line traces to the request; no drive-by rename/reformat/refactor. Clean up only your own orphans; don't delete code you don't understand — surface the suspicion.

**Git and release**

- Commits are GPG-signed (`commit.gpgsign=true`); never pass `--no-gpg-sign`; verify `git log -1 --format=%G?` prints `G`. One logical change per commit, Conventional Commit messages; small fix on current branch, multi-file feature/refactor on a new branch. Only commit/push when asked.
- Root `package.json` is the only version source. Bump with `pnpm version X.Y.Z --no-git-tag-version && pnpm sync-version`; `check:version` fails on drift. Release packaging lives in `.github/workflows/release.yml` (push to `main` reads the version and publishes one GitHub release per new `v<version>`); `v*` tags and manual runs still work. `.github/workflows/test-build.yml` packages every pushed commit on any branch into a workflow artifact (version `<version>-<short sha>`, 14-day retention) and, on a regular push to `main`, refreshes the rolling pre-release tag `test`: the tag is force-moved to the pushed commit and its assets are replaced, so only the newest main build remains and it sorts at the top of the Releases page. A push that bumps `package.json` (HEAD vs HEAD~1) skips that pre-release refresh and leaves the versioned Release to `release.yml`. The installer has not been installed or code-signed by an agent.

## Environment quirks (Windows, this machine)

- Never start Electron from the agent shell: Chromium cannot initialise inside the job object. Use `pwsh apps/desktop/scripts/launch-detached.ps1 -NoSandbox` (`-Mock` for the fake adapter, `-RemoteDebugPort 9224` for CDP checks). `ELECTRON_RUN_AS_NODE=1` is set globally; remove it before launching Electron.
- Chromium's sandbox is broken on this machine for Electron 30/38/45; `--no-sandbox` is a local-only workaround, never ship it. Verify the sandboxed path on a clean machine before release.
- Electron 45 no longer downloads its binary from postinstall: fresh checkout runs `pnpm electron:install`. Electron 45's clipboard writes use async web `ClipboardItem`.
- pnpm 12 reads build-script permissions from `allowBuilds:` in `pnpm-workspace.yaml`. Installing needs full filesystem access (store/lock live outside workspace). Vite configs ignore `**/*.tmpdir/**` and `**/*.tmp`.
- TDLib's `tdjson.dll` cannot load from inside `app.asar` (electron-builder unpacks `@prebuilt-tdlib`/`prebuilt-tdlib`); TDLib data dirs live under `app.getPath('userData')` (`%APPDATA%\WeGram`). `TELEGRAM_API_ID`/`TELEGRAM_API_HASH` come from env, dev `.env`, or build-inlined values; packaged builds without them refuse to start rather than use the mock.

## Commands

```powershell
pnpm where "回复键盘 one_time"    # feature card + recipe + code candidates + tests
pnpm map:build                  # regenerate docs/agent/code-map.json after symbol/import changes
pnpm map:check                  # validate map, links, frontmatter, headings, budgets
pnpm verify                     # THE gate: check:version → map:check → lint → typecheck → test → build
pnpm lint / pnpm typecheck / pnpm test / pnpm build
pnpm install && pnpm electron:install
pnpm dev                        # Electron dev (use the detached launcher on this machine)
cd apps\desktop; pnpm web       # renderer-only preview at http://localhost:5174 (?perf=1 for W2 acceptance)
pwsh apps\desktop\scripts\launch-detached.ps1 -Mock   # Electron + mock adapter; logs in .cache/app.log
cd apps\desktop; pnpm ui:db-check / pnpm tdlib:smoke  # read-only local checks
cd apps\desktop; pnpm tdlib:test-dc / tdlib:test-dc:writes / tdlib:test-dc:media / tdlib:test-dc:topics / tdlib:test-dc:bot
```

Test-DC accounts must be created by an official app first (see archived root guide / `docs/HANDOFF.md` §3.4); test numbers `99966XYYYY` are dead. `WEGRAM_TDLIB_DIR`, `TDLIB_PROXY`, `SMOKE_DEBUG=1`, `WEGRAM_ADAPTER=mock`, `WEGRAM_TDLIB_TEST_DC=1` behave as documented in the archived guide and `docs/HANDOFF.md` §3.
