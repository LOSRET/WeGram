# WeGram

A Windows Telegram desktop client built with TDLib and Electron, styled after measured layout and dimensions from WeChat 4.x.

[中文](README.md) | [English](README.en.md)

> [!WARNING]
> This project is in early development: features, the IPC contract, and data structures are subject to change, and the installer has not yet been code-signed or test-installed. It is not intended for daily use or primary accounts.

## Overview

Sign-in runs in a standalone frameless window (280×373), defaulting to TDLib QR login with a fallback to phone number, verification code, and two-factor authentication. The first sign-in opens the main shell directly; subsequent launches with a restored session stop at the profile step before opening the main window. When credentials are absent, development builds fall back to the mock adapter.

The main window uses a three-column layout with light and dark themes and a native title-bar overlay (32 px). UI icons are extracted from the local WeChat client (`Weixin.dll`); measured dimensions and color tokens are recorded in `docs/HANDOFF.md`.

Implemented:

- Direct chats, groups, and channels with unread counts, message previews, avatars, and timestamps
- Anchored history paging (prepending preserves viewport position), send, reply, edit, delete, forward, persisted drafts, read receipts, typing indicators, and day/unread dividers
- Text entity rendering (bold, italic, monospace, code blocks, links, spoilers)
- Photo and file transfer with progress, thumbnails, and a standalone media viewer window (zoom, rotate, and save for images; speed, mute, and timeline controls for video)
- Sticker rendering (WebP, TGS, WebM) and sticker picker backed by `getInstalledStickerSets`
- Built-in proxy support (SOCKS5, HTTP, MTProxy), with passwords and secrets sealed via Windows DPAPI (`safeStorage`)
- Telegram Mini Apps in a standalone 560×780 window, accessible from reply keyboards, inline keyboards, bot menus, and `t.me/<bot>/<app>` links

Pending:

- Global and in-chat search
- Pinned chats
- Full settings page
- Code-signed installer and installation verification

Out of scope: voice/video calls, secret chats (E2E), multiple accounts, mobile clients, and Moments.

## Requirements

- Windows 10/11 x64 (currently validated on Windows only)
- Node ≥ 22 and pnpm 12 (pinned via `packageManager`)
- Personal Telegram `api_id` / `api_hash` from [my.telegram.org/apps](https://my.telegram.org/apps)
- Optional: SOCKS5, HTTP, or MTProxy endpoint

## Quick Start

Install dependencies and download the Electron binary (Electron 45 no longer downloads it during postinstall):

```powershell
pnpm install
pnpm electron:install
```

Run the renderer-only preview (no `.env` required; uses mock data):

```powershell
cd apps\desktop
pnpm web    # http://localhost:5174 (append ?perf=1 for the performance panel)
```

To connect a real account, provide personal credentials in `apps\desktop\.env` (gitignored):

```dotenv
TELEGRAM_API_ID=1234567
TELEGRAM_API_HASH=0123456789abcdef0123456789abcdef
WEGRAM_PROXY=socks5://127.0.0.1:7890
```

Do not reuse `api_id` / `api_hash` from official clients or other projects; doing so violates the Telegram API Terms and may result in account suspension. Release builds inline these values into the main-process bundle.

Start the desktop client:

```powershell
cd apps\desktop
pnpm dev
```

Alternatively, use the root launcher scripts (they reuse the existing session in `spikes\tdlib\data` and write logs to `.cache\app.log`):

```powershell
scripts\start-real.cmd          # builds automatically when out\ is missing
scripts\start-real.cmd build    # force a rebuild
scripts\start-test.cmd          # connect to test DCs (WEGRAM_TDLIB_TEST_DC=1)
```

Environment note: on the current development machine, Chromium's sandbox fails to initialize (Windows Insider + Kaspersky), and Electron must be launched outside the agent shell's job object. The scripts therefore invoke `apps\desktop\scripts\launch-detached.ps1 -NoSandbox`. `-NoSandbox` is strictly a local debugging workaround and must not be included in release builds.

## Environment Variables

| Variable | Description |
| --- | --- |
| `TELEGRAM_API_ID` / `TELEGRAM_API_HASH` | Real TDLib credentials; when absent, development builds fall back to the mock adapter and packaged builds refuse to start |
| `WEGRAM_ADAPTER=mock` | Forces the mock adapter even when credentials are set |
| `WEGRAM_TDLIB_DIR` | Overrides the session directory (shared by the app and `tdlib:smoke`) |
| `WEGRAM_PROXY` | Overrides the system proxy; supports `socks5://`, `http://`, and `mtproto://host:port?secret=...` |

## Commands

| Command | Description |
| --- | --- |
| `pnpm verify` | Full verification gate: `check:version → map:check → lint → typecheck → test → build` |
| `pnpm lint` | ESLint check including architecture rules (0 warnings) |
| `pnpm typecheck` | TypeScript checks for protocol, main/preload, and renderer |
| `pnpm test` / `pnpm test:watch` | Vitest suite for pure modules |
| `pnpm build` | Build output to `apps/desktop/out` |
| `pnpm format` / `pnpm format:check` | Prettier formatting and verification |
| `pnpm dev` | Alias for `cd apps\desktop; pnpm dev` |
| `cd apps\desktop; pnpm web` | Renderer-only browser preview |
| `cd apps\desktop; pnpm tdlib:smoke` | Read-only TDLib check (`getMe` / `getChats` / history paging) |
| `cd apps\desktop; pnpm ui:db-check` | `ui.db` self-check |
| `pwsh apps\desktop\scripts\launch-detached.ps1 -NoSandbox -Mock` | Launch Electron detached from the job object (mock mode) |

## Repository Layout

```text
WeGram/
├─ apps/desktop/
│  ├─ src/main/                  Electron main process
│  │  ├─ telegram/adapter.ts     re-exports the adapter-contract interface
│  │  ├─ telegram/tdlib/         only directory permitted to import tdl / prebuilt-tdlib
│  │  ├─ windows.ts              window factory, title-bar theme, external-link allowlist
│  │  ├─ ipc/                    IPC routing, zod validation, AppError normalization
│  │  ├─ media/                  wx-media:// protocol and token registry
│  │  ├─ store/                  ui.db (drafts/theme/scroll anchors) and settings.json (pre-window config)
│  │  └─ security/               credentials sealed via safeStorage
│  ├─ src/preload/               window.tg allowlisted bridge
│  └─ src/renderer/              React 19 + Tailwind v4 UI
├─ packages/protocol/            IPC contract (zod DTOs, literal channel tables, AppError)
├─ packages/adapter-contract/    TelegramAdapter interface and event definitions
├─ packages/mock-adapter/        development mock adapter
├─ packages/mock-session/        pure mock session rules (shared with browser preview)
├─ packages/mock-fixtures/       demo account fixtures
├─ docs/                         design docs, handoff notes, and agent routing
├─ spikes/tdlib/                 TDLib probes and local session (not committed)
└─ scripts/                      launcher and verification scripts
```

Architecture boundaries enforced by ESLint and contract checks:

- Only `src/main/telegram/tdlib/**` may import `tdl` / `prebuilt-tdlib`; `node:sqlite` is restricted to `main/store/ui-db.ts`.
- Raw TDLib JSON does not reach the renderer; IPC payloads are defined in `packages/protocol` first.
- IPC channel names must be literals; every event carries `seq`, and gaps trigger renderer resynchronization.
- Local media is served via `wx-media://f/<token>`; filesystem paths are never exposed to the renderer.
- Passwords and MTProxy secrets cross IPC only as `'***'` and are sealed in the main process via DPAPI.

## Tech Stack

| Layer | Choice |
| --- | --- |
| Shell | Electron 45 |
| UI | React 19, Tailwind v4, Zustand 5, TanStack Query 5, `@tanstack/react-virtual` |
| Animated stickers | `lottie-web` |
| Protocol | TDLib (`tdl` 8 + `prebuilt-tdlib`) |
| Local state | `node:sqlite` (`ui.db`; message storage is handled by TDLib) |
| Build | electron-vite 6 / Vite 8 / TypeScript 5.9 |
| Checks | ESLint 10, Prettier 3, Vitest 5 |

## Documentation

- `docs/技术方案.md`: architecture, design decisions, and module specifications (Chinese)
- `docs/HANDOFF.md`: current state, environment and commands, measured WeChat 4.x tokens/dimensions, known issues, and next steps
- `spikes/tdlib/RESULTS.md`: measured TDLib behavior and packaging constraints on Windows
- `CLAUDE.md` / `AGENTS.md`: coding standards and directory boundaries

## Disclaimer and License

This is a personal, educational project with no affiliation to Telegram or Tencent. Released under the MIT License; see [LICENSE](LICENSE).
