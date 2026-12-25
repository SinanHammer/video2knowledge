# Design

## Context

现场证据（2026-12-25 14:30–14:42 +08:00）：任务 `20261225T053421-BV1pGCHzdErG-p1` 的 `environment` 阶段 `running`（attempt 2，startedAt `06:31:39.214Z`），`task.lock` 的 `ownerPid 20912` 存活，进程树中没有任何 `bili23.exe` 或 `video2knowledge-stage-worker` 子进程；`src/main/index.ts:86-155` 的 `runJob` 只监听 `message` 与 `exit`，没有超时和 `postMessage` 异常兜底，一旦 worker 挂起而不退出，返回的 Promise 永久 pending，`runChain` 永不再推进且 `task.lock` 不释放。（`utilityProcess.fork` 同步抛错会 reject 并由 `task-orchestration.ts:608,1661` 映射为 `WORKER_CRASHED`，但 `child.postMessage(request)` 抛错时已 fork 的子进程会残留；两者都在新运行器中处理。）

真机测量：`bili23 --version` 3.17s、`bili23 --no-color config path` 3.00s（每次启动都打印 orjson 回退警告并冷启动 Python），环境检查固定要两次调用，约 6s；本机 `C:\Users\ThinkPad\AppData\Local\Bili23-Downloader\Bili23-Downloader\` 只有 `logs/` 和 `task.db`，缺 `config.json` 与 `cookie.json`；`bili23 --no-color parse <canonicalUrl> --json` 因 WBI key 缺失以退出码 4 结束，stderr 末尾为 `TypeError: unsupported operand type(s) for +: 'NoneType' and 'NoneType'`。

任务命名现状：`TaskSummary` 已有 `title` 字段（`src/shared/task-schema.ts:99`），`task.source.title` 在 `link` 成功后由 `applyOutcomeSerial` 写入（`src/main/task-orchestration.ts:1772`），但 `src/renderer/task-panel.ts:800` 固定渲染 `${task.bvid}（${task.currentStage}）`，所以标题从未展示；创建时标题为空，必须先回退 BV 号，解析成功后自动刷新。

归档经验：`portable-package` 的 `knowledge.md` 提到 worker 以 `worker.cjs` 独立入口在 ASAR 内运行；`task-recovery` 的 `knowledge.md` 记录了 `running` 阶段与 `task.lock` 必须由 `runFrom` 的 `finally` 释放；本设计保留这些恢复路径，只补有界失败。

## Goals / Non-Goals

**Goals:**

- 任务列表以视频标题标识已解析任务，未解析时仍显示 BV 号与分 P，解析成功后无需重启即更新。
- 阶段作业在 worker 无响应（短阶段）或启动失败时有界失败，返回稳定错误码并释放编排通道与 `task.lock`；长耗时下载阶段不被超时误杀。
- 缺少 B 站登录或配置文件时，用户能在界面看到明确、可执行的登录指引。

**Non-Goals:**

- 不自动登录、不自动写入或读取 Cookie、不修改 `bili23` 本地配置。
- 不引入任务状态推送通道，继续沿用 `tasks:get` 轮询。
- 不改变 `task.json` 的 `schemaVersion` 与字段结构，不改变阶段状态机语义。

## Impact Analysis

- **Direct changes**: `src/renderer/task-panel.ts`、`src/renderer/styles.css`、`src/main/stage-job-runner.ts`（新增，从 `index.ts` 抽出可单测的 worker 作业运行器）、`src/main/index.ts`、`src/shared/download-contracts.ts`、`src/external/bili23-client.ts`、对应单元测试与集成测试。
- **Upstream / downstream and interfaces**: `registerLocalIpc` 的 `tasks:*` 通道不变；`TaskSummary` 结构不变；`runJob` 的内部签名不变，仅新增失败返回路径；`Bili23Client.probeEnvironment` 增加 `config.json` 缺失与 cookie 缺失的不同错误提示。
- **Existing data and state**: 存量 `task.json` 中 `source.title` 为空或非空均兼容；`task.lock` 仍由 `runFrom` 统一释放；用户本机 B 站配置未变更。

## Decisions

- **D1 任务标题来源与刷新**：沿用 `TaskStore.listTasks()` 返回的 `toTaskSummary(task)`（`src/shared/task-schema.ts:105`）中的 `title` 与 `episodeNumber`；给 `src/renderer/task-panel.ts:1` 的本地 `TaskSummary` 接口补齐 `title: string` 与 `episodeNumber: number`（IPC `tasks:list` 返回结构已经包含两者，无需改 preload 或 IPC）。创建时标题为空则返回 `BV号 · P<n>`（无分 P 时返回 `BV号`）；非空时按 Unicode 码点截断到 60 个字符并加省略号，`button.title` 保留完整标题，不再追加 `（阶段名）`。`renderTasks()` 在每次 `refreshList()` 时重绘；轮询定时器在阶段 `running` 时除 `loadDetail(activeTaskId)` 外同时调用 `refreshList()`（且 `loadDetail` 检测到标题变化时也刷新列表），使 `link` 成功后标题从空变非空时无论用户是否打开该任务都无需重启即回填。放弃「创建时联网抓标题」：违反「创建不做外部工作」规格，且会引入未经 `bili23` 校验的不可信标题。
- **D2 worker 超时与 fork 异常兜底**：把 `src/main/index.ts:86-155` 的 `runJob` 提取为 `src/main/stage-job-runner.ts` 的 `createStageJobRunner({ fork, workerPath, fallbackTimeoutMs })`（行为等价抽取，便于注入假 `utilityProcess` 单测），`index.ts` 只做调用。错误码映射唯一口径：`fork` 或 `postMessage` 抛错 → `WORKER_CRASHED`（同步返回，若已 fork 则 `child.kill()`）；超时 → `WORKER_TIMEOUT`（先 `child.kill()`，try/catch 包住）；`exit` 且未收到 `done` → `WORKER_CRASHED`。超时按请求区分：短作业（`kind:'probe-short-link'` 及 `stage` 为 `environment`/`link`/`subtitle`/`package`）默认 60s，`material` 下载阶段不设超时（由 `bili23` 自身重试与用户取消控制），避免误杀长视频下载。超时值可由 `VIDEO2KNOWLEDGE_STAGE_TIMEOUT_MS` 覆盖，仅接受 1000–600000 的整数，否则回退 60000。计时器在 `finish` 与 50ms 退出宽限计时器中清除，一旦观察到 `exit` 代码 0 即暂停超时判定，避免与 50ms 宽限期竞争造成成功作业被误报 `WORKER_TIMEOUT`；运行器保证 Promise 只 resolve 一次，`runFrom` 的 `finally` 必释放 `task.lock` 与 `activeRuns`，编排通道可继续接受重试。放弃「只靠 `exit` 事件」：worker 挂起或 `postMessage` 抛错时不会触发 `exit`。
- **D3 环境检查登录/配置指引**：`src/external/bili23-client.ts` 的 `probeEnvironment` 在两次命令成功后，增加一次 `fileExists(configPath)` 纯存在性检查（不读取内容，`configPath` 是 `bili23 --no-color config path` 返回的配置文件路径）：若 `config.json` 缺失，返回 `CONFIG_ERROR`（`needsUser:false`，与既有错误表一致，阶段状态 `failed`）并给出「运行 `bili23 --no-color login qr` 初始化配置并登录」的 `retryAction`；若 `config.json` 存在但 `cookie.json` 缺失，仍返回 `CREDENTIALS_MISSING` + `needs_user: true` 与 `bili23 --no-color login qr`。这样本机「连 config.json 都没有、WBI key 为 null 导致 parse 崩溃」的场景在 environment 阶段就能立刻给出可执行登录指引，而不是拖到 link 阶段才报 `LINK_PARSE_FAILED`。沿用现有信任边界：只检查文件存在性，不读取配置或 Cookie 内容。
- **D4 错误码与展示**：在 `src/shared/download-contracts.ts` 的错误表新增 `WORKER_TIMEOUT`（`needsUser:false`，message「阶段处理超时，已停止该次执行。」，retryAction「重试该阶段；若反复超时，请检查 bili23 与网络连接后重试。」），`applyOutcomeSerial` 与界面错误展示无需改动；同时更新 `CONFIG_ERROR` 的 `retryAction` 包含 `bili23 --no-color login qr`（不输出本机路径，避免与 `sanitizeDiagnostic` 脱敏规则冲突）。

## Compatibility

- 所有改动向后兼容：`task.json` 格式不变，旧任务标题为空继续回退 BV；`tasks:list`/`tasks:create` 响应形状不变；现有 `WORKER_CRASHED`、`CREDENTIALS_MISSING`、`CONFIG_ERROR` 码与状态语义不变，仅新增 `WORKER_TIMEOUT`。
- 超时默认值 60s 远大于正常环境检查（约 6s）与其他本地阶段；下载阶段的网络耗时可能超过 60s，因此超时按阶段区分：environment/link/probe-short-link/subtitle/package 60s，material 不设超时（由 bili23 自身重试与用户取消控制），但 fork 抛错仍立即失败。

## Regression Scope

- 任务列表渲染、任务创建、去重、阶段轮询与取消、重启恢复、工具调用与错误码映射、产物校验、提交信息检查与 manifest 哈希。

## Rollback

- 全部改动在本地 git 分支，回退只需 `git revert` 本变更提交；不涉及数据库、生产数据或外部系统写操作。

## Checkpoints

- 本变更按用户「一口气完成」授权连续执行；代码检查点：CP1 标题回填与样式、CP2 worker 超时与登录指引。

## Risks / Trade-offs

- 风险：60s 超时可能误杀极慢的 `bili23 parse` 或字幕处理 → 应对：仅对非下载阶段设限，且允许通过环境变量调整；超时后错误可重试，不产生半成品状态。
- 风险：任务列表标题变更影响既有界面断言 → 应对：同步更新测试，保留 BV 号在回退路径中可见；窄侧栏用 `white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0` 保证短标签不竖排。
- 风险：检查 `config.json` 存在性仍不涉及凭据内容 → 应对：只做 `fs.stat`，不读文件。

## Open Questions

None（用户已确认范围与「加登录指引」方案，推荐口径见 D1–D4）。
