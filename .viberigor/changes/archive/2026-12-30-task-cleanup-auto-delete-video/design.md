# Design

## Context

- **旧 attempt 现状**：`material` 每次重试由 `nextAttemptNumber`（`src/main/task-orchestration.ts:2592-2623`）同时参考 `stage.attempt`、`task.json.artifacts` 中 `source/attempt-NNN/` 记录和磁盘 `source/attempt-NNN` 目录取最大号递增，worker 只写新 attempt 目录。成功分支 `applyOutcomeSerial`（2923-2927 行）调用 `promoteArtifacts(task, dir, outcome.artifacts)` 把旧 `current` 视频/字幕/元数据标 `superseded`、写入新 `current` 记录并更新 `paths`，随后 `resetDownstreamStages` 重置字幕/任务包并把 `current` package 标 `superseded`；失败分支（2985-2995 行）把当前 attempt 文件追加为 `partial`，取消由 `recordCancelCleanup`（3002 行起）把当前 attempt 文件记为 `partial`。两者都只追加/改状态，不删旧目录，旧 `source/attempt-NNN` 目录和记录逐次累积。既有 `bili23-download` 规格第 82、141-145 行明确要求重试不修改/删除旧 attempt；本次按用户确认改写为「失败/取消的新 attempt 仍不触碰旧 attempt，新 attempt 成功后清理旧 attempt」。
- **视频删除现状**：`deleteVideo`（889-966 行）取全局 lane，检查根目录/任务存在与孤儿锁，重读任务，要求 `material=succeeded`，校验 `paths.video` 严格位于 `source/<currentDir>/` 且解析后位于任务目录内，`fs.rm(absolute,{force:true})` 成功后置 `paths.video=null`、把匹配的 `current` video artifact 标 `deleted`、更新 `updatedAt` 并 `updateTask`。`validateAndComplete`（2158-2310 行）在同一 lane 内完成校验、写 `result/user-result.md`、成功时写 `notes/final.md` 并追加 `current` `final-note`、置 `result.status='validated'`/`manual=succeeded`/`result=succeeded`，最后 `updateTask`；写失败逆序回滚并返回 `RESULT_WRITE_FAILED`。当前成功分支不删除视频。归档经验 `2026-12-24-task-recovery` 要求删除路径复用 lane/孤儿锁归一/重读任务与路径校验，新增错误通道先对齐规格；本次自动删除复用同一路径校验并只在完成写入提交后尽力执行，不引入新任务错误码。
- **设置现状**：`AppSettings`（`src/shared/settings-schema.ts:7-16`）为 `schemaVersion: 1`、`taskRootPath`、`browserEntries`、`lastOpened` 加未知字段索引；`normalizeSettings`（`src/pipeline/settings-store.ts:152-178`）拆分已知字段、保留未知字段并把缺失/非法值归一默认值；`saveTaskRoot`/`upsertBrowserEntry`/`removeBrowserEntry`/`updateLastOpened` 通过 `readWritableSettings` 读取可写设置、复用 `writeAtomic` 原子写，损坏/未来版本设置返回 `SETTINGS_CORRUPT`/`SETTINGS_TOO_NEW` 且不覆盖。`src/main/ipc.ts:136-159` 已有 `settings:get`/`chooseTaskRoot`/`repairCorrupt`/`archiveFutureVersion` 四个本地受信通道，preload（`src/preload/index.ts:23-29`）暴露窄方法。设置故障/首次选择由 `renderSettingsPanel`（`src/renderer/settings-panel.ts`）独占根节点渲染；正常 `renderApplication`（`src/renderer/app.ts:30-135`）顶栏 `app-nav-actions` 当前只追加 `loginContainer`。`styles.css` 已用 `login-panel-container` 相对定位 + `login-panel` 绝对定位下拉面板（216-238 行）、`#root > .settings-panel { margin: 16px; }`（443-445 行）保留首次/恢复面板边距（见归档 `2026-12-28-bilibili-style-layout`）。本次沿用同类下拉面板和现有 CSS 变量，不引入新设计变量、组件库或状态管理库。
- **结果面板现状**：`result-validation` 规格要求 `package` 成功后显示结果编辑区、保存/校验按钮、`invalid` 的错误码/消息/重试动作、`validated` 的最终笔记路径/校验摘要与重新校验入口，轮询保留草稿。`renderResultDetail`（`src/renderer/task-panel.ts:3363-3459`）在 `result-detail` 内文本域下方渲染 `.result-actions`（`result-save`、`result-validate`），当前按钮文案为 `校验并完成`/`重新校验`；错误节点 `result-error-code`/`result-error-message`/`result-retry-action` 在操作区之后单独输出，IPC 失败主要写到顶部 `errorRegion`（`task-error`）；成功节点 `result-final-note`/`result-validation` 为普通文本块。`callResultAction`（3461-3493 行）失败时写 `errorRegion` 并 `loadDetail`，成功时回填草稿并 `loadDetail`/`refreshList`；`resultEditorTaskId`/`resultEditor` 保存同一任务文本域以跨轮询保活。归档 `2026-12-24-result-validation` 记录了 textarea DOM 保活、轮询/切换任务隔离、失败保留草稿与回滚约束；本次保留这些状态归属，仅在结果块内增加靠近按钮的反馈容器与文案/样式。
- **归档经验引用**：`2026-12-24-subtitle-evidence-package` 规定 `material` 重试淘汰旧 `current` 记录但保留旧 attempt；本设计在成功后统一清理旧 attempt 目录及全部旧 attempt 记录，当前 attempt 记录与非 attempt 产物（package、notes 等）不受影响。`2026-12-24-bili23-link-download` 的 `nextAttemptNumber` 依赖磁盘目录与 artifact 记录取号，清理后仍从 `stage.attempt` 继续递增。`2026-12-29-task-detail-collection-batch` 展示了渲染层闭包状态 + `activeTaskId`/请求 token + 纯文本渲染的做法，本次设置菜单保存状态与结果反馈沿用同一模式。

## Goals / Non-Goals

**Goals:**

- 新 `material` attempt 成功并完成产物提升/下游重置后，删除同一任务 `source/` 下除当前 attempt 外的旧 `source/attempt-NNN` 目录，并移除 `task.json.artifacts` 中指向这些旧 attempt 的记录；保留当前 attempt 目录与记录；失败/取消不清理旧 attempt。
- `settings.json` 新增默认关闭的 `autoDeleteVideo` 布尔设置（`schemaVersion` 保持 `1`），顶栏新增「设置」入口与「处理完成后自动删除视频」开关，切换原子持久化，保留未知字段、其他设置与损坏/未来版本保护。
- 开启该设置后，`results:validateAndComplete` 校验成功并提交完成状态后尽力删除当前 attempt 视频（复用现有删除路径校验与记录语义）；失败/关闭/已删/读取失败/删除失败均不影响校验成功与完成状态。
- 结果校验按钮统一文案为「任务完成」，失败在按钮旁醒目显示错误码与说明，成功在按钮旁显示完成状态（最终笔记路径与校验摘要），保留草稿、轮询与重新校验能力。
- 规格、IPC/preload、测试与文档同步，旧 `task.json`/`settings.json` 与现有恢复面板兼容。

**Non-Goals:**

- 不改变 `material` 下载实现、attempt 目录命名/取号规则、失败/取消时的 `partial` 记录与锁语义；不清理任务包、字幕、结果、最终笔记、归档或非 `source/attempt-*` 内容。
- 不迁移历史 `task.json`/`settings.json`，不对已完成历史任务补删视频，不在加载设置时改写文件。
- 不新增通用 IPC invoke、不暴露通道给远端浏览器视图、不新增设置页路由/窗口/第三方隐藏配置、不把设置同步到环境变量。
- 不改变手动「删除视频」通道、错误码与按钮行为，不新增任务状态字段或 `schemaVersion`。
- 不重做设置故障/首次选择面板、登录面板或任务详情整体布局；不引入新的前端框架、状态库或设计 token。

## Impact Analysis

- **Direct changes**:
  - `src/main/task-orchestration.ts`：`material` 成功分支在 `promoteArtifacts`/`resetDownstreamStages` 后调用尽力清理旧 attempt 目录与 artifact 记录；提取/复用当前 attempt 视频路径校验与删除辅助逻辑；`TaskOrchestrationDeps` 新增可选 `loadSettings`；`validateAndComplete` 完成提交后按设置尽力自动删除当前视频，返回形状不变。
  - `src/main/index.ts`：构造 `TaskOrchestration` 时传入 `loadSettings: () => settingsStore.load()`。
  - `src/shared/settings-schema.ts`：`AppSettings` 新增必填 `autoDeleteVideo: boolean`。
  - `src/pipeline/settings-store.ts`：`normalizeSettings` 归一化 `autoDeleteVideo`（非布尔/缺失为 `false`）；`saveTaskRoot` 保留/补默认值；新增 `setAutoDeleteVideo(enabled)` 复用 `readWritableSettings`/`writeAtomic` 并保留未知字段与其他设置。
  - `src/main/ipc.ts`、`src/preload/index.ts`：新增受信固定通道 `settings:setAutoDeleteVideo(enabled)` 与 preload 窄方法 `setAutoDeleteVideo(enabled)`；非布尔参数返回 `INVALID_SETTING`，其余沿用设置存储错误码。
  - `src/renderer/settings-panel.ts`：`SettingsApi` 增加 `setAutoDeleteVideo(enabled: boolean): Promise<SettingsSaveResult>`。
  - `src/renderer/settings-menu.ts`（新增）：顶栏「设置」触发按钮与设置浮层/开关，管理保存中/成功/失败状态与键盘关闭。
  - `src/renderer/app.ts`：正常设置状态挂载设置菜单容器到 `app-nav-actions`（与登录容器并列）；故障/首次设置仍只走原 `renderSettingsPanel`，不改其行为。
  - `src/renderer/task-panel.ts`、`src/renderer/styles.css`：结果按钮文案统一「任务完成」；结果操作区旁新增错误/成功反馈容器与状态、使用现有设计变量样式；设置菜单与容器样式。
  - 测试：`tests/integration/settings-store.test.ts`（或现有 settings-store 测试文件路径）、`tests/integration/ipc-security.test.ts`、`tests/integration/task-orchestration.test.ts`、`tests/integration/task-recovery-flow.test.ts`、`tests/integration/result-validation-flow.test.ts`、`tests/integration/local-scaffold-flow.test.ts`（如契约受影响）、`tests/unit/renderer-task-panel.test.ts`、新增 `tests/unit/renderer-settings-menu.test.ts` 及相关设置夹具。
  - 阶段 6 文档：`.viberigor/specs/bili23-download/spec.md`、`task-recovery/spec.md`、`application-settings/spec.md`、`result-validation/spec.md`，以及必要的 `architecture.md`、`rules/project.md`、`prd.md`、`domain-model.md`、`README.md`。
- **Upstream / downstream and interfaces**:
  - `task.json`：不新增字段、不改 `schemaVersion`。`material` 成功后 `artifacts` 不再保留已删除旧 attempt 路径的记录，`paths.source/video/subtitle` 仍指向当前 attempt；失败/取消语义不变；历史记录不批量迁移。自动删除成功后 `paths.video=null`、当前 attempt 视频 artifact 为 `deleted`，与手动 `tasks:deleteVideo` 结果一致。
  - `settings.json`：新增附加布尔字段 `autoDeleteVideo`，`schemaVersion: 1`。旧文件缺字段读取归一为 `false` 且加载不写盘；下一次任何设置保存写入该字段并保留未知字段/其他字段；损坏或未来版本文件读取/保存返回原错误码且文件不动。`settings:get` 成功结果 `value` 包含 `autoDeleteVideo`。
  - 新 IPC `settings:setAutoDeleteVideo(enabled)`：仅本地受信 origin；参数非布尔返回 `{ ok:false, code:'INVALID_SETTING', message:'自动删除视频开关取值无效。' }`；成功返回 `{ ok:true, value: AppSettings }`；设置不可写沿用 `SETTINGS_CORRUPT`/`SETTINGS_TOO_NEW`/`SETTINGS_MISSING`/`ROOT_UNAVAILABLE`（含 `message`）。preload 只新增窄方法 `setAutoDeleteVideo(enabled)`，不暴露通用 invoke。
  - `TaskOrchestrationDeps.loadSettings?: () => Promise<SettingsLoadResult>`：可选依赖，缺省视为关闭，旧构造点/测试夹具无需强制改动；主进程注入 `settingsStore.load`。`results:validateAndComplete` 参数、成功/失败返回形状与错误码不变，成功返回的 `task` 在自动删除生效时反映 `paths.video=null` 与 `deleted` artifact。
  - 渲染层：`SettingsApi` 新增必填方法（所有 `ApplicationApi`/设置 mock 同步）；新增 `data-testid`：`settings-toggle`、`settings-menu`、`settings-close`、`auto-delete-video`、`auto-delete-video-description`、`settings-menu-status`、`settings-menu-error`；结果区保留 `result-validate`、`result-save`、`result-input`、`result-final-note`、`result-validation`、`result-error-code`、`result-error-message`、`result-retry-action`、`result-status`，新增 `result-feedback-error`、`result-feedback-success`、`result-complete-status`、`result-feedback-code`、`result-feedback-message`。旧 `task-error` 错误区继续保留，兼容既有全局错误与根目录恢复入口。
- **Existing data and state**:
  - 旧 `settings.json` 缺 `autoDeleteVideo` 读取为 `false`，加载不改写；写回时保留未知字段、自定义浏览器入口与 `lastOpened`。
  - 旧 `task.json` 中历史 `partial`/`superseded`/旧 `current` 记录不迁移；后续 `material` 成功时随旧目录清理，清理失败（个别目录无法删除）保留该目录对应记录，不使当前成功失败。
  - 已手动删除或 `paths.video=null` 的任务再次校验不报错、不重复删除；开启开关前已完成的历史任务不被补删。
  - 结果编辑草稿与结果反馈存于渲染闭包：草稿继续由 `resultEditorTaskId`/`resultEditor` 跨轮询保活；结果反馈按活动任务保存，切换任务清空，不写入 `task.json`。

## Decisions

### D1. `material` 成功分支清理旧 attempt 目录与记录（尽力而为，不触碰当前 attempt）

- 在 `applyOutcomeSerial` 的 `stageName === 'material'` 成功分支中，完成 `promoteArtifacts` 与 `resetDownstreamStages` 后、**同一次 `updateTask(task)` 之前**（约 2967 行前）调用内部清理 `cleanupOldMaterialAttempts(task, currentDir)`，清理产生的 artifact 变更随同一次 `updateTask` 落盘：
  - `currentDir = attemptDirName(stage.attempt)`（当前 attempt 目录名）；`taskDir` 为 `<taskRoot>/<taskId>`。
  - 候选旧 attempt 目录集合 = 以下两处去重、排除 `currentDir`、仅保留匹配 `/^attempt-\d+$/` 的名称：
    1. 遍历 `task.artifacts`，从 `path` 用 **统一正则** `/^source\/(attempt-\d+)(?:\/|$)/` 提取名称（覆盖 `source/attempt-NNN/video.mp4`、`source/attempt-NNN/subtitle.srt`、`source/attempt-NNN` 目录本体记录、`source/attempt-NNN/` 前缀等所有形态）；
    2. 尽力 `fs.readdir(<taskDir>/source, { withFileTypes: true })`，收集 `entry.isDirectory()` 且匹配 `/^attempt-\d+$/` 的条目（覆盖无记录的孤儿目录）。
  - 逐个候选目录构造绝对路径并校验 `path.resolve(dir) === path.resolve(<taskDir>/source/<name>)` 后 `fs.rm(absolute, { recursive: true, force: true })`：
    - 删除成功，**或目录本已不存在（`fs.rm` 不抛错）** → 把 `name` 记入 `removed`；
    - 抛错（权限、占用等） → 忽略，**把 `name` 留在 `removed` 之外**（保留文件和对应记录）；
    - 整体清理不得向阶段结果抛错。
  - 清理后在 `task.artifacts` 中移除路径匹配 `/^source\/(attempt-\d+)(?:\/|$)/`、捕获名不等于 `currentDir` 且属于 `removed` 的记录（包括 `source/attempt-NNN` 本体记录与文件级记录）。当前 attempt 的记录、非 `source/attempt-*` 路径记录（`package/...`、`notes/...`、`result/...` 等）与未知形状保持原样。
  - 清理失败（读目录失败/删目录失败）只影响对应旧目录及其记录，不改变 `material=succeeded`、当前 attempt、下游重置或现有 `updateTask` 失败语义；`nextAttemptNumber` 仍从 `stage.attempt` 继续递增，不因清理而回退编号（**注意**：目录级记录 `source/attempt-NNN` 已一并清理，`ATTEMPT_PATH_PATTERN` 扫描不到已删旧目录，编号自然递增）。
- 失败/取消分支（含 `recordCancelCleanup`）完全不调用清理；新 attempt 失败或取消只记录自己的 `partial` 记录，旧 attempt 目录与记录保持。
- 放弃：在重试开始时清理旧 attempt、按 artifact 类型清理或把旧 attempt 移到回收站/归档目录。那会在新 attempt 失败时破坏回退/诊断所需的旧 attempt，且超过用户确认的「成功后删除旧目录与记录」范围。
- 验证方式：集成测试驱动真实目录（旧 `attempt-001/002`、当前 `attempt-003`），断言成功后旧目录不存在、当前目录与文件存在、旧路径 artifact 记录全部移除、当前与非 attempt 记录保留；失败/取消用例断言旧目录与记录不变；另测「只有旧 artifact 记录而目录不存在」「有旧目录无记录」「旧目录删除失败保留记录」与 `nextAttemptNumber` 继续递增（删除失败可用单测/文件系统模拟覆盖）。

### D2. 提取当前 attempt 视频删除辅助逻辑，自动删除在**同一 lane 内、同一次 `updateTask` 前**合入完成态

- 从 `deleteVideo` 提取私有辅助（均不获取 lane、不写盘，仅修改内存 `task` 对象）：
  - `resolveCurrentAttemptVideo(task, taskDir)`：按现有 `deleteVideo` 规则校验 `paths.video` 为字符串、以 `source/${resolveSourceAttemptDir(task)}/` 开头、路径段不含 `..`、解析后绝对路径位于 `path.resolve(taskDir) + path.sep` 之内，返回 `{ videoPath, absolute }` 或 `null`。
  - `removeCurrentAttemptVideo(task, taskDir)`：路径非法返回 `'invalid'`；`fs.rm(absolute,{force:true})` 抛错返回 `'failed'`；成功则置 `paths.video=null`、把 `path===videoPath && kind==='video' && lifecycle==='current'` 的 artifact 标 `deleted`、更新 `task.updatedAt`，返回 `'deleted'`（**不调用 `updateTask`**，仅改内存对象）。`deleteVideo` 继续保留自己的检查顺序/错误码（`MATERIAL_NOT_READY`/`DELETE_FAILED`）、`updateTask` 调用与返回 `{ok:true, task}`，行为不变；`paths.video` 为 null/非字符串在手动删除仍返回 `DELETE_FAILED`。
- `TaskOrchestrationDeps` 增加可选 `loadSettings?: () => Promise<SettingsLoadResult>`（`main/index.ts:124-127` 构造处注入 `() => settingsStore.load()`）。内部 `isAutoDeleteVideoEnabled()`：未注入、`load` 抛错或 `load` 返回 `ok:false`（含 `missing`/`corrupt`/`future-version`/`root-unavailable`）一律视为 `false`；仅 `ok:true && value.autoDeleteVideo === true` 启用。
- `validateAndComplete` 在 `outcome.valid` 分支：现有写文件、状态变更保持不变；**在 `try { await this.deps.taskStore.updateTask(task) }` 之前**（约 2288 行前）插入自动删除逻辑：
  1. `await isAutoDeleteVideoEnabled()`；为 `false` 跳过，直接进入现有 `updateTask`。
  2. 调用 `removeCurrentAttemptVideo(task, taskDir)`：
     - `'invalid'`（路径非法/`paths.video` 为 null/非字符串）→ 跳过，不删任何文件、不改记录。
     - `'failed'`（`fs.rm` 抛错）→ 跳过，保持原视频与完成记录不变。
     - `'deleted'` → 内存 `task` 已带 `paths.video=null` 与 `deleted` artifact。
  3. **随后进入现有 `try { await this.deps.taskStore.updateTask(task) }`**（同一次写盘），失败回滚按现有逻辑（`restoreFiles`）把视频文件**不**恢复（已删除文件不可逆），但返回 `RESULT_WRITE_FAILED`，校验不判成功。此取舍：自动删除属于完成态一部分，写盘失败整体回滚，避免「校验成功但任务未持久化」的中间态。
  4. 成功返回时 `task` 已反映 `paths.video=null` 与 `deleted` artifact，前端直接拿到删除后状态。
- 自动删除仅由 `results:validateAndComplete` 校验成功触发，`results:saveUserResult`、校验失败、`package` 变更失效、历史任务加载/列表不触发。实现不要求 `material` 状态额外判断（成功包必然对应成功 material；路径校验已限定当前 attempt），`paths.video=null`（已删除/无视频）自然跳过。
- 复用辅助而不是在 `validateAndComplete` 内再调 `deleteVideo`：后者会重新 `acquireLane`（同一 lane 正在持有，返回 `STAGE_BUSY`）并重复 root/锁检查；提取后手动与自动共享路径校验/删除/记录更新语义，但手动通道行为与错误码保持。
- 放弃：在 `updateTask` 前先删视频但分两次写盘。那样会在 lane 内产生中间态，且失败回滚无法恢复已删除视频；合并为同一次 `updateTask` 保证原子性，删除失败（`fs.rm` 抛错）直接跳过不改内存对象，不影响校验成功。

### D3. `settings.json` 增加 `autoDeleteVideo`，固定受信设置通道保存

- `AppSettings` 增加 `autoDeleteVideo: boolean`。`normalizeSettings` **显式解构** `autoDeleteVideo`（避免落入未知字段重复），返回 `autoDeleteVideo: typeof autoDeleteVideo === 'boolean' ? autoDeleteVideo : false`，其余未知字段继续展开透传；`load()` 不写盘。`saveTaskRoot` 构造新对象显式包含 `autoDeleteVideo: existing?.autoDeleteVideo ?? false`；其余设置写路径展开已归一化 `settings` 自然保留。
- `SettingsStore.setAutoDeleteVideo(enabled: boolean): Promise<SettingsSaveResult>`，其中 `SettingsSaveResult` 统一为 `{ok:true, value: AppSettings} | {ok:false, code: string, message?: string}`（与 `settings:get` 返回 `value` 对齐，现有 `saveTaskRoot` 已用此形状）：
  - 通过 `readWritableSettings()` 读取；不可写时按原码返回 `{ok:false, code, message}`（损坏/未来版本/缺根目录/根目录不可用均不覆盖文件）。
  - 若当前已等于 `enabled`，返回 `{ok:true, value: readable.settings}` 不重写（仍先完成可写性检查）。
  - 否则构造 `{...readable.settings, browserEntries: sanitizeBrowserEntries(...), lastOpened: {...}, autoDeleteVideo: enabled}` 并 `writeAtomic`，保留未知字段、自定义入口与 `lastOpened`，返回 `{ok:true, value: settings}`。
- `ipc.ts` 注册 `settings:setAutoDeleteVideo`：`trusted(event, (enabled) => ...)`，先校验 `typeof enabled === 'boolean'`，非布尔返回 `INVALID_SETTING_VALUE` 及固定中文消息「自动删除视频开关取值无效。」；否则调用 `settingsStore.setAutoDeleteVideo(enabled)`。`preload/index.ts` 新增 `setAutoDeleteVideo: (enabled: boolean) => ipc.invoke('settings:setAutoDeleteVideo', enabled)`。不暴露通用 invoke，安全白名单与 preload 键测试同步。
- 放弃：新增独立 `preferences.json` 或把开关放进 `task.json`/浏览器入口字段。那会多一套持久化/损坏恢复契约，且开关是应用级设置，放进 `settings.json` 可复用现有原子写与保护。

### D4. 顶栏「设置」菜单与自动删除开关界面

- **SettingsApi 扩展**：`src/renderer/settings-panel.ts` 导出的 `SettingsApi` 新增必填方法：
  ```ts
  setAutoDeleteVideo(enabled: boolean): Promise<{ ok: true; value: AppSettings } | { ok: false; code: string; message?: string }>;
  ```
  所有测试 mock（`renderer-task-panel.test.ts` 8 处、`renderer-browser-panel.test.ts` 1 处等）同步补齐此方法（可默认 mock 返回 `{ok:true, value: {autoDeleteVideo: enabled, ...}}`）。
- **入口与布局**：`renderApplication` 在 `settings.ok` 正常路径中，于 `app-nav-actions` 内登录容器旁挂载 `settings-panel-container` 容器（新增模块 `src/renderer/settings-menu.ts`），内含触发按钮（`settings-toggle`，文本「设置」、`aria-haspopup="dialog"`、`aria-expanded`、`aria-controls`）与初始 `hidden` 的浮层（`settings-menu`，`role="dialog"`、`aria-label="设置"`）。浮层沿用现有登录下拉面板的绝对定位/白底/边框/圆角/最大高度，**容器用 `position: relative`，面板用 `position: absolute; z-index: 40` 与登录面板同层**，`right:0; top:calc(100% + 8px); width:min(360px, calc(100vw - 24px)); max-height:calc(100vh - 80px); overflow:auto;`，使用现有 CSS 变量与字号。首次/损坏/未来版本/根目录不可用仍由原 `renderSettingsPanel` 渲染，不出现正常顶栏入口，不改其边距与恢复按钮。
- **开关与文案**：浮层内含标题「设置」、关闭按钮（`settings-close`，文本「关闭」）、一行 label 包裹的原生复选框开关（`type="checkbox" role="switch"`，`auto-delete-video`，文本「处理完成后自动删除视频」）与说明（`auto-delete-video-description`，文本「开启后，任务通过结果校验时会自动删除当前视频；字幕、任务包和最终笔记会保留。」）、状态区（`settings-menu-status`，`role="status"`）和错误区（`settings-menu-error`，`role="alert"`）。
- **数据归属与状态**：`savedEnabled` 初始取 `renderApplication` 已加载的 `settings.value.autoDeleteVideo`（单一已持久化来源）；`saving` 保存中标记；不使用乐观更新，不复制其他设置字段。浮层显隐状态仅存模块闭包。界面状态清单：

  | 状态 | 用户看到什么、能做什么 |
  |---|---|
  | 首次加载 | 不适用：设置已在 `renderApplication` 取得；加载失败走原恢复面板，不渲染顶栏。 |
  | 没有数据 | 不适用：`autoDeleteVideo` 归一为布尔默认 `false`，开关总为开/关之一。 |
  | 关闭（默认） | 开关 `checked=false`，状态区空，用户可打开浮层并切换；不自动删除视频。 |
  | 打开浮层/关闭 | 点击「设置」切换显隐并同步 `aria-expanded`；`settings-close` 或浮层内 `Escape` 关闭并把焦点还给触发按钮；不修改保存值。 |
  | 提交中 | 切换后立即禁用复选框（`disabled`），状态区显示「保存中…」，忽略/阻止重复切换；关闭按钮和面板仍可用。 |
  | 提交成功 | 复选框状态取返回 `value.autoDeleteVideo`（与请求一致），状态区显示「已保存」，错误区清空；浮层保持打开。 |
  | 提交失败 | 复选框恢复 `savedEnabled`，状态区清空，错误区以醒目样式显示 `${code}: ${message}`（无 code 时显示消息或固定失败文案），浮层保持打开可再次切换；`ROOT_UNAVAILABLE` 等文案原样显示。 |
  | 请求抛错 | 恢复 `savedEnabled`，错误区显示「保存设置失败: <message>」，可重试。 |
  | 内容极端/窄窗口 | 浮层宽度受 `calc(100vw - 24px)` 限制，label 与说明自动换行，最大高度内滚动，不横向溢出顶栏。 |

- **请求与状态隔离**：每次 change 捕获 `desired`，仅当不同于 `savedEnabled` 且不在 `saving` 时调用 `api.setAutoDeleteVideo(desired)`；`then/catch/finally` 若节点已随应用重渲染移除则安全空操作。保存成功更新 `savedEnabled` 和复选框；失败只恢复 UI 显示，不重写 `settings.json`。
- **可访问性**：原生按钮/复选框/关闭按钮可 Tab 聚焦，沿用全局 `button:focus-visible`/`input:focus-visible` 样式；`role="dialog"` 非模态不抢焦点、无背景遮罩；状态/错误区域使用 `role="status"`/`role="alert"` 供读屏播报。阶段 5 视觉/键盘走查按最窄窗口与 360px 侧栏宽度回归。
- 放弃：把开关放进 `renderSettingsPanel`（故障恢复面板）或侧栏任务面板。前者只在设置不可用时出现且会被恢复流程替换，不符合「正常顶栏设置入口」；后者会混入任务创建/详情区域。放弃模态全屏对话框：现有登录设置均为顶栏下拉浮层，弹窗会遮挡浏览器工作区且需额外焦点管理。

### D5. 结果按钮统一「任务完成」，按钮旁醒目错误/成功反馈

- 结果按钮 `result-validate` 在未校验、校验失败与已校验状态统一文案「任务完成」，保留 `.primary`、点击调用现有 `results:validateAndComplete(taskId, textarea.value)`；不新增独立重新校验按钮，已校验任务再次点击「任务完成」即现有重新校验入口。保存草稿按钮保持「保存草稿」。
- **反馈状态跨渲染持久化**：模块级 `const resultFeedback = new Map<string, { code: string; message?: string }>()` 保存每任务的 IPC 失败反馈；`openTask` 切换任务时 `resultFeedback.delete(oldTaskId)`；`callResultAction` 失败时 `resultFeedback.set(taskId, {code, message})` 并 `rerenderCurrentDetail`；`renderResultDetail` 读取 `resultFeedback.get(taskId)` 决定是否渲染按钮旁错误容器。`resultEditor`/`resultEditorTaskId` 同理保活草稿。
- 在 `.result-actions` 之后、结果块内紧邻按钮的位置渲染反馈容器；状态由已有结果/阶段数据 + `resultFeedback.get(taskId)` 决定：
  - `result.status === 'validated'`：渲染成功反馈（`result-feedback-success`，`role="status"`，样式使用现有蓝色 soft/accent 变量），首行完成状态 `result-complete-status` 文本「任务已完成」，内部保留 `result-final-note`（`最终笔记：<路径>`）与 `result-validation`（`校验通过：版本 N / 锚点 M`）。按钮仍显示「任务完成」且文本域可编辑。**此时清空 `resultFeedback.delete(taskId)`。**
  - 校验失败（服务端已落 `result.status='invalid'` 且 `result` 阶段带错误）：在按钮旁渲染醒目错误容器（`result-feedback-error`，`role="alert"`，危险色背景/边框/文字），内部使用现有 `result-error-code`、`result-error-message`、`result-retry-action`（从原位置移到该容器），并把原 `result-status`「结果校验未通过。」保留在结果区；草稿保留。
  - 提交结果校验/保存的 IPC 返回 `ok:false`（如 `PACKAGE_VERIFY_FAILED`、`STAGE_BUSY`、`NO_TIME_ANCHOR`）或 promise 抛错：`resultFeedback.set(taskId, {code, message})` 并 `rerenderCurrentDetail(taskId)`，按钮旁渲染 `result-feedback-error`（`role="alert"`），内含 `result-feedback-code`（有 code 时）与 `result-feedback-message`；同时保留 `errorRegion` 写 `${code}: ${message}` 与 `ROOT_UNAVAILABLE` 恢复入口、`loadDetail`/`refreshList` 既有处理。
  - **去重/优先级**：若当前任务的 `resultFeedback` 存在且服务端结果错误码相同，使用服务端错误节点（含 `retry-action`）渲染一次；若反馈存在但服务端无错误或错误码不同，显示最新 `resultFeedback` 错误容器（隐藏旧服务端错误直到反馈清除）；反馈清除后回到服务端结果状态。`resultFeedback` 在切换/关闭/清空任务、保存草稿、再次点击「任务完成」时清空，成功后由 `validated` 状态渲染成功反馈；轮询重渲染保留同一任务反馈与文本域内容。
- 样式只使用 `styles.css` 现有变量：`.result-actions` 增加 flex/wrap 间距；`.result-feedback` 增加边距、内边距、圆角、字号；`.result-feedback-error` 使用 `--color-danger`/`--color-danger-bg`/`--color-danger-border`，`result-feedback-code` 加粗；`.result-feedback-success` 使用 `--color-accent`/`--color-brand-blue-soft`/`--color-border` 与深色正文，保证可读对比度。全部动态文本（错误码、消息、路径、校验摘要）继续用 `textContent` 渲染，不解析 HTML。
- 放弃：只把失败信息留在顶部 `errorRegion` 或 `result` 阶段列表文字中。位置远离操作按钮，用户点击后不易发现；新增按钮旁错误/成功容器同时保留原 `task-error` 兼容既有全局错误和恢复入口。

### D6. 兼容、测试与文档同步边界

- 不修改任何 `schemaVersion`，不迁移旧文件。旧 `settings.json` 无 `autoDeleteVideo` 读为关闭、加载不改写；任意设置保存写回新字段并透传未知字段；旧版本应用读取新文件时把 `autoDeleteVideo` 当未知字段保留（不自动删视频），回退兼容。
- 旧 `task.json` 在加载/列表/结果校验中不迁移；旧 attempt 清理只由新的 `material` 成功触发，历史记录保留到下次成功或手动处理。自动删除只对开启后校验成功的任务生效，不补删历史完成视频。
- 阶段 6 同步正式规格：`bili23-download` 把「重试不修改/删除旧 attempt」改为「新 attempt 独立目录且失败/取消不改旧 attempt；新 attempt 成功后清理旧 attempt 目录与对应 artifact 记录、保留当前 attempt」并更新场景；`task-recovery` 说明自动/手动删除共用当前 attempt 视频删除语义、自动删除失败不影响完成、旧 attempt 清理语义与视频已删除显示；`application-settings` 增加 `autoDeleteVideo` 默认关闭、归一化、原子保存/保护、固定 IPC/preload 与设置菜单入口；`result-validation` 更新成功分支自动删除、按钮「任务完成」与按钮旁错误/成功反馈。同步必要的架构 IPC/数据流说明、项目规则固定通道/设置约束、PRD 界面/需求描述、领域模型术语（必要时）与 README。

## Compatibility

- **持久化数据**：`settings.json` 仍是 `schemaVersion: 1`，新增 `autoDeleteVideo` 为可选兼容附加字段（读取时缺省归一 `false`，写入时输出布尔）；未知字段、默认/自定义浏览器入口与 `lastOpened` 保留。`task.json` 结构无变化，只清理旧 attempt artifact 记录并在自动删除时沿用 `paths.video=null` + `deleted` video artifact 的既有已删除语义。
- **IPC/preload**：新增固定通道 `settings:setAutoDeleteVideo(enabled)` 与 preload 方法 `setAutoDeleteVideo(enabled)`；`settings:get` 成功返回的 `value` 多出 `autoDeleteVideo` 字段。`results:validateAndComplete`、`tasks:deleteVideo`、`tasks:retry` 等既有通道参数与返回形状不变（自动删除体现在返回 `task` 的 `paths.video`/artifact）。安全白名单、preload 键数组与设置 IPC 集成测试同步更新，不开放通用 invoke。
- **设置存储行为**：旧设置加载不写盘、不改写未知字段；`saveTaskRoot` 新文件写入 `autoDeleteVideo: false`，已有值保留；`upsertBrowserEntry`/`removeBrowserEntry`/`updateLastOpened` 展开归一设置保留该字段；损坏/未来版本/根目录不可用保存均不覆盖文件。既有设置故障面板与恢复流程不变。
- **渲染层 API 与夹具**：`SettingsApi` 新增必填 `setAutoDeleteVideo`，`tests/unit/renderer-task-panel.test.ts`、`tests/unit/renderer-browser-panel.test.ts` 等所有 `getSettings`/设置 mock 补 `autoDeleteVideo: false` 与 `setAutoDeleteVideo`（必要时可默认 mock 返回布尔值）；`renderApplication` 正常设置渲染新增设置菜单，既有 `choose-root`/恢复面板测试不触发新面板。结果按钮文字断言从「校验并完成」/「重新校验」改为「任务完成」，同时保留错误码/消息/重试动作/最终笔记/摘要 testid 断言并新增按钮旁反馈断言。
- **回退**：代码按检查点提交分段 `git revert` 即可重新构建；设置字段为附加字段，旧版本读取并透传未知字段，不会损坏设置；`task.json` 无 schema 变更，旧版本仍可处理当前任务与已删视频任务（已删除视频 `paths.video=null` 的恢复语义已在 `task-recovery` 规定）。已被清理的旧 attempt 文件和被自动删除的视频无法通过回退恢复（符合用户确认的删除行为），回退只停止后续自动清理/删除；无需数据备份。

## Regression Scope

- **设置存储/IPC**：`tests/integration/settings-store.test.ts` 覆盖旧设置缺字段读取默认 `false`、显式 `true`/`false` 与非法值归一、加载不写盘、`setAutoDeleteVideo` 原子写与幂等、保留未知字段/自定义入口/`lastOpened`、损坏/未来版本/根目录不可用拒绝且文件逐字不变、`saveTaskRoot` 首次写默认值。`tests/integration/ipc-security.test.ts` 覆盖通道白名单、preload API 键数组、`settings:get` 返回新字段（如涉及断言）、`settings:setAutoDeleteVideo` 受信 origin 拒绝、非布尔参数 `INVALID_SETTING`、成功/错误码透传、无通用 invoke；`local-scaffold-flow.test.ts` 设置相关重启/读取回归。
- **任务编排**：`tests/integration/task-orchestration.test.ts` 覆盖 `material` 重试成功清理旧目录与旧记录、保留当前 attempt/非 attempt 产物、失败/取消不清理不修改旧 attempt、仅记录无目录与仅目录无记录、删除失败尽力保留；现有「assigns a fresh attempt directory」用例更新为新成功清理语义与失败/取消分支断言。`tests/integration/task-recovery-flow.test.ts` 覆盖手动 `deleteVideo` 行为不变（路径校验/错误码/记录）、自动删除开关关闭保持视频、开启校验成功删除当前视频并保留字幕/元数据/任务包/结果/最终笔记、校验失败不删、已删/空路径跳过、设置读取失败按关闭、删除失败不影响完成、无效 `paths.video` 拒绝且不改任务；`result-validation-flow.test.ts` 覆盖开启/关闭/异常设置下校验历史用例不回归、返回 task 的删除字段、回滚用例保持（自动删除位于提交后不影响回滚）。`nextAttemptNumber` 继续递增断言。
- **渲染层设置菜单**：新增 `tests/unit/renderer-settings-menu.test.ts`（jsdom）覆盖默认关闭初始状态、打开/关闭与 `aria-expanded`、Escape 关闭并还焦点、切换保存中禁用与状态文案、成功更新并持久值传给 API、失败恢复原状态并显示错误、抛错恢复、窄容器/长文本不抛错、纯文本渲染；既有 `renderer-task-panel.test.ts`/`renderer-browser-panel.test.ts` 中 `renderApplication` 正常设置渲染不回归、恢复面板 `choose-root`/损坏/未来版本仍正常且不误渲染设置菜单；所有设置 mock 同步。
- **渲染层结果区**：`tests/unit/renderer-task-panel.test.ts` 覆盖未校验/失败/已校验按钮均显示「任务完成」、失败时 `result-feedback-error` 靠近结果操作区且 `result-error-code`/`message`/`retry-action` 仍可见、IPC 失败（如 `PACKAGE_VERIFY_FAILED`）显示按钮旁错误且保留 `task-error`/草稿、成功显示 `result-complete-status` + `result-final-note` + `result-validation`、重新校验仍可用、轮询保留草稿与同任务反馈、切换任务清空反馈、根目录不可用恢复不回归。
- **构建与文档**：阶段 5 运行 `npm run lint`、`npm run typecheck`、全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 与 `npm run make` 并记录结果（如环境锁定产物需说明）；`git diff --check`；阶段 6 检查四份规格及架构/规则/PRD/领域模型/README 与新行为一致，提交信息用 `sh tools/check-commit-msg.sh --range <起点>..HEAD` 校验。

## Rollback

- 按阶段 4 检查点提交分段回退（`git revert` 对应提交或整体撤销本变更提交）并重新构建；无数据库、外部服务或生产数据迁移。
- 存储兼容：旧版本应用读取新 `settings.json` 时按未知字段透传 `autoDeleteVideo`，关闭开关的任务行为不变；回退版本不会自动删视频，无法读取的旧设置仍走原保护。旧版本读取已自动删除视频的任务时沿用 `paths.video=null`/`deleted` 记录语义，不当作失败素材。
- 不可逆影响与验证：已被清理的旧 attempt 目录及被自动删除的视频文件无法恢复（这是用户确认的删除功能本身）；回退后不再执行后续清理/自动删除。兼容由用例验证：旧设置缺字段/未知字段读写、旧任务未迁移读取、手动删除/已删视频恢复、校验回滚、结果面板与设置面板既有用例全部回归；回退后手动「删除视频」仍可删除剩余视频。

## Checkpoints

- L3 阶段 4 按以下检查点分段实施，每个检查点结束跑所列定向验证并留下独立提交作为恢复点，然后停下请用户确认；若用户在阶段 2/3 门禁当次明确授权连续推进，则记录验证证据后继续下一段。每个任务仍先写会失败的测试再实现。
  1. **检查点 1（设置 schema/存储与 IPC/preload）**：完成 `AppSettings.autoDeleteVideo`、`normalizeSettings`/`saveTaskRoot`/`setAutoDeleteVideo`、`settings:setAutoDeleteVideo` 通道与 preload 方法、`SettingsApi` 类型与 settings-store/ipc-security 测试及夹具。验证：`tests/integration/settings-store.test.ts`、`tests/integration/ipc-security.test.ts`、相关设置/脚手架流程用例通过，`npm run typecheck` 通过。
  2. **检查点 2（任务编排清理与自动删除）**：完成旧 attempt 清理辅助与成功分支接入、视频删除辅助提取、可选 `loadSettings` 依赖与主进程注入、`validateAndComplete` **同一 lane 内同一次 `updateTask` 前合入自动删除**及集成测试。验证：`tests/integration/task-orchestration.test.ts`、`tests/integration/task-recovery-flow.test.ts`、`tests/integration/result-validation-flow.test.ts` 定向通过，`npm run typecheck` 通过。
  3. **检查点 3（渲染层设置菜单与结果反馈）**：完成 `settings-menu.ts`/`app.ts` 顶栏设置入口与开关、任务面板「任务完成」按钮与按钮旁错误/成功反馈、样式、所有渲染层 mock 与测试；验证：`tests/unit/renderer-settings-menu.test.ts`、`tests/unit/renderer-task-panel.test.ts`、`tests/unit/renderer-browser-panel.test.ts` 通过，`npm run lint`、`npm run typecheck` 通过，随后进入阶段 5 全量回归、规格一致性检查与独立审查。

## Risks / Trade-offs

- **旧 attempt 清理的确定性删除不可恢复**：如果旧 attempt 中还有用户手工放入的 `.srt` 或诊断文件，成功重试后会随目录删除。已按用户确认范围只删旧 `source/attempt-*` 并保留当前 attempt；清理放在新 attempt 成功且现有产物已提升之后，失败/取消不会删除。测试覆盖目录/记录一致性，风险以明确验收与文档说明为代价。
- **清理失败/写盘失败的中间态**：删目录成功但后续 `updateTask` 失败时，`task.json` 可能仍留有指向已删除目录的旧记录；目录删除失败时保留目录与记录。两者都不使 `material` 失败，下次成功重试会再次尝试清理并收敛记录。测试覆盖删除失败保留与后续成功清理路径。
- **自动删除与完成态合并写盘的回滚不可逆**：`validateAndComplete` 在 `updateTask` 前删除视频文件、改内存 `task`，随后同一次 `updateTask` 写盘；若写盘失败回滚（`restoreFiles`）**不恢复已删除视频文件**（不可逆），但返回 `RESULT_WRITE_FAILED`，校验不判成功。此取舍保证「校验成功」与「任务持久化」原子一致，避免「校验成功但任务未落盘」的中间态；视频文件已删属用户确认的删除功能本身。
- **设置开关与恢复流程的边界**：设置文件损坏、未来版本或根目录不可用时无法进入正常顶栏设置菜单（原恢复面板接管），保存开关也返回设置错误；不会静默覆盖问题文件。测试覆盖这些保护。
- **按钮旁反馈可能重复全局错误**：IPC 失败时保留 `errorRegion` 的既有展示用于兼容与根目录恢复，同时新增按钮旁醒目反馈；对同一错误做去重以避免服务端错误节点与渲染层反馈重复。轮询/切换任务的状态归属由 `resultFeedback` Map 与 `activeTaskId` 控制，避免反馈串到其他任务。
- **结果面板文字/测试契约变化**：按钮文案由「校验并完成」/「重新校验」统一为「任务完成」，既有断言需同步更新；保留全部既有 testid（错误码/消息/重试动作/最终笔记/校验摘要）并新增反馈 testid，降低回归风险。

## Open Questions

- 无。D1–D6 已确定旧 attempt 清理时机与记录处理、视频删除复用与自动删除时机/失败语义、设置字段与固定 IPC、设置菜单与开关界面状态、结果按钮/反馈界面与兼容/回退/检查点；阶段 2 门禁由用户确认这些决定。
