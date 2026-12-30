# Design

## Context

- **现状**：`settings.json` 仅 4 字段（`taskRootPath`、`browserEntries`、`lastOpened`、`autoDeleteVideo`），无常驻设置入口。8 项核心配置分散在代码中硬编码或仅读环境变量：
  - 视频质量：`bili23-client.ts:174` 硬编码 `video_quality_id=80`
  - 默认字幕语言：`subtitle-processor.ts:337` 仅任务级 `subtitlePreferredLanguage`，全局无默认
  - 代理：`bili-media-download.ts:34`、`bili-login-client.ts:77` 仅读 `process.env`
  - ffmpeg 路径：`bili-material-client.ts:849` 直接用 `'ffmpeg'`
  - bili23 命令：`bili23-client.ts:129` 直接用 `'bili23'`
  - 阶段超时：`stage-job-runner.ts:29` 仅环境变量 `VIDEO2KNOWLEDGE_STAGE_TIMEOUT_MS` 覆盖 60000ms
  - User-Agent：各 `bili-*` client 各自硬编码 `DEFAULT_USER_AGENT`
  - UI 状态：`app.ts` 仅内存 `sidebarCollapsed`、窗口 bounds 无持久化
- **澄清结论**（见 `proposal.md`「澄清结论」节）：
  1. 代理/UA 仅应用于 `bili-material-client.ts`（素材下载链路），其余 5 个 `bili-*` client 后续 PR 统一
  2. `persistUiState` 默认 `true`，窗口超出可视区自动回退默认
  3. 设置面板提供分页「重置本页为默认」+ 底部「全部重置为默认」（二次确认）
  4. 视频质量含「源画质（需大会员）」，值 `0`，失败给出 `VIDEO_QUALITY_UNAVAILABLE`
  5. 导入/导出 P2 单独变更，本变更不做
- **归档经验**：`task-cleanup-auto-delete-video` 变更已实现 `SettingsStore.setAutoDeleteVideo` 与 `settings:update` IPC，可复用模式；`portable-package` 变更已实现离线打包验证，Settings 变更需同步加入打包测试。

## Goals / Non-Goals

**Goals:**

1. 扩展 `AppSettings` 接口，新增 10 个可选字段（含 `sidebarCollapsed`、`windowBounds`），均有合理默认值，旧配置自动升级补全
2. `SettingsStore` 新增 `updateSettings(partial)` 方法，支持部分字段更新，原子写入
3. 主进程 IPC 新增 `settings:update` handler，复用 `trusted` 校验
4. 渲染进程 `SettingsApi` 扩展 `updateSettings`，设置面板即时保存
5. Nav 栏新增「设置」图标，点击打开分类面板（常规/进阶/界面），含重置按钮
6. 下载链路读取 Settings：
   - `bili23-client.ts`：环境检查阶段写入 `video_quality_id`
   - `bili-material-client.ts`：使用 `ffmpegPath`、`proxy`、`customUserAgent`
   - `stage-job-runner.ts`：`fallbackTimeoutMs` 来源 Settings > 环境变量 > 60000ms
7. UI 状态持久化：`sidebarCollapsed`、`windowBounds` 读写 Settings，窗口创建/关闭时同步，多显示器越界容错
8. 任务创建时（`TaskOrchestration.createLocalTask`）用全局 `defaultSubtitleLanguage` 填充空值 `subtitlePreferredLanguage`
9. 单元/集成测试覆盖 Schema 归一化、读写、IPC、默认值、重置、下载链路读取，**每条 AC 对应可观察验证方式**

**Non-Goals:**

- 其余 5 个 `bili-*` client 的代理/UA 注入（后续 PR）
- 设置导入/导出功能（P2 单独变更）
- bili23 config 自动重写（修改质量后仍需触发环境检查或重启）
- 多实例同步 Settings（单实例锁已保证）

## Default Values Table

| 字段 | 类型 | 默认值 | 取值范围/说明 |
|------|------|--------|--------------|
| `videoQualityId` | `number` | `80` | bili23 质量 ID：80=1080P、74=720P、64=480P、32=360P、0=源画质（需大会员） |
| `defaultSubtitleLanguage` | `'auto' \| 'zh' \| 'en' \| 'ja' \| 'ko'` | `'auto'` | 字幕语言偏好，任务创建时填充 `subtitlePreferredLanguage` |
| `proxy` | `string` | `''` | 标准 URL（`http://host:port`、`http://user:pass@host:port`），空串=不使用代理 |
| `ffmpegPath` | `string` | `''` | ffmpeg 可执行绝对路径，空串=回退 PATH 查找 |
| `bili23Command` | `string` | `''` | bili23 完整命令字符串（可含参数，如 `bili23 --no-color`），空串=回退 PATH 查找 `bili23` |
| `stageTimeoutMs` | `number \| undefined` | `undefined` | Worker 阶段超时毫秒数，**≥5000**；`undefined`=回退环境变量→60000ms |
| `customUserAgent` | `string` | `''` | 自定义 UA 字符串，空串=用默认 Chrome UA |
| `persistUiState` | `boolean` | `true` | 总开关：控制 `sidebarCollapsed` 与 `windowBounds` 是否持久化 |
| `sidebarCollapsed` | `boolean` | `false` | 侧栏折叠状态（仅 `persistUiState=true` 时持久化） |
| `windowBounds` | `{ x: number; y: number; width: number; height: number } \| null` | `null` | 窗口几何信息（仅 `persistUiState=true` 时持久化），`null`=用 Electron 默认 |

## Impact Analysis

**Direct changes:**

| 文件 | 变更类型 |
|------|----------|
| `src/shared/settings-schema.ts` | 接口扩展：新增 10 字段、`SettingsLoadResult` 无变化、`SettingsSaveResult` 复用、`AppSettings` 显式声明所有字段（移除 `[key: string]: unknown`） |
| `src/pipeline/settings-store.ts` | `normalizeSettings` 显式解构每新字段补默认值（见 Default Values Table）、`updateSettings(partial)` 新增、`saveTaskRoot` 构建 settings 时展开既有后显式补全所有新字段默认值 |
| `src/main/ipc.ts` | `settings:update` handler 新增（调用 `settingsStore.updateSettings`）、`settings:get` 无变化、`settings:setAutoDeleteVideo` 保留兼容 |
| `src/main/index.ts` | 窗口创建读 `windowBounds` 并校验显示器、关闭写 `windowBounds`、启动恢复 `sidebarCollapsed`、多显示器越界容错、`runJob` 注入 `stageTimeoutMs`、下载链路注入 Settings 字段 |
| `src/external/bili23-client.ts` | `Bili23ClientOptions` 新增 `videoQualityId?`；`probeEnvironment` 接受可选参数，配置缺失时写入该值（默认 80） |
| `src/external/bili-material-client.ts` | `BiliMaterialClientOptions` 新增 `proxy?`、`customUserAgent?`、`ffmpegPath?`；`runFfmpeg` 使用 `ffmpegPath` 或回退 `'ffmpeg'`；HTTP 请求注入代理（优先级 Settings > 环境变量 > 直连）与 `customUserAgent` |
| `src/main/stage-job-runner.ts` | `createStageJobRunner` 的 `deps` 增加 `stageTimeoutMs?`；`resolveTimeoutMs` 优先级：request > deps.timeoutMs > deps.fallbackTimeoutMs > deps.stageTimeoutMs > 环境变量 > `DEFAULT_TIMEOUT_MS(60000)` |
| `src/renderer/app.ts` | Nav 栏 `navActions` 加入设置图标（`settings` 图标，点击打开面板）、窗口创建前读 `windowBounds` 校验显示器、窗口 `close`/`resize`/`move` 防抖写入 `windowBounds`、启动恢复 `sidebarCollapsed`、多显示器检测：`screen.getAllDisplays().some(d => bounds 在 d.workArea 内)` |
| `src/renderer/settings-panel.ts` | 重构为完整设置面板：三分页（常规/进阶/界面）、表单字段绑定 `api.updateSettings` 即时保存、各分页右上角「重置本页为默认」、底部「全部重置为默认」（二次确认弹窗）、显示当前生效值（含默认值灰字提示）、进阶页代理/UA 下方灰字「仅对素材下载生效，其余请求直连」、常规页视频质量下方灰字「修改后需在环境检查页点击『重新检查环境』生效」、源画质项标注「需大会员」 |
| `src/renderer/task-panel.ts` | 字幕语言选择器初值来源变更（全局默认 → 任务字段 `subtitlePreferredLanguage`），任务详情改语言不影响全局默认 |
| `src/preload/index.ts` | `createPreloadApi` 新增 `updateSettings: (partial) => ipc.invoke('settings:update', partial)` |
| 测试文件 | Mock 与断言同步更新，集成测覆盖每条 AC 的可观察验证 |

**Upstream / downstream and interfaces:**

- **Preload IPC** (`src/preload/index.ts`)：新增 `settings:update` 调用签名，渲染进程通过 `window.api.settings.updateSettings(partial)` 调用
- **SettingsStore** 被 `TaskStore`、`TaskOrchestration`、`Bili23LoginRunner` 等间接依赖，接口兼容（仅新增可选字段与方法）
- **Worker** (`src/worker/stage-worker.ts`)：通过 `taskRootDir` 读取 `task.json`，不直接读 Settings；阶段超时由主进程 `stage-job-runner.ts` 传入 `fallbackTimeoutMs`
- **bili23-login-runner** (`src/main/bili23-login-runner.ts`)：无直接影响，后续 PR 可复用 `proxy`/`customUserAgent`

**Existing data and state:**

- `settings.json` 升级：`normalizeSettings` 对缺失字段补默认值（**不迁移、不删除**旧字段），显式解构避免 `...unknown` 捕获遗漏
- `task.json` 中的 `subtitlePreferredLanguage`：**不主动迁移**；新建任务时（`TaskOrchestration.createLocalTask`）若为空则用全局默认填充
- 窗口 `bounds` 首次无配置时用 Electron 默认，之后每次关闭/移动/缩放写入（防抖 300ms）
- `sidebarCollapsed` 首次无配置时默认 `false`（展开），折叠/展开时即时写入

## Decisions

| 决策点 | 选定方案 | 放弃方案及理由 |
|--------|----------|----------------|
| Settings 字段命名 | camelCase 对应 JSON key（如 `videoQualityId`、`defaultSubtitleLanguage`） | snake_case：与现有 `taskRootPath`、`autoDeleteVideo` 风格不一致 |
| 视频质量枚举 | 数字 ID 直接存储（80/74/64/32/0），UI 显示标签映射 | 存储标签字符串：bili23 CLI 需数字 ID，转换易出错 |
| 代理格式 | 标准 URL 字符串（`http://host:port`、`http://user:pass@host:port`），空串=不使用 | 分字段存 host/port/auth：解析/拼接更复杂，URL 标准通用 |
| ffmpeg/bili23 路径 | **完整命令字符串**（可含参数），空串=回退 PATH；解析时 `shell: true` 执行 | 仅绝对路径：需求允许「带参数命令」（如 `bili23 --no-color`），拆分字段增加复杂度 |
| 阶段超时单位 | 毫秒（ms），最小 5000；`undefined`=回退链 | 秒：Worker 内部用 ms，避免换算误差 |
| UI 状态键名 | `persistUiState` 控制总开关，`sidebarCollapsed`、`windowBounds` 为子状态 | 分散多个开关：统一开关便于用户理解，子状态随总开关读写 |
| 重置行为 | 分页重置仅改本页字段，全量重置改所有字段；均调用 `updateSettings` 触发 IPC | 直接改 `settings.json` 文件：绕过 `SettingsStore` 校验与原子写入 |
| 源画质错误码 | `download-contracts.ts` 新增 `VIDEO_QUALITY_UNAVAILABLE`；下载链路判断 bili23 输出/退出码映射 | 复用 `bili23ExitCodeToError`：bili23 无专用退出码，下载链路自行判断更可控 |
| 窗口越界容错 | 启动时 `screen.getAllDisplays()` 逐显示器判断 `bounds` 是否在 `workArea` 内，否则忽略配置用默认 | 强制居中：保留用户上次位置优先，仅越界时回退 |

## Compatibility

- **Schema 版本**：`schemaVersion: 1` 不变，`normalizeSettings` 对新字段补默认，**向后兼容**旧 `settings.json`
- **IPC 契约**：`settings:get` 返回 `AppSettings` 新增字段，**向后兼容**（旧客户端忽略未知字段）；`settings:update` 接受 `Partial<AppSettings>`，**向前兼容**（新字段可选）；`settings:setAutoDeleteVideo` 保留兼容
- **任务级 `subtitlePreferredLanguage`**：优先级高于全局默认，现有任务完全不受影响
- **bili23 config**：环境检查阶段仅在配置缺失时写入 `video_quality_id`，**不覆盖用户手动设置的值**
- **代理/UA 仅下载链路**：其余外部请求行为完全不变，零回归风险
- **Worker 超时**：优先级 Settings > 环境变量 > 硬编码，旧环境变量继续生效

## Regression Scope

| 领域 | 回归测试重点 | 对应 AC | 验证方式 |
|------|-------------|---------|----------|
| Settings 存储 | 空配置启动、损坏配置修复、版本升级补全、部分更新、并发写入 | #14, #15, #16 | 单测 `SettingsStore.load/saveTaskRoot/updateSettings` |
| 设置面板 | 打开/关闭、各字段编辑即时保存、重置分页/全量、关闭重启后生效 | #2, #13, #16 | 集成测：渲染面板→改字段→读 settings.json→重启→读取 |
| 视频质量 | 修改质量 → 环境检查 → bili23 config 校验 → 下载成功/源画质失败提示 | #3, #16 | 集成测：改质量→触发环境检查→读 bili23 config.json→下载/报错 |
| 代理/UA | 设置代理 → 素材下载抓包验证走代理、UA 头正确；其余请求不受影响 | #6, #10, #16 | 集成测：设置代理/UA→下载→抓包/日志校验请求头 |
| 工具路径 | 指定 ffmpeg/bili23 路径 → 下载合并/环境检查调用指定程序；留空回退 PATH | #7, #8, #16 | 集成测：设置路径→触发对应阶段→校验进程 argv |
| 阶段超时 | 设置 10000ms → 触发长耗时阶段 → `WORKER_TIMEOUT` 正确上报 | #9, #16 | 单测 `stage-job-runner` 超时分支 |
| UI 状态 | 折叠侧栏/调整窗口 → 重启 → 状态恢复；多显示器拔拔插拔 → 越界回退默认 | #11, #12, #16 | 集成测：改状态→重启→校验；模拟越界 bounds→启动→校验回退 |
| 任务创建 | 新建任务 → 字幕语言选择器初值 = 全局默认；任务详情改语言 → 不影响全局默认 | #4, #16 | 集成测：设置默认语言→新建任务→读 task.json→详情改语言→读全局 settings |

## Rollback

- **代码回滚**：`git revert` 对应提交，无数据库迁移
- **配置回滚**：用户可在设置面板「全部重置为默认」，或手动删 `settings.json` 重启
- **窗口越界**：启动时自动检测并回退，无需人工干预
- **bili23 config**：环境检查阶段可重复执行，修改质量后点击「重新检查环境」即可同步

## Checkpoints

（L2 变更，无强制检查点；建议自行设置三个内部里程碑）

1. **CP1 Schema & Storage**：`settings-schema.ts`、`settings-store.ts` 单测通过，`settings:update` IPC 通，**所有默认值单测覆盖**
2. **CP2 Download Link & UI State**：`bili23-client.ts`、`bili-material-client.ts`、`stage-job-runner.ts`、`app.ts` 窗口生命周期集成测试通过，**代理/UA/工具路径/超时/越界容错集成测覆盖**
3. **CP3 Settings Panel**：渲染面板全流程（打开/改/重置/持久化/关闭重启）集成测试通过，**三分页字段、重置按钮、灰字提示、即时保存全覆盖**

## Risks / Trade-offs

| 风险 | 应对 |
|------|------|
| bili23 config 写入仅在环境检查阶段，用户改质量后不知需重检 | 常规页视频质量下方灰字「修改后需在环境检查页点击『重新检查环境』生效」 |
| 代理/UA 仅下载链路，用户误以为全局生效 | 进阶页代理/UA 字段下方灰字「仅对素材下载生效，其余请求直连」 |
| 窗口 bounds 持久化在多显示器/缩放变更下易越界 | 启动时 `screen.getAllDisplays()` 逐显示器判断 `bounds` 是否在 `workArea` 内，否则丢弃配置 |
| 源画质需大会员且视频不一定支持，下载失败体验差 | 错误码 `VIDEO_QUALITY_UNAVAILABLE` 明确提示「需大会员或视频不支持源画质，请降级」；UI 项标注「需大会员」 |
| Settings 字段增多导致 `normalizeSettings` 逻辑复杂 | 显式解构每字段并补默认值（见 Default Values Table），避免 `...unknown` 捕获遗漏；单测覆盖每字段缺失/非法情况 |
| `bili23Command` 含参数需 `shell: true`，Windows 下引号转义 | 使用 `child_process.spawn` 配合 `shell: true`，参数按字符串传递；测试覆盖带参数命令 |

## Open Questions

无（所有裁决已在阶段 1 确认，`proposal.md`「澄清结论」节）