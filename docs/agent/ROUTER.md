# Task router

Start with the change, not with the whole repository. Run `pnpm where "<words from the request>"`
first; it matches the aliases below and searches the generated symbol map. Read the matched
feature card, then the relevant recipe and only the code/tests it points to. If the query
returns nothing, use this table to choose a card; if no card fits, search the code by symbol
and consider adding a card after the work.

## Feature cards

| If the request sounds like | Read this card |
|---|---|
| 登录、扫码登录、手机号登录、验证码、两步验证、退出登录、切换账号、多账号、启动失败、连接已崩溃、窗口怎么创建/关闭 | [Login, accounts and window lifecycle](features/login-accounts-windows.md) |
| 聊天列表、会话列表、置顶、免打扰、归档、未读、侧栏、左下角菜单、聊天右键菜单 | [Chat list and shell rail](features/chat-list.md) |
| 聊天记录、消息列表、气泡、虚拟滚动、滚动位置、未读分隔线、历史分页、消息菜单、置顶条、频道底栏 | [Transcript and message list](features/transcript-messages.md) |
| 输入框、发送消息、Enter/Ctrl+Enter、草稿、回复、编辑、转发、删除、重试、发送中转圈、@ 命令、语音录制、附件菜单 | [Composer and sending](features/composer-sending.md) |
| 图片、视频、文件、上传、下载、取消上传、wx-media、表情包外的媒体、图片和视频窗口、播放器、保存文件、语音消息的音频链路 | [Media pipeline and viewer](features/media.md) |
| 表情面板、最近使用、emoji、贴纸、贴纸包、TGS、WebM、自定义表情、动态表情、贴纸管理、ThorVG | [Stickers, emoji and expression picker](features/stickers-emoji.md) |
| 全局搜索、搜聊天、搜频道、搜消息、搜索面板、搜索分页、查找聊天内容、聊天文件筛选 | [Search](features/search.md) |
| 通讯录、联系人、资料卡、爱好/简介/用户名、备注、共同群聊、在线状态、头像、举报用户 | [Contacts and profile](features/contacts-profile.md) |
| 设置窗口、设置项、通用、消息通知、快捷键、数据与存储、隐私与安全、网络与代理、开机自启、角标、本地锁、截图、检查更新、清缓存、自动下载 | [Settings and preferences](features/settings.md) |
| 机器人、bot、命令列表、/start、回调按钮、alert、回复键盘、one_time、强制回复、内联查询、inline、机器人资料 | [Bots](features/bots.md) |
| 小程序、Mini App、Web App、web_app、TelegramWebviewProxy、小程序窗口、主按钮/返回按钮、云存储、生物识别、小程序菜单 | [Mini Apps](features/mini-apps.md) |
| 话题、论坛群、话题列表/标签、投票、测验、投票刷新、评论、频道评论区、评论权限、评论草稿/位置 | [Topics, polls and comments](features/topics-polls-comments.md) |

## Recipes by shape of change

| If the change is… | Follow this recipe |
|---|---|
| Add or change an IPC invoke command (or an event) and wire it through the adapter | [Add an IPC command](recipes/add-ipc-command.md) |
| Add a field to an existing DTO or change how an existing field is mapped | [Add or change a protocol field](recipes/add-protocol-field.md) |
| Add a new message content/send kind, or change an existing send path | [Add a send type](recipes/add-send-type.md) |
| Add a setting, preference, or persisted UI value | [Add a persisted setting](recipes/add-persisted-setting.md) |
| Add a renderer feature/component/pure rule | [Add a renderer feature](recipes/add-ui-feature.md) |
| Add a new frameless/top-level window or hash route | [Add a window](recipes/add-window.md) |

## Reading order

1. **Locate.** `pnpm where "<request>"`. The card's aliases are in its frontmatter; the
   generated half comes from TypeScript declarations, imports and test links.
2. **Read the card.** `## 先看哪里` gives the entry points; `## 改动落点` is the vertical
   slice; `## 约束与坑` is the part that is expensive to rediscover; `## 验证` is how to
   test narrowly. The card is a map, not a copy of the implementation.
3. **Choose the change shape.** For a new field/channel/send type/setting/window, open the
   matching recipe before editing. It lists every layer that must change together.
4. **Read only what you will touch.** Open target functions plus their direct types, call
   sites and tests. Open the relevant section of the layer note (protocol/main/renderer) if
   the card points to a layer rule. The layer guides are concise; their pre-slim full notes
   are archived under `docs/agent/reference/`. Pull the authoritative section from
   [the design doc](../技术方案.md) or [HANDOFF](../HANDOFF.md) by heading only when the
   card or ambiguity requires it.
5. **Work and close the loop.** Make the change in protocol-first order, run narrow tests,
   then `pnpm verify`. If entry points, flow or an invariant changed, update the card; if
   declarations/imports changed, run `pnpm map:build`. `pnpm map:check` is part of verify.

## Fast lookup cheatsheet

- Pure UI rule that can be tested without DOM/Electron → usually `renderer/src/lib/*.ts`
  plus a sibling `*.test.ts`; the card names the exact module.
- Shared value crossing IPC → `packages/protocol/src/*` first, then adapter (`tdlib` and
  `mock`) and consumers.
- Main-only OS/Electron side effect → usually `apps/desktop/src/main/<feature>-*.ts` or a
  handler in `apps/desktop/src/main/ipc/handlers.ts`; check the card before adding a new
  channel or another IPC entry point.
- Persistence decision: `ui.db` for UI state/preferences, `settings.json` only for what must
  exist before a window, TDLib/OS for server/OS-owned state. See
  [Add a persisted setting](recipes/add-persisted-setting.md).
- Real UI/timing issue → reproduce with `-Mock` in the detached Electron window or
  `pnpm web`; pure tests do not prove layout/timing. See the card's verification section.

The generated map and all cards are checked by `pnpm map:check`; see
[the agent-doc README](README.md) for maintenance and adding a card.
