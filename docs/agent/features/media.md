---
title: Media pipeline and viewer (图片 / 视频 / 文件 / 查看器 / 语音消息)
aliases: 图片, 图片消息, 视频, 视频消息, 文件消息, 发送文件, 发送图片, 上传文件, 下载文件, 取消上传, 媒体, 语音消息, 发语音, 录语音, 查看大图, 图片和视频, 查看器, 媒体查看器, 相册, viewer, media pipeline, wx-media, media:send, media:download, media:cancel, media:stream, media:sendAlbum, messages:sendVoice, ViewerItem, MediaBubble, MediaViewer
recipes: add-ipc-command, add-protocol-field, add-send-type, add-ui-feature, add-window
---

# Media pipeline and viewer

## 先看哪里

- **Contract first.** `packages/protocol/src/dto.ts` owns `messageMediaSchema` (`MessageMedia`: file ids, size table, duration, sticker fields, local URLs,
  `minithumbnail`); `viewer.ts` owns `ViewerItem`/`ViewerState`; `voice.ts` owns the recorded OGG request. `channels.ts` wires `media:*`, `messages:sendVoice`
  and `viewer:*`; `events.ts` wires `evt:file` and `evt:mediaCleared`; `packages/adapter-contract/src/adapter.ts` is the seam both adapters implement.
- **Receive path.** `apps/desktop/src/main/telegram/tdlib/map/content.ts` dispatches TDLib media into `map/media.ts` builders (`photoMedia`, `videoMedia`,
  `documentMedia`, `voiceMedia`); `map/message.ts` adds `albumId`. Downloaded files become `wx-media://f/<token>` through `main/media/registry.ts`, and
  `tdlib/updates.ts` turns `updateFile` into `evt:file`.
- **Bubble path.** `components/message-list/MessageRow.tsx` and `AlbumBubble.tsx` render `components/MediaBubble.tsx` (`PhotoBubble`, `VideoBubble`,
  `AnimationBubble`, `FileBubble`) or `components/VoiceBubble.tsx`. `lib/media.ts` owns requests, owner leases and URL/progress hooks;
  `lib/mediaVariant.ts`, `lib/mediaPriority.ts`, `lib/mediaBox.ts` and `lib/albumLayout.ts` are pure rules.
- **Send path.** `components/Composer.tsx` (`attach`, `sendVoice`) drives `media:pick`, `media:send`, `media:sendAlbum` and `messages:sendVoice`;
  `lib/attachKind.ts` classifies picks and `lib/albumSend.ts` decides when picks form one album. `components/composer/useVoiceRecording.ts` and
  `lib/voice/recorder.ts` / `lib/voice/oggOpus.ts` produce the voice clip.
- **Viewer path.** `lib/viewer.ts` (`buildViewerStrip`, `viewerItemFromMedia`) and `lib/viewerSource.ts` hand a strip to `viewer:open`;
  `apps/desktop/src/main/viewer.ts` opens the `#viewer` window whose renderer is `components/viewer/MediaViewer.tsx`. `useViewerItem.ts` selects or streams
  the file; `VideoCanvas.tsx`, `useViewerZoom.ts`, `viewerActions.ts` and `useViewerVolume.ts` own playback and actions. The player bar's buffered
  shading reads `<video>.buffered` through `lib/player.ts` (`bufferedSpans`, `mergeBufferedSpans`), not the file-transfer percentage; `main/viewer-buffer.ts`
  remembers the merged runs across viewer reloads for the life of the process.

## 改动落点

- **Protocol and seam.** Add fields in `packages/protocol/src/dto.ts`, `viewer.ts` or `voice.ts`; add command keys/schemas to `channels.ts` and events to
  `events.ts` before consumers use them. Extend `packages/adapter-contract/src/adapter.ts` and implement the same methods in both adapters. Never build
  channel names by concatenation or pass raw TDLib JSON to the renderer.
- **Fakes and fixtures.** `packages/mock-adapter/src/media.ts` (`buildMediaMessage`, `buildAlbumMessages`, `buildVoiceMessage`), `sends.ts`, `assets.ts` and
  `effects.ts` model sends and progress; demo rows live in `packages/mock-fixtures/src/data.ts`. `apps/desktop/src/renderer/src/lib/preview/media.ts`
  serves fixture `data:` URLs and cannot send local files; `lib/preview/viewer.ts` fakes the viewer in a route.
- **TDLib mapping and actions.** `apps/desktop/src/main/telegram/tdlib/map/content.ts` and `map/media.ts` map new content/fields; `map/message.ts` maps
  album identity. `tdlib/actions/send.ts` owns `mediaContent`, `sendAlbum`, `voiceContent` and `sendVoice`; `tdlib/actions/files.ts` owns `fetchFilePath`,
  `beginStream`, `downloadedPrefix`, `downloadFile`, `cancelDownload`; `tdlib/index.ts` and `send-api.ts` bind the seam; `updates.ts` handles `updateFile`.
- **Main IPC, protocol and window.** `apps/desktop/src/main/ipc/handlers.ts` routes `media:pick`, `media:download`, `media:cancel`, `media:stream`,
  `media:open`, `media:send`, `media:sendAlbum`, `messages:sendVoice` and `viewer:*`. `main/media/registry.ts` mints tokens, `protocol.ts` is the one
  `wx-media` handler, `stream.ts` the pure byte pump, `leases.ts` the holder ledger, `voice-file.ts` the temp OGG store. `main/viewer.ts` and
  `viewer-size.ts` own the viewer window; `main/index.ts` registers the scheme before `app.whenReady()`, reloads the viewer after `evt:mediaCleared`, and
  grants microphone permission to the shell only. `main/store/ui-db.ts` persists `viewer_volume`.
- **Renderer store and pure rules.** `App.tsx` feeds the shell store from `evt:file` (`setMediaProgress`) and `evt:mediaCleared` (`clearMediaUrls`);
  `store/slices/media.ts` holds `mediaUrls`/`mediaProgress`. Keep `lib/mediaVariant.ts`, `mediaPriority.ts`, `mediaBox.ts`, `albumSend.ts`, `albumLayout.ts`,
  `viewer.ts`, `zoom.ts`, `player.ts`, `voice/oggOpus.ts`, `main/media/stream.ts` and `leases.ts` React/Electron-free and tested. `lib/media.ts` is the one
  owner-keyed request dedupe/cancel layer (250 ms release grace).
- **Renderer components.** Own bubbles in `components/MediaBubble.tsx`, `VoiceBubble.tsx` and `message-list/AlbumBubble.tsx` (`rows.ts` folds albums);
  sending in `Composer.tsx` and `composer/useVoiceRecording.ts`; the viewer in `components/viewer/*` (`MediaViewer`, `useViewerItem`, `useViewerZoom`,
  `VideoCanvas`, `ViewerToolbar`, `ViewerGrid`, `viewerActions`, `useViewerVolume`). A new send kind must land in composer classification, bubble, viewer
  item and fixtures together.
- **Single owners.** Only adapters/mocks call `registerMediaFile`/`registerStreamFile`; `protocol.ts` resolves tokens and never request paths.
  `main/media/leases.ts` plus `lib/media.ts` own transfer ownership; `lib/viewer.ts` owns strip membership; `lib/mediaVariant.ts` owns size selection;
  `lib/albumLayout.ts` owns album geometry. Do not reimplement those rules as component branches.
- **Tests and fixtures.** `apps/desktop/src/main/media/*.test.ts` (`stream`, `leases`, `image-size`, `video-meta`, `voice-file`), `main/viewer-size.test.ts`, `main/viewer-buffer.test.ts`,
  `apps/desktop/src/renderer/src/lib/{player,mediaVariant,mediaPriority,mediaBox,viewer,albumSend,albumLayout}.test.ts`, `lib/voice/oggOpus.test.ts`,
  `components/viewer/viewerMenu.test.ts` and `packages/mock-adapter/src/media.test.ts`; extend fixtures and these tests with any new send kind.

## 约束与坑

- **Opaque media only.** The renderer receives only `wx-media://f/<token>` (or a preview `data:` URL), never a filesystem path or `file://`. The scheme is
  registered privileged before `app.whenReady()`, and `apps/desktop/src/renderer/index.html` keeps `wx-media:` in `img-src`, `media-src` and `connect-src`.
  `main/media/protocol.ts` resolves opaque tokens, sends `access-control-allow-origin: *`, and preserves Range (`200`/`206`/`416`) so video can seek;
  unknown tokens are 404, never a request path.
- **The streaming file is sparse.** Never read `stat().size` as available bytes: `main/media/protocol.ts` calls `adapter.downloadedPrefix`
  (`getFileDownloadedPrefixSize`). `tdlib/actions/files.ts` `beginStream` must poll `getFile` (100 ms, 4 s cap) because the first `downloadFile` answer
  predates the queued transfer and can have an empty path or zero size. `main/media/stream.ts` reads 256 KB chunks, polls every 40 ms, nudges on the first
  stall and every second, and fails after about 36 s of silence; a new offset re-targets the download (seek).
- **Leases are per owner.** Both `media:download` and `media:stream` name an owner; only `drop()` returning true in `main/media/leases.ts` may call
  `cancelDownload`. Shell and viewer are separate renderers with separate stores, so neither may cancel the other. In `lib/media.ts` one owner holds one
  file, concurrent calls dedupe by owner, and release waits 250 ms for StrictMode/virtual-row remounts. `StickerCanvasLayer` needs one owner per cell too.
- **Bubble policy protects scroll and bandwidth.** Photos choose the smallest `media.sizes` variant covering `box × devicePixelRatio`
  (`lib/mediaVariant.ts`) unless that exact file already has `localUrl`; `thumbFileId` sharpens first and `minithumbnail` paints immediately. `fileId`
  stays the largest for viewer/save/copy, so `MediaBubble.mediaAt` removes another variant's `localUrl`. Half-screen `useInView` arms downloads and leaving
  releases them. Video bubbles fetch only the poster; ordinary clips stream in the viewer, while `isAnimation` (Telegram GIF) streams inline muted and
  looped. Reserve the box before load so the virtualised row does not jump.
- **Cache invalidation is all-at-once.** TDLib reports `optimizeStorage` deletions only as size/count, so main publishes `evt:mediaCleared`; `App.tsx` calls
  `clearMediaUrls()` and visible bubbles and stickers ask again. The viewer is its own window/store, so main calls `reloadViewer()` instead of delivering
  that event. Never keep an entry "in case it is still there".
- **Send fallbacks and albums.** `lib/attachKind.ts` makes 图片与视频 extensions photo/video and 发送文件 always document. `tdlib/actions/send.ts`
  `mediaContent` probes image pixels (`main/media/image-size.ts`) and MP4/MOV `moov` metadata (8 MB cap in `main/media/video-meta.ts`); an unmeasurable
  photo/video falls back to document. Albums are 2–10 photos/videos only; if any video falls back to document, the whole batch is sent as separate
  messages. `messages:cancelSend` deletes only the pending row (`deleteMessages(revoke:false)`); never flip it to failed locally.
- **Voice files outlive the IPC call.** The renderer records 48 kHz mono Opus and muxes OGG itself (`lib/voice/recorder.ts`, `oggOpus.ts`), then sends
  base64 over `messages:sendVoice`. Main writes `userData/voice/voice-*.ogg`; TDLib uploads from that path after `sendMessage` returns, so delete only on
  failure and prune files older than 6 h at startup (`main/media/voice-file.ts`). Microphone permission is granted to the shell window only (`main/index.ts`).
- **Viewer lifetime and geometry.** `main/viewer.ts` is deliberately an unowned plain top-level window: the shell hides/shows it with its own
  minimize/restore, closes it on teardown, and raises itself explicitly for `定位到聊天位置` while leaving the viewer open. `.wx-viewer__image` must keep
  `flex: none; max-width: none; max-height: none` so zoom can outgrow the canvas, and only the full image's `onImageLoad` sets zoom dimensions, never
  `previewUrl`. Volume persists through `ui:getViewerVolume`/`ui:setViewerVolume`; mute is per window; animated GIFs loop without a transport bar.
- **Video buffer shading.** The timeline paints three white levels in order: base track `--wx-player-track`, every known buffered range in
  `--wx-player-buffered`, then played in `--wx-player-played`. `bufferedSpans` normalizes, clamps and merges live `<video>.buffered` ranges (including
  disjoint ranges after seek) and returns none while duration is unknown; `VideoCanvas` refreshes on metadata/duration/loadeddata/progress/timeupdate/
  suspend/seek. `mergeBufferedSpans` unions live runs with the remembered set and keeps the previous array when nothing changed, so only real additions
  trigger `viewer:setBuffered`. Never substitute the file-transfer ratio for the decodable buffer.
- **Remembered buffer runs.** Main's `viewerBufferedCache` (LRU, 256 files, process memory only) lets a reopened viewer paint runs the previous `<video>`
  had loaded before TDLib serves them again: `VideoCanvas` reads `viewer:getBuffered` per file id and merges it with live runs. `viewer:setBuffered`
  writes the union back after each real change. Clear the cache on `evt:mediaCleared` and account activation; never persist it to `ui.db`, and never
  treat it as proof a range is still in the element's own buffer.
- **Video loading hint.** Starting, resuming or stalling a stream (`loadstart`/`waiting` while the element lacks future data) shows the centered
  `.wx-viewer__buffering` status: the shared `.wx-spinner` ring plus `加载中…`. It clears on `playing`/`canplay`, pause, ended or error, never takes
  pointer events, and keeps the player bar visible while it is up. Colours are the shared `--wx-player-loading-*` tokens.

## 验证

```powershell
pnpm vitest run apps/desktop/src/main/media apps/desktop/src/main/viewer-size.test.ts apps/desktop/src/main/viewer-buffer.test.ts apps/desktop/src/renderer/src/lib/player.test.ts apps/desktop/src/renderer/src/lib/mediaVariant.test.ts apps/desktop/src/renderer/src/lib/mediaPriority.test.ts apps/desktop/src/renderer/src/lib/mediaBox.test.ts apps/desktop/src/renderer/src/lib/viewer.test.ts apps/desktop/src/renderer/src/lib/albumSend.test.ts apps/desktop/src/renderer/src/lib/albumLayout.test.ts apps/desktop/src/renderer/src/lib/voice/oggOpus.test.ts apps/desktop/src/renderer/src/components/viewer/viewerMenu.test.ts packages/mock-adapter/src/media.test.ts
```

- `pwsh apps/desktop/scripts/launch-detached.ps1 -Mock`: send single/multiple 图片与视频 and a 发送文件, record/send and play 语音, watch upload progress
  and 取消上传, then open photo/video, zoom/pan/rotate, toggle 预览, save/copy and `定位到聊天位置`. Check Range seek and `wx-media://` in real Electron;
  the browser preview (`pnpm web`) cannot send local files and has no `wx-media://` handler.
- `cd apps\desktop; pnpm tdlib:test-dc:media` exercises TDLib upload, mixed-album and cancel-upload on a test-DC session when a real MP4 is available.
- `pnpm verify` is the final gate.

## 相关

- [Composer and sending](composer-sending.md), [Stickers, emoji and expression picker](stickers-emoji.md), [Settings and preferences](settings.md).
