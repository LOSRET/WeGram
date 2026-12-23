---
title: Stickers, emoji and expression picker (表情 / 贴纸 / TGS / 自定义表情)
aliases: 表情, 表情面板, 表情包, 贴纸, 贴纸包, 贴纸管理, 最近使用, 搜索表情, 自定义表情, 动态表情, 大表情, 折叠表情面板, 收起表情面板, 展开表情面板, 表情面板折叠, picker.folded, emoji, emojis, sticker, stickers, sticker set, sticker sets, TGS, WebM, WebP, ThorVG, lottie, ExpressionPicker, StickerRenderer, StickerGrid, StickerCanvasLayer, StickerSetBox, CustomEmoji, stickers:sets, stickers:set, stickers:installed, stickers:changeSet, stickers:customEmoji, messages:sendSticker, ui:getRecentEmoji, ui:saveRecentEmoji, ui:getPickerFolded, ui:setPickerFolded
recipes: add-ipc-command, add-protocol-field, add-persisted-setting, add-ui-feature
---

# Stickers, emoji and expression picker

## 先看哪里

- **Contract first.** `packages/protocol/src/stickers.ts` defines `StickerFormat` (`webp`, `tgs`, `webm`), `Sticker`, `StickerSetSummary`,
  `StickerSet`, `InstalledStickerSet` and `CustomEmojiSticker`. Sticker media fields live on `MessageMedia` in `dto.ts`
  (`stickerFormat`, `stickerThumbFormat`, `stickerEmoji`, `stickerSetId`, `soundFileId`, `premiumEffectFileId`/`premiumEffectUrl`);
  `channels.ts`/`events.ts` own `stickers:*`, `messages:sendSticker`, recent-emoji and `evt:stickerSets`.
- **Picker and send path.** `apps/desktop/src/renderer/src/components/composer/ComposerCard.tsx` mounts
  `components/ExpressionPicker.tsx` for both chat and comment input. `ExpressionPicker.tsx` owns tabs, search and `最近使用` via
  `picker/useRecentEmoji.ts`, `useStickerSets.ts`, `useActiveStickerSet.ts`, and its folded state via
  `picker/usePickerFolded.ts` (read by `ComposerCard` so the choice is loaded before the panel opens);
  `EmojiBody.tsx`, `EmojiGrid.tsx`, `SearchBody.tsx`, `StickerBody.tsx` and `PickerTabs.tsx` draw it. Emoji insert into the draft; a sticker calls `onSendSticker`, which
  `components/Composer.tsx` `sendSticker` sends through `messages:sendSticker`.
  The top-centre grabber folds the card to its 65 px handle + tab strip (`wx-picker--folded`; body unrendered, so the
  ThorVG canvas and WebM cells are unmounted); picking any tab while folded unfolds it. `picker.folded` lives in `ui.db`
  through `ui:getPickerFolded` / `ui:setPickerFolded` (default false; missing/corrupt is unfolded). The browser preview mirrors
  both channels in `lib/preview/ui.ts`.
- **Sets and management.** `stickers:sets` supplies tab summaries; a set tab asks `stickers:set` and caches it for that panel lifetime.
  Clicking a sticker message opens `components/StickerSetBox.tsx`, which fetches by `MessageMedia.stickerSetId` and writes
  `stickers:changeSet`. Settings → 数据与存储 → 贴纸包 is `components/settings/StickerManager.tsx` (`stickers:installed`, remove);
  its group starts folded (`wx-set-group__fold`, count + chevron) and only calls `stickers:installed` after it is expanded,
  so a large installed list cannot push 清理缓存 out of reach or cost an IPC round trip just to open 数据与存储.
- **Rendering path.** `components/message-list/MessageRow.tsx` routes sticker/emoji messages to `components/StickerRenderer.tsx`
  (WebP/TGS/WebM; lottie-web for TGS) or `components/StickerGrid.tsx` + `StickerCanvasLayer.tsx` (one shared ThorVG canvas).
  `components/CustomEmoji.tsx` draws inline custom emoji; `message-list/PremiumStickerEffect.tsx` overlays a Premium sticker's second TGS.
  Format/box/cache helpers are `lib/stickerFormat.ts`, `stickerMedia.ts`, `stickerBox.ts`, `tgs.ts`, `thorvg.ts`, `customEmoji.ts`,
  `emojiSound.ts` and `stickerSetLink.ts`.
- **Refresh and recents.** `App.tsx` receives `evt:stickerSets` -> `noteStickerSetsChanged()`; `store/slices/ui.ts` bumps
  `stickerSetsVersion`, which `useStickerSets.ts` watches. `ui:getRecentEmoji` / `ui:saveRecentEmoji` go through
  `main/ipc/handlers.ts` to `ui.db` as `app_settings['emoji.recent']`.

## 改动落点

- **Protocol and seam.** Put fields/DTOs in `packages/protocol/src/stickers.ts` and `dto.ts`, channel keys in `channels.ts`, events in `events.ts`;
  then extend `packages/adapter-contract/src/adapter.ts` and both adapters. Sticker-set ids, custom-emoji ids and `MessageEntity.customEmojiId`
  are int64 values and cross IPC as strings; `Sticker.fileId` is the numeric file id. `RECENT_EMOJI_LIMIT` lives in
  `packages/protocol/src/settings.ts` and is pinned against the renderer copy.
- **Fakes and fixtures.** `packages/mock-adapter/src/stickers.ts` owns install state, covers and custom-emoji lookup;
  `media.ts` (`buildStickerMessage`) and `sends.ts` build rows; `assets.ts`/`mock-assets.ts` generate files; `index.ts` wires events.
  Demo rows are in `packages/mock-fixtures/src/data.ts`. Browser preview uses
  `apps/desktop/src/renderer/src/lib/preview/fixtures.ts` (`PREVIEW_STICKERS` and helpers), `lib/preview/sends.ts` and the
  `stickers:*` cases in `lib/preview/index.ts`; change both fakes together.
- **TDLib mapping and actions.** `apps/desktop/src/main/telegram/tdlib/stickers.ts` owns `listStickerSets`, `installedStickerSets`,
  `getStickerSet`, `changeStickerSet`, `listCustomEmojiStickers`; `map/sticker.ts` maps formats/thumbnails. `map/content.ts` maps
  `messageSticker` (`set_id`, premium effect gating) and `messageAnimatedEmoji`; `map/entities.ts` maps `textEntityTypeCustomEmoji`.
  `actions/send.ts` `stickerContent`/`sendSticker` reads `mapper.stickerSizes` cached while mapping a set. `updates.ts` handles
  regular-set `updateInstalledStickerSets`; `tdlib/index.ts` emits `stickerSets` right after a successful `changeStickerSet`.
- **Main IPC and storage.** `apps/desktop/src/main/ipc/handlers.ts` routes `stickers:sets`, `stickers:set`, `stickers:installed`,
  `stickers:changeSet`, `stickers:customEmoji`, `messages:sendSticker` and `ui:get/saveRecentEmoji`; `main/telegram/events.ts` publishes
  `evt:stickerSets`. Recents are UI-only state in `main/store/ui-db.ts` via `uiDb.setSetting` (`emoji.recent`, max 10, invalid JSON -> `[]`).
- **Renderer store and pure rules.** `App.tsx` -> `store/slices/ui.ts` `noteStickerSetsChanged`/`stickerSetsVersion`. Keep
  `lib/emoji.ts`, `pickerTabs.ts`, `stickerBox.ts`, `stickerFormat.ts`, `stickerMedia.ts`, `stickerCanvasWindow.ts`, `stickerSetLink.ts`,
  `customEmoji.ts` (`chunkIds`) and `tgs.ts` guards React-free and tested. `lib/thorvg.ts` is the only ThorVG engine loader;
  `lib/customEmoji.ts` is the only custom-emoji session cache/batcher. Do not move catalog, search, recent-order, format or geometry
  rules into components.
- **Renderer components.** `ExpressionPicker.tsx` + `picker/*` own picker state; `StickerRenderer.tsx` owns single-sticker format dispatch
  and lottie/WebM loops; `StickerGrid.tsx` + `StickerCanvasLayer.tsx` own grids and the shared canvas; `StickerSetBox.tsx` owns the pack
  box and copy/share/archive/remove; `StickerManager.tsx` owns settings removal; `CustomEmoji.tsx`, `PremiumStickerEffect.tsx`,
  `MessageRow.tsx` and `RichText.tsx` consume them. Emoji font assets/styles (`styles/font.css`, `styles/tokens.css`) belong to the
  emoji-font build.
- **Tests and fixtures.** `apps/desktop/src/main/telegram/tdlib/stickers.test.ts`, `tdlib/map/sticker.test.ts`,
  `packages/mock-adapter/src/stickers.test.ts` + `media.test.ts`,
  `apps/desktop/src/renderer/src/lib/{emoji,stickerFormat,stickerMedia,stickerBox,stickerCanvasWindow,customEmoji,stickerSetLink,tgs}.test.ts`
  and `apps/desktop/scripts/limits-contract.test.ts`; update mock fixtures and preview helpers with any new set/format/emoji shape.

## 约束与坑

- **Thumbnail format is not sticker format.** TDLib serves a static WebP/JPEG thumbnail even for TGS/WebM stickers.
  `lib/stickerFormat.ts` `resolveStickerFormat(media, preview)` must choose `stickerThumbFormat`/`thumbFormat` for previews; routing a
  thumbnail by `stickerFormat` breaks whole packs (lottie receives WebP or `<video>` cannot decode it). `lib/stickerMedia.ts` carries
  both ids/formats; show the static thumbnail until the real animation is ready.
- **TGS is untrusted input.** `lib/tgs.ts` rejects compressed data > 2 MB, decompressed JSON > 8 MB, expansion > 80× and non-Lottie JSON;
  decoded objects/text use 24-entry LRUs and failed URLs cool down 60 s. Both lottie-web and ThorVG consume the guarded result
  (`loadTgsAnimation`/`loadTgsText`). In `StickerRenderer.tsx` `TgsSticker`, async decode completion reads `activeRef.current`, never the
  render-time prop; `setSubframe(false)` and `playback="once"` keep animated emoji mounted so scrolling back does not replay them.
- **Grids use one ThorVG canvas; transcript uses lottie-web.** `StickerGrid.tsx` always renders cells and adds `StickerCanvasLayer.tsx`
  for TGS packs. The layer parses two screens around the scroller, drops at three screens, parses at most two at a time with main-thread
  yields, waits 120 ms after scrolling, paints at 30 fps, and saves a cell's last frame before release. Each TGS cell takes its own
  `media` owner lease. WebM cells stay DOM `<video>` elements (ThorVG cannot decode video); if `loadThorvg()` fails, the grid falls
  back to static thumbnails and hover animation. Keep wasm via `virtual:thorvg-wasm` (`apps/desktop/vite-thorvg-wasm.ts`, inlined `data:`
  URL) and `'wasm-unsafe-eval'` in `apps/desktop/src/renderer/index.html`; never turn a pack back into N lottie players.
- **Int64 ids stay strings, and artwork has fallbacks.** Compare/send sticker-set ids and custom-emoji ids as strings.
  `getCustomEmojiStickers` returns only known ids in arbitrary order, so `stickers.ts` keys results by `full_type.custom_emoji_id`,
  never position. `lib/customEmoji.ts` batches lookups in ~16 ms frames, chunks of 200, caches documents for the session and leaves
  failures uncached; `CustomEmoji.tsx` shows the base glyph until art is on disk. A Premium effect is a second TGS shipped only when both
  `is_premium` and `full_type.premium_animation` exist: 1.49× decoration, one pass, not a hit target, hides silently when bad/missing.
- **Set state is server-owned and event-driven.** `getInstalledStickerSets` can answer from a partial cache and then update, so
  `useStickerSets.ts` refetches on `evt:stickerSets`; `StickerSetBox.tsx` updates or closes from its own `changeStickerSet` answer. Adapter tab
  cover order is set thumbnail -> first sticker -> `covers[0]`; do not assume `thumbnail` is always present. `changeStickerSet` uses
  `{installed}` + optional `{archived}`: remove is `installed:false`, archive is `installed:true, archived:true`, adding an archived pack
  sets `installed:true, archived:false`. The adapter emits its own `stickerSets` event after the call because TDLib's update can lag.
  Removing/archiving keeps already-sent messages' artwork (file ids). Validate user-controlled set names with `lib/stickerSetLink.ts`
  before copying/sharing `t.me/addstickers/<name>`.
- **Emoji are a font; recent emoji is the only picker preference.** `styles/tokens.css` puts `WeGram Emoji` first in `--wx-font` and
  `styles/font.css` declares it, so composer, bubbles and picker draw the same Unicode glyph. `scripts/emoji-font.py` deliberately excludes ASCII
  digits, `#` and `*` from the cmap (keycap components would hide numbers); never add them back. Rebuild with `scripts/emoji-art.py`
  then `scripts/emoji-font.py` as one change. Emoji-only text uses the large no-bubble glyph (`MessageRow`/`message-list/emoji.ts`);
  `kind: 'emoji'` (`messageAnimatedEmoji`) is a 112 px `StickerRenderer` with `playback="once"` and lazy click sound (`lib/emojiSound.ts`).
  There is no favorites/custom-set picker tab or recent-stickers store. Recents: max 10, deduped newest-first (`lib/emoji.ts`
  `mergeRecentEmoji`), stored under `emoji.recent`; keep `apps/desktop/scripts/limits-contract.test.ts` green.
  The fold preference is local UI state only (`picker.folded`), never account/Telegram state, and defaults to unfolded so
  absent rows keep the measured 464×464 behaviour. Folding is a React conditional render with a CSS height transition; do
  not gate body visibility on transition timing or rAF, and keep reduced-motion support in `stickers.css`.

## 验证

```powershell
pnpm vitest run apps/desktop/src/main/telegram/tdlib/stickers.test.ts apps/desktop/src/main/telegram/tdlib/map/sticker.test.ts packages/mock-adapter/src/stickers.test.ts packages/mock-adapter/src/media.test.ts apps/desktop/src/renderer/src/lib/emoji.test.ts apps/desktop/src/renderer/src/lib/stickerFormat.test.ts apps/desktop/src/renderer/src/lib/stickerMedia.test.ts apps/desktop/src/renderer/src/lib/stickerBox.test.ts apps/desktop/src/renderer/src/lib/stickerCanvasWindow.test.ts apps/desktop/src/renderer/src/lib/customEmoji.test.ts apps/desktop/src/renderer/src/lib/stickerSetLink.test.ts apps/desktop/src/renderer/src/lib/tgs.test.ts apps/desktop/scripts/limits-contract.test.ts
```

- `pwsh apps/desktop/scripts/launch-detached.ps1 -Mock`: open 表情, check `搜索`/emoji insertion/`最近使用` across restart, open an installed
  pack tab, trigger WebP/TGS/WebM cells, send a sticker, exercise `StickerSetBox` add/remove/archive and 贴纸管理 removal; page a large
  TGS pack while the composer stays open to see the shared canvas.
- Fold check: click the top-centre grabber, confirm the card shrinks to the 65 px strip (tabs usable, clicking a tab unfolds),
  close/reopen and restart Electron to confirm `picker.folded` persists; delete the row or write junk to confirm it opens unfolded.
- Use real Electron mock for `wx-media://` TGS fetches, WebM playback and ThorVG fallback; `pnpm web` serves fixture `data:` URLs and
  cannot prove the protocol path. `pnpm verify` is the final gate.

## 相关

- [Media pipeline and viewer](media.md), [Composer and sending](composer-sending.md), [Settings and preferences](settings.md).
