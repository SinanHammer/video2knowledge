# Proposal

## Why

1. **失败重试留下旧 attempt 目录**：`material` 每次重试都写入新的 `source/attempt-NNN` 目录，旧 attempt 的失败/取消文件只被标记为 `partial` 或 `superseded`，目录本身和对应 `task.json.artifacts` 记录一直保留。用户多次重试后任务目录里堆积多份大体积视频/字幕/NFO 旧产物，占用磁盘且难以辨认当前有效产物。
2. **完成后的视频仍占空间**：结果校验通过、任务完成后，当前 attempt 的 `video.mp4` 仍保留（用户可手动点「删除视频」）。用户希望可以在设置中选择「处理完成后自动删除视频」，默认关闭，开启后完成校验通过即自动删除当前视频、保留字幕、任务包与最终笔记。
3. **结果校验按钮文案与失败反馈不够明确**：结果区域的校验按钮目前文案为「校验并完成」/「重新校验」，用户期望统一为「任务完成」；校验失败的提示分散且不够醒目，需要靠近按钮的醒目提示，成功后明确显示完成状态。

## Classification

- **Type**: feature（含行为规则变更：重试成功后的旧 attempt 清理）
- **Level**: L3（C3/R3：改动任务编排素材成功分支的核心清理行为与结果校验完成分支；扩展 `settings.json` 持久契约（新增字段，保持 `schemaVersion: 1`）；新增设置 IPC 与 preload 白名单、顶栏设置面板与开关 UI、结果按钮文案与反馈；需改写 `bili23-download` 既有「旧 attempt 不删除」规约，按流程走阶段 2 工程评审、阶段 4 检查点和阶段 5 独立审查）

## What Changes

1. **`material` 重试成功后清理旧 attempt 目录与记录**
   - 新 attempt 的 `material` 成功并完成现有产物提升/下游重置后，清理同一任务 `source/` 下除当前 attempt 外的所有旧 `attempt-NNN` 目录。
   - 同时从 `task.json.artifacts` 移除指向这些已删除旧目录的全部记录（含 `partial`/`superseded`/`current` 等生命周期），保留当前 attempt 的产物记录。
   - 重试失败或取消时不清除旧 attempt；只有后续 attempt 成功后才清理全部旧 attempt。只清理 `source/attempt-*` 目录，不触碰任务包、字幕当前文件之外的用户内容、结果与最终笔记；当前 attempt 的目录、记录与 `paths` 保持不变。
   - 既有规约「重试必须保留旧 attempt 目录不修改不删除」改为「失败/取消的新 attempt 不修改旧 attempt 目录；新 attempt 成功后清理旧 attempt 目录与对应记录」。

2. **新增「处理完成后自动删除视频」开关（默认关闭）**
   - 顶栏右侧 `app-nav-actions` 新增「设置」入口，打开常规设置面板（区别于首次选择根目录/损坏或未来版本恢复面板）。
   - 面板内提供「处理完成后自动删除视频」开关，默认关闭；切换后立即持久化到 `settings.json` 的新字段（暂定 `autoDeleteVideo`，保持 `schemaVersion: 1`；旧设置文件缺少该字段归一化为 `false`，未知字段继续透传）。
   - 开启后，对之后通过 `results:validateAndComplete` 校验成功并进入完成状态的任务，自动删除当前 attempt 的当前视频：沿用「删除视频」的路径校验、只删当前 attempt 的视频文件、`paths.video` 置 `null`、对应 `current` video artifact 标为 `deleted`；保留 `material=succeeded`、字幕/元数据/任务包/用户结果/最终笔记及下游阶段状态。
   - 关闭时保持现有行为，不自动删除任何视频。设置文件损坏、版本过高或根目录不可用时保持原有保护语义，不静默覆盖设置；无法读取设置时按关闭处理。
   - 自动删除只影响设置开启后完成的任务，不对完成前已完成的历史任务补删；校验失败的任务不删除视频；已手动删除或 `paths.video` 为空的任务跳过；自动删除失败不影响校验成功与完成状态。

3. **结果校验按钮统一改名「任务完成」并强化反馈**
   - 任务详情结果区域的结果校验按钮统一显示为「任务完成」（未校验与已校验状态均使用该文案）；点击仍调用现有 `results:validateAndComplete(taskId, markdown)` 执行结果校验。
   - 校验失败时在按钮旁（结果操作区附近）显示醒目的失败提示（错误码与说明），保留现有错误信息与草稿；校验成功后显示明确的完成状态（最终笔记路径与校验摘要），并在需要时兼容既有重新校验入口。

4. **规格、接口与文档同步**
   - 新增固定设置通道（暂定 `settings:setAutoDeleteVideo(enabled)`）与 preload 窄方法（暂定 `setAutoDeleteVideo`），保持本地受信 origin 校验与白名单，不开放通用 invoke。
   - 阶段 6 更新正式规格：`bili23-download`（重试成功清理旧 attempt 条款）、`task-recovery`（自动删除视频与旧 attempt 清理语义）、`application-settings`（自动删除开关持久化与默认关闭）、`result-validation`（「任务完成」按钮与失败/成功反馈）及必要的架构/规则/PRD/领域模型文档。

## Existing Behavior To Preserve

- `material` 重试仍写入新的 `source/attempt-NNN` 目录；新 attempt 失败或取消时，不修改、不删除先前 attempt 的文件与记录，取消仍把当前 attempt 文件记为 `partial` 并阻止下游继续。
- 现有手动「删除视频」按钮、`tasks:deleteVideo(taskId)` 契约、错误码（`MATERIAL_NOT_READY`/`STAGE_BUSY`/`DELETE_FAILED`）、路径校验和只删当前 attempt 视频的语义不变；`deleted` 视频不参与后续产物校验。
- 任务包、字幕、元数据、用户结果、最终笔记、归档与回滚逻辑；`tail` 阶段与 `package`/`manual`/`result` 状态流转；任务锁、恢复与阶段重试/取消不变。
- 设置首次根目录选择、根目录校验、浏览器预设与自定义入口、`lastOpened`、损坏/未来版本保护、原子写与未知字段透传；现有 `settings.json` 字段与 `schemaVersion: 1` 保持；旧设置文件可直接读取且不会在加载时被改写。
- `results:validateAndComplete` 的校验顺序、错误码、原子写、回滚与草稿保留不变；校验成功仍写 `notes/final.md`、`final-note` artifact、`result.status='validated'`、`manual=succeeded`、`result=succeeded`；校验失败仍返回原错误码且不写最终笔记。
- 现有任务详情结果编辑器、保存草稿、轮询时保留 textarea 输入、已校验任务的最终笔记路径与校验摘要、重新校验能力；错误区与根目录不可用恢复入口不变。
- 除顶栏新增设置入口外，工作区侧栏/登录入口/浏览器面板布局与行为不变。

## Acceptance Criteria

1. **旧 attempt 清理（成功触发）**：同一任务连续重试 `material`，在旧 attempt 失败/取消并产生 `partial` 记录后，新 attempt 成功时旧 `source/attempt-NNN` 目录被删除，当前 attempt 目录保留；`task.json.artifacts` 中指向旧目录的记录全部移除，当前 attempt 产物记录保留且 `paths` 指向当前 attempt；任务包/结果/最终笔记等非旧 attempt 内容不受影响。
2. **旧 attempt 清理（失败/取消不清理）**：旧 attempt 存在时，新 attempt 失败或取消不会删除旧 attempt 目录或记录；当前失败/取消 attempt 的文件仍按现有语义记为 `partial`；之后下一次成功 attempt 才清理全部旧 attempt。清理范围仅限 `source/attempt-*`，不误删其他目录或当前 attempt。
3. **自动删除开关持久化与默认值**：旧 `settings.json` 无新字段时读为关闭；首次写入/保存根目录/其他设置更新后保留新字段；切换开关后 `settings.json` 写入 `autoDeleteVideo` 布尔值并保持 `schemaVersion: 1`、未知字段和其他设置字段不变；损坏或未来版本设置文件不被覆盖并返回既有错误码。
4. **设置面板入口与开关 UI**：正常设置状态下顶栏显示「设置」入口，点击打开设置面板并显示「处理完成后自动删除视频」开关，其初始状态与 `settings.json` 一致；切换成功立即反映保存结果，失败时显示错误并恢复原状态；面板可用键盘操作且可关闭；首次选择根目录/损坏/未来版本恢复界面保持不变。
5. **开关关闭时保持现状**：开关关闭（含默认旧设置）时，`results:validateAndComplete` 校验通过后视频文件保留、`paths.video` 不变、video artifact 仍为 `current`。
6. **开关开启时校验成功自动删除**：开关开启后，校验成功完成的任务自动删除当前 attempt 的视频文件，`paths.video=null`，对应 `current` video artifact 标为 `deleted`，`material` 仍为 `succeeded`，字幕/元数据/任务包/用户结果/最终笔记与下游阶段状态保持；返回/刷新后的任务状态显示视频已删除；已删除视频的任务再次校验不再删除或报错。
7. **开关开启但不该删除的场景**：校验失败、任务前已手动删除视频、`paths.video` 为空、设置读取失败或视频删除失败时，不错误改变任务其他数据；其中校验失败不删除视频且保持原失败语义，删除失败时校验成功与完成状态仍保留并保留原视频。
8. **「任务完成」按钮与反馈**：结果校验按钮在未校验与已校验状态均显示「任务完成」，点击执行现有结果校验流程；校验失败时在按钮旁醒目显示错误码与说明并保留草稿；校验成功后显示完成状态（最终笔记与校验摘要），重新校验入口仍可用；状态轮询不丢失已输入草稿。
9. **边界与安全**：自动删除只删除 `paths.video` 指向当前 attempt 目录内的视频文件，拒绝目录外/路径穿越路径且不改 `task.json`；不删除字幕、元数据、任务包、用户结果或最终笔记；设置 IPC 只接受本地受信 origin，非法参数返回稳定错误，不暴露通用 invoke 或远程页面 API；无 Cookie 值进入日志或产物。
10. **兼容与规格一致**：旧 `task.json`、旧 `settings.json` 可读取；`schemaVersion` 保持 `1`；`bili23-download`、`task-recovery`、`application-settings`、`result-validation` 及其相邻规格与文档同步更新「重试成功清理旧 attempt」「自动删除开关」「任务完成按钮」描述，消除旧规约冲突。
11. **质量与回归**：新增测试先失败后通过；阶段 5 记录 `npm run lint`、`npm run typecheck`、全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 与 `npm run make` 实际结果；旧 attempt 重试、删除视频、结果校验、设置存储/恢复、IPC 白名单、任务面板渲染与设置面板相关用例全部回归。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `bili23-download`:
  - 修改需求 `Material downloader fetches the target episode into an isolated attempt directory` 中「重试不修改旧 attempt」条款：保留新 attempt 独立目录与失败/取消不触碰旧 attempt，但新 attempt 成功后清理旧 `source/attempt-NNN` 目录与对应 artifact 记录。
  - 修改场景 `Retry uses a fresh attempt directory` 对应规则。
- `task-recovery`:
  - 修改需求 `Video deletion removes only the current attempt video file`（明确自动删除与手动删除共用当前 attempt 视频删除语义、保留下游状态、删除失败不影响完成）。
  - 新增/修改需求描述旧 attempt 清理与自动删除的恢复语义（已删除视频不视为失败，旧 attempt 清理不触碰当前 attempt）。
  - 修改恢复 UI 需求（自动删除后显示视频已删除）。
- `application-settings`:
  - 新增需求「处理完成后自动删除视频开关持久化」：默认关闭、字段归一化、原子保存、损坏/未来版本保护、固定 IPC/preload。
  - 新增场景覆盖旧设置缺字段、切换持久化、失败不覆盖。
- `result-validation`:
  - 修改需求 `Success writes ...` 与 `Result panel, preload and origin-checked IPC channels`：校验成功在开关开启时自动删除当前视频；结果按钮统一为「任务完成」，失败按钮旁醒目提示、成功显示完成状态。

## Impact

- 直接修改（阶段 2 细化）：
  - `src/main/task-orchestration.ts`：`material` 成功分支清理旧 `source/attempt-*` 目录与 `task.json.artifacts` 旧记录；提取当前 attempt 视频删除共用逻辑供 `deleteVideo` 与自动删除复用；`validateAndComplete` 成功分支读取自动删除设置并在开启时删除当前视频，保持失败/回滚与下游状态。
  - `src/shared/settings-schema.ts`：`AppSettings` 增加 `autoDeleteVideo: boolean`（旧文件缺省归一 `false`）。
  - `src/pipeline/settings-store.ts`：`normalizeSettings` 归一化新字段；新增保存自动删除开关的方法，复用 `readWritableSettings` 与原子写、保留未知字段与损坏/未来版本保护。
  - `src/main/ipc.ts`、`src/preload/index.ts`：新增固定 `settings:setAutoDeleteVideo(enabled)` 通道与窄 preload 方法；参数校验、受信 origin、错误码映射；白名单测试同步。
  - `src/main/index.ts`：为任务编排提供读取设置的依赖（仅主进程）。
  - `src/renderer/app.ts`、`src/renderer/settings-panel.ts`（或新增常规设置面板模块）、`src/renderer/styles.css`：顶栏「设置」入口、设置面板与自动删除开关 UI、保存状态/错误提示；不改首次配置/恢复面板行为。
  - `src/renderer/task-panel.ts`、`src/renderer/styles.css`：结果按钮文案统一「任务完成」，按钮旁失败醒目提示与成功完成状态；结果操作类型与 mock 同步。
  - 测试：`tests/integration/task-orchestration.test.ts`、`tests/integration/task-recovery-flow.test.ts`、`tests/integration/result-validation-flow.test.ts`、`tests/integration/ipc-security.test.ts`、`tests/unit/settings-store.test.ts`、`tests/unit/renderer-task-panel.test.ts`、`tests/unit/renderer-settings-panel.test.ts`（或新增）及相关夹具。
  - 阶段 6 文档：`.viberigor/specs/bili23-download/spec.md`、`task-recovery/spec.md`、`application-settings/spec.md`、`result-validation/spec.md`，以及必要的 `architecture.md`、`rules/project.md`、`prd.md`、`domain-model.md`、`README.md`。
- 上游/下游与接口：
  - `SettingsStore` / `settings.json`：新增 `autoDeleteVideo` 字段，`schemaVersion` 保持 `1`；`settings:get` 返回的设置加载结果包含该字段；旧文件不迁移、不自动改写。
  - 新增设置 IPC/preload 窄方法，返回保存结果或稳定错误码（`SETTINGS_CORRUPT`/`SETTINGS_TOO_NEW`/`SETTINGS_MISSING`/`ROOT_UNAVAILABLE` 等）；刷新、列表、任务详情字段不新增对外字段。
  - `TaskOrchestration` 依赖：新增读取自动删除开关的入口（设置存储或回调），测试默认关闭且不要求全部旧测试夹具改构造签名（可选依赖，缺省关闭）。
  - 既有 `tasks:deleteVideo`、`tasks:retry`、`results:validateAndComplete` 参数与成功返回形状保持；自动删除结果体现在返回 `task` 的 `paths.video`/artifact 中。
- 存量数据与状态：
  - 旧 `settings.json` 缺少 `autoDeleteVideo` 时读取归一为 `false`，下一次任何设置写入保留其他字段并写入该字段；未知字段继续透传。
  - 旧任务 `task.json` 中的历史 `partial`/`superseded` 旧 attempt 记录不会迁移；只在后续 `material` 成功时随旧目录一起清理。
  - 已完成的历史任务不会因打开开关被补删视频；只对之后校验成功完成的任务生效。
- 兼容/回退：新字段为向后兼容的附加字段，回退旧版本可读取并透传未知字段（旧版本忽略 `autoDeleteVideo` 不会自动删视频）；旧 attempt 清理在失败/取消时不改变现有行为；回退本变更代码后旧目录记录仍保留原有语义，已删除视频的任务保持 `paths.video=null`/`deleted` 兼容读取。

**阶段 1 已确认取舍（2026-12-30，用户确认）**
- 旧 attempt 清理时机：仅在新的 `material` attempt 成功后清理；清理除当前 attempt 外的旧 `source/attempt-NNN` 目录，并移除 `task.json.artifacts` 中指向这些旧目录的记录，保留当前 attempt 记录。
- 自动删除开关默认关闭，入口在顶栏「设置」面板，持久化到 `settings.json`，开启后对后续完成（结果校验通过）的任务自动删除当前视频。
- 结果按钮统一改名为「任务完成」；点击仍执行结果校验；失败在按钮旁醒目提示；成功后显示完成状态。
