# Proposal

## Why

目前 `settings.json` 仅包含 4 个字段（`taskRootPath`、`browserEntries`、`lastOpened`、`autoDeleteVideo`），且**无常驻设置入口**，用户无法在界面中修改核心下载参数：

| 痛点 | 现状 | 影响 |
|------|------|------|
| 视频清晰度 | 硬编码 `video_quality_id=80` (1080P) | 想存 720P 节省空间、或强制 1080P+ 需改代码/重装 bili23 |
| 默认字幕语言 | 仅任务级 `subtitlePreferredLanguage`，全局无默认 | 每任务都要在字幕阶段手动选语言 |
| 代理设置 | 仅读环境变量 `HTTP_PROXY/HTTPS_PROXY` | 企业/校园网、便携版无法在应用内配置代理 |
| ffmpeg/bili23 路径 | 强制要求在 PATH 中 | 便携版捆绑 ffmpeg、指定版本 bili23 无法使用 |
| 阶段超时 | 仅环境变量 `VIDEO2KNOWLEDGE_STAGE_TIMEOUT_MS` | 大文件/弱网易超时，环境变量不友好 |
| 自动删除视频 | 已有字段但**无 UI 开关** | 用户不知此功能存在 |
| UI 状态 | 仅内存（侧栏折叠、窗口大小） | 重启后丢失 |

本变更将上述参数迁移至 **全局 Settings**，并在 Nav 栏新增常驻「设置」入口，提供分类表单；同时保留任务级覆盖能力（如 `subtitlePreferredLanguage` 仍可单任务修改）。

## Classification

- **Type**: feature
- **Level**: L2（跨模块配置变更，涉及 Schema、IPC、主进程/渲染进程、Worker、UI；复杂度 C=3，风险 R=2）

## What Changes

1. **扩展 `AppSettings` 接口** (`src/shared/settings-schema.ts`)：新增 8 个可选字段，均有合理默认值
2. **更新 `normalizeSettings` / `saveTaskRoot`** (`src/pipeline/settings-store.ts`)：补全默认值、持久化
3. **新增 IPC `settings:update`** (`src/main/ipc.ts`)：支持部分字段更新
4. **渲染进程 Settings API 扩展** (`src/renderer/settings-panel.ts`)：暴露 `updateSettings`
5. **新增常驻设置面板** (`src/renderer/settings-panel.ts` + `src/renderer/app.ts`)：Nav 栏入口、分类表单（常规/进阶/界面）、**各分页「重置本页为默认」+ 底部「全部重置为默认」**
6. **下载链路读取 Settings**：
   - `bili23-client.ts`：环境检查阶段写入 `video_quality_id`
   - `bili-material-client.ts`：使用 `ffmpegPath`、`proxy`、`customUserAgent`
   - `stage-job-runner.ts`：使用 `stageTimeoutMs`
7. **UI 状态持久化**：`sidebarCollapsed`、`windowBounds` 读写 Settings
8. **迁移现有任务级 `subtitlePreferredLanguage`**：首次加载时用全局默认填充空值任务

**BREAKING**：无（所有新字段可选、有默认值，旧 `settings.json` 升级自动补全）

## Existing Behavior To Preserve

- `taskRootPath` 选择逻辑、校验、首次运行强制选择流程完全不变
- `browserEntries` 管理（添加/删除/默认站点保护）完全不变
- `autoDeleteVideo` 语义不变：成功校验后删除当前 attempt 视频
- 任务级 `subtitlePreferredLanguage` 优先级高于全局默认（任务详情可单独改）
- `bili23` 环境检查阶段仍执行 `bili23 --version`、`config path`，仅在配置缺失时写入 `video_quality_id`
- Worker 超时兜底逻辑不变：`fallbackTimeoutMs` 优先级 Settings > 环境变量 > 60000ms
- 代理读取优先级：Settings `proxy` > 环境变量 > 直连
- ffmpeg/bili23 命令解析优先级：Settings 路径 > PATH 查找 > 报错

## Acceptance Criteria

1. **首次运行**：未选目录时强制弹出选择对话框，选完进入主界面，Nav 栏显示「设置」图标
2. **点击「设置」**：打开分类面板（常规/进阶/界面），显示当前生效值（含默认值）
3. **常规页 - 视频质量**：下拉框可选 1080P/720P/480P/360P/源画质（需大会员），修改后下一次环境检查写入 bili23 config；选源画质下载失败时给出 `VIDEO_QUALITY_UNAVAILABLE` 错误提示
4. **常规页 - 默认字幕语言**：下拉框可选 自动/中文/英文/日文/韩文，修改后新建任务的 `subtitlePreferredLanguage` 以此为初值
5. **常规页 - 自动删除视频**：开关切换即时生效，下一次结果校验通过时按新值执行
6. **进阶页 - 代理**：输入 `http://host:port` 格式，保存后下载/元数据请求走代理（可通过抓包验证）
7. **进阶页 - ffmpeg 路径**：可选填绝对路径，留空回退 PATH；下一次素材下载合并调用指定路径
8. **进阶页 - bili23 命令**：可选填绝对路径或带参数命令，留空回退 PATH
9. **进阶页 - 阶段超时**：数字输入（毫秒，≥5000），修改后 Worker 阶段按新值超时
10. **进阶页 - User-Agent**：可选填自定义 UA，留空用默认 Chrome UA
11. **界面页 - 侧栏折叠记忆**：折叠/展开状态重启后恢复
12. **界面页 - 窗口状态记忆**：位置/大小重启后恢复（**默认开启**，可在界面页关闭）；窗口超出可视区时自动回退默认位置/大小
13. **界面页 - 重置为默认**：各分页「重置本页为默认」、底部「全部重置为默认」（二次确认），点击后对应字段恢复默认值并持久化
14. **设置持久化**：关闭应用重启，所有修改保留
15. **旧 settings.json 升级**：启动时自动补全新字段默认值，不报错、不丢失旧配置
16. **测试覆盖**：单元测试覆盖 Schema 归一化、SettingsStore 读写、IPC 更新、默认值回退、重置为默认；集成测试覆盖设置面板打开/修改/持久化/重置、下载链路读取 Settings

## Capabilities

### New Capabilities

- `settings-management`: 系统提供常驻设置入口，用户可在界面中查看/修改全局配置，配置即时持久化并对后续操作生效；**各分页「重置本页为默认」+ 底部「全部重置为默认」（二次确认）**
- `video-quality-config`: 系统允许配置默认视频下载质量（1080P/720P/480P/360P/**源画质（需大会员，值=0）**），环境检查阶段自动写入 bili23 配置；**选源画质下载失败给出 `VIDEO_QUALITY_UNAVAILABLE` 错误提示**
- `default-subtitle-language`: 系统允许配置默认字幕语言偏好（自动/中文/英文/日文/韩文），新建任务自动继承为初值
- `proxy-config`: 系统允许配置 HTTP/HTTPS 代理，**本变更仅应用于素材下载链路（`bili-material-client.ts`），其余 client 后续 PR 统一**
- `external-tool-paths`: 系统允许指定 ffmpeg 与 bili23 可执行文件路径，便携版/指定版本场景可用
- `stage-timeout-config`: 系统允许配置 Worker 阶段超时时间（毫秒），覆盖环境变量与硬编码默认值
- `custom-user-agent`: 系统允许自定义 User-Agent 字符串，**本变更仅应用于素材下载链路，其余 client 后续 PR 统一**
- `ui-state-persistence`: 系统自动持久化侧栏折叠状态与窗口几何信息，重启自动恢复（**默认开启**，可在界面页关闭；**窗口超出可视区自动回退默认**）

### Modified Capabilities

- `settings-store` (`src/pipeline/settings-store.ts`): Schema 扩展、默认值补全、新增 `updateSettings` 方法
- `bili23-download` (`src/external/bili23-client.ts`): 环境检查阶段读取 `videoQualityId` 写入 bili23 config
- `bili-material-download` (`src/external/bili-material-client.ts`): 读取 `ffmpegPath`、**`proxy`、`customUserAgent`（本变更仅此 client，其余 5 个 `bili-*` client 后续 PR 统一）**
- `stage-job-runner` (`src/main/stage-job-runner.ts`): 读取 `stageTimeoutMs` 作为 `fallbackTimeoutMs`
- `local-task-workspace` (`src/main/ipc.ts`): 新增 `settings:update` IPC 处理器
- `browser-workspace` (`src/renderer/app.ts`, `src/renderer/settings-panel.ts`): 新增常驻设置面板 UI、Nav 栏入口、UI 状态持久化、**重置为默认按钮**
- `task-recovery` (`src/main/task-orchestration.ts`): 任务创建时用全局 `defaultSubtitleLanguage` 填充 `subtitlePreferredLanguage`（仅当任务字段为空）

## Source

（无外部文档，基于代码审查与用户口述需求）

## Impact

| 影响范围 | 说明 |
|----------|------|
| `src/shared/settings-schema.ts` | 接口扩展，所有消费者需重新编译（TypeScript 结构化类型自动兼容） |
| `src/pipeline/settings-store.ts` | 核心存储逻辑，新增 `updateSettings`、调整 `normalizeSettings` |
| `src/main/ipc.ts` | 新增 `settings:update` handler，复用 `trusted` 校验 |
| `src/main/index.ts` | 注入 `SettingsStore` 实例，窗口创建时读取 `windowBounds`、关闭时写入 |
| `src/main/bili23-login-runner.ts` | 无直接影响，但登录 Worker 可能复用 `proxy`/`customUserAgent`（后续可扩展） |
| `src/external/bili23-client.ts` | `probeEnvironment` 写入 `video_quality_id` |
| `src/external/bili-material-client.ts` | `downloadMaterial` 使用 `ffmpegPath`/`proxy`/`customUserAgent` |
| `src/external/bili-metadata-client.ts` / `bili-link-client.ts` / `bili-wbi-client.ts` / `bili-login-client.ts` | **本变更不修改**；`proxy` 与 `customUserAgent` 仅在 `bili-material-client.ts` 生效，其余 client 后续 PR 统一注入 |
| `src/main/stage-job-runner.ts` | `fallbackTimeoutMs` 来源变更 |
| `src/renderer/app.ts` | Nav 栏加入设置按钮、窗口生命周期绑定 `windowBounds`、启动时恢复 `sidebarCollapsed` |
| `src/renderer/settings-panel.ts` | 重构为分类表单、新增 `updateSettings` API、表单校验与即时保存 |
| `src/renderer/task-panel.ts` | 任务详情字幕语言选择器的初值来源变更（全局默认 → 任务字段） |
| 测试文件 | 单元/集成测试需同步更新 Mock 与断言 |

**风险点**：
- 代理/自定义 UA **仅影响素材下载链路**（`bili-material-client.ts`），其余外部请求不变，回归范围可控
- `bili23-client.ts` 写入 config 仅在环境检查阶段执行，修改质量后需触发一次环境检查（或提示用户重启/点击「重新检查环境」）
- 窗口状态持久化在多显示器/分辨率变更场景需容错（窗口超出屏幕时回退默认，**已在实现方案中覆盖**）
- 源画质（`video_quality_id=0`）需大会员且非所有视频可用，下载失败需给出可读错误码 `VIDEO_QUALITY_UNAVAILABLE`

## 澄清结论（已确认）

1. **代理/UA 应用范围**：本变更**仅改 `bili-material-client.ts`**（素材下载链路），其余 5 个 `bili-*` client 记为「后续跟进 PR 统一」，不阻塞本变更
2. **窗口状态持久化默认开启**：`persistUiState` 默认 `true`，界面页提供开关可关闭；代码实现「窗口超出可视区 → 回退默认位置/大小」容错
3. **设置面板提供「重置为默认」按钮**：每个分页右上角「重置本页为默认」，面板底部「全部重置为默认」（二次确认弹窗）；重置即写入默认值并触发 IPC 保存
4. **视频质量下拉包含「源画质」**：选项含「源画质（需大会员）」，值为 `0`；环境检查写入 bili23 config，下载失败时错误码 `VIDEO_QUALITY_UNAVAILABLE` 提示「需大会员或视频不支持源画质，请降级」
5. **导入/导出设置**：本变更**不包含**，标记为 P2 单独变更；理由：手动复制 `settings.json` 已满足便携迁移，导入/导出涉及版本合并、校验、敏感字段脱敏，收益/成本比低