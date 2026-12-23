# Design

## Context

- 本变更是 greenfield；业务代码、正式规格和既有用户数据都不存在。
- 架构文档已确认 Electron 45.8.2、Electron Forge、Vite、TypeScript、`BaseWindow` + `WebContentsView`、JSON 存储和 `utilityProcess`。本变更只实现本地应用壳、设置和本地任务链路，不调用外部 CLI、不加载远端站点、不启动业务 worker。
- 阶段 2 核查 npm 维护包元数据发现：`electron-forge@5.2.4` 是遗留包，当前官方 CLI 为 `@electron-forge/cli@8.1.2`；`@electron-forge/plugin-vite@8.1.2` 和 `@electron-forge/maker-zip@8.1.2` 与 CLI 版本一致。Electron 45.8.2 自带 Node.js 24.24.0，开发机使用 Node.js 22.23.3，因此首版不得使用需要按 Electron ABI 重新编译的原生模块。
- TypeScript `7.1.2` 虽是 npm latest，但 `typescript-eslint@8.77.0` 的 peer dependency 为 `typescript >=4.8.4 <6.1.0`；为满足已承诺的 Lint 命令，本变更固定 TypeScript `6.0.3`，把 TS7 升级留到生态支持后作为独立变更。
- Vitest `5.1.2` 的 peer dependency 支持 Vite 8 和 Node 22/24，可复用 Vite 配置测试 TypeScript 源码。
- 当前没有 `.viberigor/changes/archive/`，因此没有可引用的历史 `knowledge.md`。

## Goals / Non-Goals

**Goals:**

- 用一套可重复命令完成开发启动、构建、测试、Lint 和类型检查。
- 建立 Electron 单实例、本地隔离界面和窄 preload API。
- 实现可持久化的任务根目录设置、BV/完整 URL 规范化、任务目录、`task.json`、去重、列表和重启加载。
- 为后续外部 CLI 与证据处理留出稳定 `settings.json`、`task.json` 和模块边界。

**Non-Goals:**

- 不接入 `bili23`，不解析短链，不调用网络。
- 不实现 WebContentsView 远端站点、DeepSeek/元宝入口和自定义 HTTPS 地址。
- 不实现下载、字幕、任务包、结果校验、删除视频或阶段推进。
- 不生成正式 zip 交付物；只验证 Forge 构建命令可执行。
- 不引入 Python、FFmpeg、Whisper、React、数据库或原生 Node 模块。

## Impact Analysis

- **Direct changes**:
  - 新增 `package.json`、`package-lock.json`、`.gitignore`、`forge.config.mjs`、TypeScript 配置、ESLint/Prettier/Vitest 配置。
  - 新增 `src/main/`、`src/preload/`、`src/renderer/`、`src/pipeline/`、`src/shared/`、`tests/`、`assets/`。
  - 修改 `.viberigor/artifacts/project/architecture/architecture.md` 的 Forge/TypeScript 版本事实；修改前置阶段命令表和 `.viberigor/README.md` 的产物状态，按受管文件流程登记哈希。
- **Upstream / downstream and interfaces**:
  - 新增本地 renderer → preload → main IPC 调用；远端 WebContents 不存在，任何 preload API 都不应暴露。
  - `application-settings`、`desktop-app-shell`、`local-task-workspace` 是新的正式规格能力；本变更定义首版行为。
  - `browser-workspace`、`bili23-link-download`、`subtitle-evidence-package` 等后续变更依赖本变更创建的任务目录、canonical URL 和 `task.json`。
- **Existing data and state**:
  - Electron userData 中尚无 `settings.json`；用户任务根目录中尚无 `task.json`。
  - 本变更不迁移、不删除用户选择的已有目录；只在该目录的即时子目录中识别自己创建的任务。

## Decisions

### 1. 工具版本

- Electron `45.8.2`、Node.js 开发要求 `>=22 <25`、Electron 主进程运行时为 Electron 捆绑 Node.js 24。
- `@electron-forge/cli@8.1.2`、`@electron-forge/plugin-vite@8.1.2`、`@electron-forge/maker-zip@8.1.2`；配置在 `forge.config.mjs`。
- Vite `8.4.5`、TypeScript `6.0.3`、`@types/node@^24`。
- Vitest `5.1.2`，ESLint `10.0.1`，`typescript-eslint@8.77.0`，Prettier `3.10.3`。
- 放弃直接固定 npm `latest`：可重复构建需要锁文件；放弃 TypeScript 7：当前 Lint 工具链不支持；放弃 `electron-forge@5.2.4`：这是遗留包。

### 2. 应用壳与本地页面

- 使用 `BaseWindow` + 一个本地 `WebContentsView`，按架构文档为后续远端视图保留同一窗口模型；本变更只为本地视图设置 bounds，不创建远端视图。
- renderer 使用 Vite 的多入口/Forge Vite 插件约定，界面为 HTML + TypeScript 模块，不引入 React。
- 打包后通过特权自定义协议 `app://video2knowledge/` 提供 renderer 静态文件；handler 只接受该 origin，并把请求 path 限制到 renderer 输出根目录，拒绝 `..` 和绝对文件路径。
- `webPreferences`：`nodeIntegration: false`、`contextIsolation: true`、`sandbox: true`、preload 指向打包后 preload。
- 开发环境允许 Forge/Vite 的精确 localhost renderer origin；打包环境只允许 `app://video2knowledge`。每个 IPC handler 校验 `event.senderFrame.origin`，不信任 renderer 传入的 taskId 对应文件，必须由任务存储重新解析。

### 3. 设置存储

- `settings.json` 位于 `app.getPath('userData')`，schema：
  ```json
  {
    "schemaVersion": 1,
    "taskRootPath": "",
    "browserEntries": [
      {"id": "deepseek", "label": "DeepSeek", "url": "https://chat.deepseek.com"},
      {"id": "yuanbao", "label": "元宝", "url": "https://yuanbao.tencent.com"}
    ],
    "lastOpened": {"entryId": null, "openedAt": null}
  }
  ```
- 首次文件不存在时，界面只进入“选择任务根目录”状态。目录选择使用 Electron `dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })`。
- 保存前验证绝对路径、目录存在、可用 `fs.mkdir(..., { recursive: true })` 确保任务目录可创建，并写入再删除临时文件证明可写。验证失败不改变旧设置。
- JSON 损坏时拒绝覆盖：进入只恢复模式，提供“修复/重设”和“取消”两个动作。修复/重设是显式用户动作，执行前把原文件移动为 `settings.json.corrupt-<UTC timestamp>`，再写新设置；取消时不写、不移动。
- JSON 可解析但 `schemaVersion` 高于 1 时不得按损坏处理：保留原文件，显示“版本高于当前应用支持”；只允许升级应用或在用户二次确认后移动为 `settings.json.future-version-<UTC timestamp>` 并重新初始化。未处理前不显示可创建任务状态。
- 写入使用同目录临时文件 + `rename`，UTF-8、LF、JSON indent 2。

### 4. canonical URL

- 输入先 trim。
- BV 号接受 `^BV[0-9A-Za-z]+$`，规范化为 `https://www.bilibili.com/video/<BVID>?p=1`。
- 完整 URL 只接受 `https://www.bilibili.com/video/<BVID>`、`https://bilibili.com/video/<BVID>`、`https://m.bilibili.com/video/<BVID>`，允许可选末尾 `/`；scheme 和 host 转小写，保留 BVID 大小写。
- 只读取第一个 `p` query。`p` 必须匹配 `^[1-9][0-9]*$`；无 `p` 默认 1。删除 fragment 和除 `p` 外的所有 query。
- 输出统一为 `https://www.bilibili.com/video/<BVID>?p=<N>`。非法输入、`av` 号、短链、多 `p` 和 `p=0` 返回稳定错误码：`EMPTY_INPUT`、`INVALID_BVID`、`UNSUPPORTED_HOST`、`UNSUPPORTED_URL_PATH`、`INVALID_EPISODE`、`UNSUPPORTED_SHORT_LINK`。
- 本变更不调用网络展开 `b23.tv`，只给出“需后续下载器支持”的错误。

### 5. 任务目录与记录

- 任务目录：`<taskRootPath>/<taskId>`，严格沿用已确认架构路径，不增加 `tasks/` 中间层。
- taskId：`YYYYMMDDTHHmmss-<BVID>-p<N>`，时间使用 UTC；同一 canonical URL 已存在时返回已有任务。极端 ID 冲突时追加 `-<6 位随机十六进制>`，不改变 dedupeKey。
- 创建成功后写 `task.json`；任务目录仅先建根目录，`source/`、`package/`、`result/`、`notes/`、`archive/` 等由实际阶段成功后创建，避免制造空半成品。
- `task.json` 使用架构文档 schemaVersion 1，七阶段名称和枚举完全一致。初始 artifact 列表为空，`paths.video/subtitle/finalNote` 为 null。
- `canonicalUrl` 同时是 `dedupeKey`。加载任务时扫描 `<taskRootPath>` 的即时子目录及其中 `task.json`，忽略无 task.json 的目录。
- 损坏任务文件不自动移动；任务进入只恢复状态并显示“任务记录损坏”，由用户显式选择隔离为 `task.json.corrupt-<UTC timestamp>` 或保留原状。版本高于 1 的任务同样保留原文件、排除在可操作列表之外并显示升级提示。
- 读取和列表都在主进程完成，renderer 不传文件系统路径；扫描时遇到损坏或未来版本任务只返回可恢复状态，不修改磁盘。

### 6. 本变更的窄 IPC API

- `settings:get() -> SettingsResult`
- `settings:chooseTaskRoot() -> SettingsResult`
- `settings:repairCorrupt() -> SettingsArchiveResult`
- `settings:archiveFutureVersion() -> SettingsArchiveResult`
- `tasks:create(source) -> { ok: true, created: boolean, task: TaskSummary } | { ok: false, code }`
- `tasks:list() -> TaskListResult`
- `tasks:get(taskId) -> TaskState`
- preload 只暴露上述返回结果的函数和只读状态事件；不暴露 `ipcRenderer`、`require`、Electron API、文件或路径选择器。
- `TaskSummary` 只含 id、canonicalUrl、title/bvid/episode、createdAt、updatedAt、currentStage 或摘要状态，详情继续由 `tasks:get` 获取。

### 7. 测试与检查

- `npm test` 运行 Vitest：
  - unit：canonical URL、taskId、schema 枚举、排序、损坏文件、未来版本、错误码。
  - integration：临时目录中的 settings/task store、原子写、显式损坏隔离、去重和重启加载；目录不可写使用注入失败的 `fs.mkdir`/权限临时目录断言稳定错误码，不要求 CI 拥有系统受保护目录。
  - dependency boundary：Vitest 静态检查 `src/main/task-orchestration-seed.ts`、`src/pipeline/settings-store.ts`、`task-store.ts`、`canonical-url.ts` 不引用 `child_process`、`net`、`bili23` 或网络 fetch；启动测试记录 Electron 主进程子进程快照，人工关闭应用后确认无本变更创建的业务进程。
  - `src/pipeline` 和纯逻辑在 Node 环境运行；renderer DOM 逻辑用 jsdom，不启动真实 Electron。
- `npm run typecheck` 使用项目 TypeScript 配置。
- `npm run lint` 使用 flat ESLint + typescript-eslint + Prettier。
- `npm run make` 仅验证 Forge 构建入口；本变更不要求交付可运行 zip 安装包。
- `npm start` 打开窗口并显示设置/任务状态；单实例行为在阶段 5 人工验证。
- 由执行者决定：`src/shared` 不建立运行时代码目录规则，统一遵守全局架构约束，不新增 L2 目录规则文件。

## Compatibility

- 项目尚未发布，`settings.json` 和 `task.json` 没有旧版本数据；首版使用 `schemaVersion: 1`。
- 未知 JSON 字段读取时保留，写回时透传；同一大版本只允许增加可选字段。
- Electron 45 捆绑 Node 24，npm CLI 在 Node 22 运行；不依赖 Electron ABI，避免安装后重建原生模块。
- Windows 路径统一用 Node `path` 处理；JSON 内容按 UTF-8 读写，不以当前系统 ANSI code page 解释。

## Regression Scope

- 新建任务、相同 canonical URL 去重、非法输入、不可写任务根目录、损坏文件、未来版本、重启加载。
- settings 目录选择/取消/可写校验/损坏与未来版本恢复模式。
- 无业务子进程和网络调用的依赖边界检查。
- preload API 是否仅注入本地 renderer；打包协议是否拒绝目录穿越。
- Forge 构建、Vitest、ESLint、Prettier、TypeScript 全量检查。
- 现有 VibeRigor 提交 hook 与 `.viberigor/` 文档索引。

## Rollback

- 代码和配置在首个实现提交前没有线上状态；回退方式是 revert 本变更的实现提交和架构/roadmap 状态提交。
- 本地开发产生的 Electron userData、用户选择的任务目录不会因 revert 自动删除；如需彻底回退，删除本变更创建的 settings/task 目录，并先人工确认不是用户既有资料。
- 回退后以 `git revert` 前的提交作为基线重跑提交 hook、工程文件 verify 和 npm 检查。

## Checkpoints

- CP1：工具链完成；`npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 通过，窗口可启动但没有业务功能。
- CP2：设置与任务存储完成；canonicalization、JSON 原子读写、损坏/未来版本处理、目录不可写错误、去重和重启加载测试通过；真实应用手动创建一个本地任务并重启可见。
- CP3：界面与窄 IPC 完成；本地 renderer 无 Node/Electron API 暴露，开发/打包 origin 校验通过，完整本地链路验收条件全部有命令或人工观察证据。

## Risks / Trade-offs

- Electron 45 捆绑 Node 24、CLI 使用 Node 22 → 只使用 Electron 内置模块和纯 JS/TS，不引入 native 模块；CI/本地验证同时记录 Node/Electron 版本。
- `typescript-eslint` 尚不支持 TS7 → 固定 TS 6.0.3；未来升级单独变更，不在首版混用。
- 自定义协议配置可能因 Forge Vite 构建输出布局变化而失效 → 启动冒烟测试、协议单元测试和 CP1 停点检查。
- 损坏或未来版本 JSON 保留原文件并进入只恢复模式；隔离操作必须由用户显式选择，文件名保留原时间戳 → 界面显示隔离位置和恢复指引，避免误以为数据丢失。
- 只按即时子目录扫描任务可能隐藏用户手工放入的深层任务 → 这是有意边界，避免扫描整棵任务树和无关文件；用户目录仍保留，后续可加显式索引变更。
- 不使用真实 Electron 测试可能导致 preload/协议问题到手工阶段才暴露 → CP1 和 CP3 强制启动/打包冒烟，阶段 5 仍无浏览器工具时按端到端和人工验证记录。

## Open Questions

- None
