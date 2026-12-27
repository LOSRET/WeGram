# WeGram

基于 TDLib 与 Electron 的 Windows Telegram 桌面客户端，界面依据本机微信 4.x 的实测布局与尺寸构建。

[中文](README.md) | [English](README.en.md)

> [!WARNING]
> 项目处于早期开发阶段：功能、IPC 契约与数据结构尚未稳定，安装包尚未经过代码签名与完整安装验证。当前不适用于日常主力使用，请勿使用重要账号进行测试。

## 功能概览

登录采用独立无边框窗口（280×373），默认使用 TDLib 二维码登录，可切换至手机号、验证码及两步验证方式。首次登录完成后直接进入主界面；存在已保存登录态时，启动后先显示资料页，确认后再打开主窗口。未配置凭据时，开发环境自动回退至 mock 适配器。

主界面为三栏布局，支持浅色与深色主题及原生标题栏 overlay（32 px）。界面图标提取自本机微信客户端 `Weixin.dll`，尺寸与色值测量记录见 `docs/HANDOFF.md`。

已实现：

- 私聊、群组与频道列表，支持未读数、消息预览、头像与时间戳
- 锚定历史分页（prepend 时保持视口位置不变），支持发送、回复、编辑、删除、转发、草稿持久化、已读回执、typing 状态及日期与未读分隔线
- 文本实体渲染（粗体、斜体、等宽、代码块、链接、剧透）
- 图片与文件收发（含传输进度）、缩略图，以及独立媒体查看器窗口（图片缩放、旋转与保存；视频倍速、静音与时间轴控制）
- 贴纸渲染（WebP、TGS、WebM）与贴纸面板（`getInstalledStickerSets`）
- 内置代理支持（SOCKS5、HTTP、MTProxy），密码与 secret 经 Windows DPAPI（`safeStorage`）加密存储
- Telegram Mini App：独立 560×780 窗口，支持回复键盘、内联键盘、机器人菜单与 `t.me/<bot>/<app>` 入口

待实现：

- 全局与会话内搜索
- 置顶会话
- 完整设置页
- 安装包代码签名与安装验证

范围外功能：语音/视频通话、秘密聊天（E2E）、多账号、移动端与朋友圈。

## 环境要求

- Windows 10/11 x64（当前仅在 Windows 上验证）
- Node ≥ 22，pnpm 12（版本固定于 `packageManager`）
- 自行申请的 Telegram `api_id` / `api_hash`（[my.telegram.org/apps](https://my.telegram.org/apps)）
- 可选：SOCKS5、HTTP 或 MTProxy 代理

## 快速开始

安装依赖并下载 Electron 二进制文件（Electron 45 不再通过 postinstall 自动下载）：

```powershell
pnpm install
pnpm electron:install
```

仅启动渲染进程预览（无需 `.env`，默认使用 mock 数据）：

```powershell
cd apps\desktop
pnpm web    # http://localhost:5174（添加 ?perf=1 可打开性能面板）
```

连接真实账号前，在 `apps\desktop\.env`（已 gitignore）中填入个人凭据：

```dotenv
TELEGRAM_API_ID=1234567
TELEGRAM_API_HASH=0123456789abcdef0123456789abcdef
WEGRAM_PROXY=socks5://127.0.0.1:7890
```

请勿借用官方客户端或其他项目的 `api_id` / `api_hash`，此类行为违反 Telegram API 条款，可能导致账号被封禁。发布构建会在打包时将凭据内联至主进程产物中。

启动桌面客户端：

```powershell
cd apps\desktop
pnpm dev
```

也可使用根目录启动脚本（复用 `spikes\tdlib\data` 中的已有 session，日志输出至 `.cache\app.log`）：

```powershell
scripts\start-real.cmd          # out\ 不存在时自动执行构建
scripts\start-real.cmd build    # 强制重新构建
scripts\start-test.cmd          # 连接测试 DC（WEGRAM_TDLIB_TEST_DC=1）
```

环境说明：在当前开发机上，Chromium 沙箱无法启动（Windows Insider + Kaspersky），且 Electron 需脱离 agent shell 的 job object 启动，因此脚本默认调用 `apps\desktop\scripts\launch-detached.ps1 -NoSandbox`。`-NoSandbox` 仅用于本地调试，不得带入发布构建。

## 环境变量

| 变量 | 说明 |
| --- | --- |
| `TELEGRAM_API_ID` / `TELEGRAM_API_HASH` | 真实 TDLib 凭据；缺失时开发环境自动回退至 mock 适配器，打包版本将拒绝启动 |
| `WEGRAM_ADAPTER=mock` | 即使已配置凭据也强制使用 mock 适配器 |
| `WEGRAM_TDLIB_DIR` | 覆盖 session 目录路径，应用与 `tdlib:smoke` 共用 |
| `WEGRAM_PROXY` | 显式覆盖系统代理，支持 `socks5://`、`http://` 与 `mtproto://host:port?secret=...` |

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `pnpm verify` | 完整校验：`check:version → map:check → lint → typecheck → test → build` |
| `pnpm lint` | ESLint 检查（含架构边界规则，0 warning） |
| `pnpm typecheck` | protocol、主进程/预加载与渲染进程类型检查 |
| `pnpm test` / `pnpm test:watch` | Vitest 纯逻辑测试 |
| `pnpm build` | 构建至 `apps/desktop/out` |
| `pnpm format` / `pnpm format:check` | Prettier 格式化与校验 |
| `pnpm dev` | 等价于 `cd apps\desktop; pnpm dev` |
| `cd apps\desktop; pnpm web` | 仅渲染进程的浏览器预览 |
| `cd apps\desktop; pnpm tdlib:smoke` | 真实 TDLib 只读自检（`getMe` / `getChats` / 历史分页） |
| `cd apps\desktop; pnpm ui:db-check` | `ui.db` 自检 |
| `pwsh apps\desktop\scripts\launch-detached.ps1 -NoSandbox -Mock` | 脱离 job object 启动 Electron（mock 模式） |

## 目录结构

```text
WeGram/
├─ apps/desktop/
│  ├─ src/main/                  Electron 主进程
│  │  ├─ telegram/adapter.ts     重新导出 adapter-contract 接口
│  │  ├─ telegram/tdlib/         唯一允许 import tdl / prebuilt-tdlib 的目录
│  │  ├─ windows.ts              窗口工厂、标题栏主题、外链白名单
│  │  ├─ ipc/                    IPC 路由、zod 校验、AppError 归一
│  │  ├─ media/                  wx-media:// 协议、token 注册表
│  │  ├─ store/                  ui.db（草稿/主题/滚动位置）与 settings.json（启动前配置）
│  │  └─ security/               经 safeStorage 封装的凭据
│  ├─ src/preload/               window.tg 白名单桥
│  └─ src/renderer/              React 19 + Tailwind v4 界面
├─ packages/protocol/            IPC 契约（zod DTO、字面量通道表、AppError）
├─ packages/adapter-contract/    TelegramAdapter 接口与事件定义
├─ packages/mock-adapter/        开发用假适配器
├─ packages/mock-session/        假会话纯规则（主进程与浏览器预览共用）
├─ packages/mock-fixtures/       演示账号数据
├─ docs/                         设计文档、交接记录与 agent 路由
├─ spikes/tdlib/                 TDLib 探针与本地 session（不提交）
└─ scripts/                      启动与校验脚本
```

架构边界由 ESLint 与契约检查强制约束：

- 仅 `src/main/telegram/tdlib/**` 允许导入 `tdl` / `prebuilt-tdlib`；`node:sqlite` 仅限 `main/store/ui-db.ts` 使用。
- 原始 TDLib JSON 不进入渲染进程，跨 IPC 数据均先在 `packages/protocol` 中定义。
- IPC 通道名仅允许使用字面量；所有事件均携带 `seq`，渲染进程检测到断号后自动重新同步。
- 本地媒体通过 `wx-media://f/<token>` 访问，渲染进程不接触文件系统路径。
- 密码与 MTProxy secret 跨 IPC 仅以 `'***'` 传递，实际值由主进程经 DPAPI 加密存储。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 外壳 | Electron 45 |
| UI | React 19、Tailwind v4、Zustand 5、TanStack Query 5、`@tanstack/react-virtual` |
| 贴纸动画 | `lottie-web` |
| 协议 | TDLib（`tdl` 8 + `prebuilt-tdlib`） |
| 本地状态 | `node:sqlite`（`ui.db`，消息数据由 TDLib 本地库管理） |
| 构建 | electron-vite 6 / Vite 8 / TypeScript 5.9 |
| 校验 | ESLint 10、Prettier 3、Vitest 5 |

## 文档

- `docs/技术方案.md`：选型、架构与模块设计
- `docs/HANDOFF.md`：当前状态、环境与命令、实测的微信 4.x 尺寸与 token、已知问题与后续计划
- `spikes/tdlib/RESULTS.md`：TDLib 在 Windows 上的打包约束与实测结论
- `CLAUDE.md` / `AGENTS.md`：编码规范与目录约束

## 声明与许可证

本项目仅供个人使用与学习，与 Telegram、腾讯无关联。代码以 MIT 许可证发布，详见 [LICENSE](LICENSE)。
