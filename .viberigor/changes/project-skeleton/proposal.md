# Proposal

## Why

当前仓库只有立项、PRD、架构和 roadmap，没有任何可运行的桌面应用代码。若不先建立工程骨架和本地任务链路，后续 `browser-workspace`、`bili23-link-download`、`subtitle-evidence-package` 等变更将各自临时约定启动方式、任务目录、状态格式和测试入口，导致重复返工，也无法在首个变更后建立可运行的测试基线。

## Classification

- **Type**: feature
- **Level**: L3（复杂度 C3、风险 R3；本变更同时建立主进程、preload、renderer、pipeline、shared 多模块链路，并确定 `settings.json`、`task.json`、任务目录和 IPC 的首版契约）

## What Changes

- 初始化 Windows 可用的 Electron + TypeScript + Electron Forge + Vite 桌面工程。
- 接入应用启动、构建、测试、Lint 和类型检查命令；构建失败不能进入首个变更验收。
- 主进程启用 Electron 单实例锁，本地应用界面与任何远端 WebContents 隔离；本变更不加载远端站点。
- 首次启动允许用户选择任务根目录，应用设置持久化到 Electron userData。
- 建立用户选择的任务根目录结构，以及设置文件和任务记录的原子写入、损坏拒绝和 schema 版本标识。
- 接受 BV 号或完整 B 站视频 URL，在本地规范化为 canonical URL；URL 指定 `p` 时取该分 P，否则取第 1 P。
- 同一 canonical URL 重复创建时复用已有任务；规范化失败或目录不可写时不生成半成品任务。
- 创建任务时记录七阶段状态，所有阶段初始为 `pending`，不调用 `bili23`、不读取 Cookie、不处理字幕、不生成任务包。
- 在应用界面中显示任务根目录、新建任务、任务列表和任务详情最小状态，使本地链路可操作、可重启恢复。
- 建立本地任务记录相关的自动化测试和 fixture。

## Existing Behavior To Preserve

- None (greenfield)；业务应用尚无现有行为。
- 现有 VibeRigor 工程文件、README、立项文档和提交信息 hook 不改变；新工程依赖与配置不得破坏其现有功能。

## Acceptance Criteria

1. 全新检出在已安装的 Node.js 环境执行 `npm test`、`npm run lint`、`npm run typecheck` 均退出 0；`npm start` 能打开应用窗口。
2. 应用启动后获取单实例锁；第二个实例退出并把已有实例带到前台。
3. 首次未设置任务根目录时不显示可创建任务的输入状态；用户取消选择不写设置；选择有效目录后设置成功持久化，重启后保持。
4. 有效 BV 号 `BV12345678901` 生成 canonical URL `https://www.bilibili.com/video/BV12345678901?p=1`，并创建对应任务目录和 `task.json`。
5. 完整 URL 中指定的 `p` 参数被保留；`p` 外的 query 和 fragment 被移除；默认分 P 为 1。
6. 空输入、明显非法 BV/URL 和不可写任务根目录均显示可定位原因的错误，不创建任务目录、不写任务文件。
7. 同一 canonical URL 第二次创建返回已有任务，不产生第二个任务目录，也不覆盖已有任务文件。
8. 新建 `task.json` 使用 `schemaVersion: 1`，包含七阶段 `environment`、`link`、`material`、`subtitle`、`package`、`manual`、`result`，初始状态全部为 `pending`。
9. 任务创建后重启应用，任务从磁盘恢复并在界面可见；应用关闭过程中无业务进程被调用。
10. 设置文件或任务文件为非法 JSON 或版本高于应用支持版本时，应用拒绝覆盖该文件并显示恢复/升级提示，不静默重建。
11. 本变更的 renderer 不加载远端 HTTP/HTTPS 页面，不暴露 Node/Electron API 到任何远端内容，不读取 B 站 Cookie。
12. 现有提交信息 hook 继续对任务提交生效；所有新增文件不含 Cookie、Token 或其他凭据。

## Capabilities

### New Capabilities

- `desktop-app-shell`: 应用窗口、单实例、本地界面启动和可重复的构建/检查入口。
- `application-settings`: 任务根目录和浏览器预设入口的设置、校验与持久化。
- `local-task-workspace`: BV/完整 URL 的本地规范化、任务目录、七阶段初始记录、去重、列表和重启加载。

### Modified Capabilities

- None

## Source

- **Document**: `roadmap.md` 第 1 个变更、已确认的 `prd.md` 和 `architecture.md`；项目内前置阶段产物即需求来源，不复制一份重复原文。
- **Date or version**: 2026-12-23；PRD 提交 `69717abe53269510b4538de476a04bca702b8a00`，架构提交 `dacf95df43df20ca11fe2b5745429a10078cc273`，roadmap 提交 `229cdde32ded2a72e14b8ef4b1fea0ad696f366d`。
- **Added by clarification**: 假设任务列表按 `createdAt` 倒序显示，并把首版七阶段初始状态、非法设置拒绝覆盖和重启可见作为本地骨架的可验收条件。

## Impact

- 新增源码工程、Forge/Vite/TypeScript/测试/Lint 配置和应用图标等静态资源；这些配置会进入 Git。
- 新增 Electron userData 设置文件和用户选择的任务根目录；不创建 `.viberigor/specs/` 正式规格，规格在阶段 3 生成。
- 后续变更依赖本变更交付的 `settings.json`、`task.json`、任务目录和 IPC 边界；改变这些格式需要兼容性评审。
- 外部依赖只包括开发时 Electron/Forge/Vite/TypeScript/测试工具；本变更不调用 `bili23`，也不要求 FFmpeg/Python。
- Node.js 22.23.3 可运行 npm 工具，Electron 45 自带 Node.js 24；阶段 2 需确认 Electron 45 与 Forge/Vite 版本的实际兼容组合。
