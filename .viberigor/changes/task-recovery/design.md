# Design

## Context

- `architecture.md`「任务锁与中断恢复」「数据流：断点恢复/删除视频」「数据流：设置与档案」「IPC：本地界面到主进程」已固定：`task.lock` 形状 `{schemaVersion:1, taskId, ownerPid, stage, attemptId, startedAt}`；单实例由 `app.requestSingleInstanceLock()` 保证；获取锁原子创建并写当前进程 PID，仅在 `taskId` 不匹配、`ownerPid` 不存活或锁 JSON 损坏时视为无主，存活且匹配时不能因启动时间不同而删除；无主锁归一化先改 `running`→`failed`/`INTERRUPTED` 再删锁，锁存在但无同 ID `running` 阶段只删锁；取消/失败/超时阶段记 `failed`、当前 attempt 产物标 `partial`，不进入字幕和任务包，已有成功 attempt 仍有效；删除视频要求 `material=succeeded` 且无运行锁，删除当前 attempt 媒体文件并置 `paths.video=null`、保留 `material=succeeded` 与后续状态；断点恢复时已成功阶段只接受 `artifacts` 中路径存在且 SHA-256 相符的产物。
- 现有实现事实：`task-orchestration.ts` 只有进程内 `busy` lane 与启动时把 `running` 阶段改 `failed`/`INTERRUPTED`（未读锁、不校验产物、不删无主锁）；`markRunning` 在 `continueTask`/`retryStage` 与 chain 内均会把阶段写成 `running` 并自增 `attempt`；`task-store.ts` 的 `listTasks` 在根目录 `ENOENT` 时返回空列表、其他 IO 错误直接抛，`getTask` 吞掉全部异常返回 `undefined`；`ipc.ts` 注册了 `tasks:create/retry/list/get` 与 `results:*`，缺 `tasks:cancelStage`、`tasks:deleteVideo`，`tasks:list/get` 未映射 `ROOT_UNAVAILABLE`，`tasks:retry` 未先校验设置；`window.ts` 已有 `requestSingleInstanceLock`（失败 `app.exit(0)` 后 `return`，`onShellReady` 不被调用）与 `second-instance` 聚焦；`main/index.ts` 的 `runJob` 用闭包持有 `utilityProcess.fork` 子进程，无取消句柄；`stage-worker.ts` 的 `subtitle`/`package` 只读 `task.subtitle.path` 与该 attempt 目录内文件，**不读视频文件**，因此删除视频不影响 `package` 重新生成；`renderer-task-panel.test.ts:376` 现有测试以 `listTasks.mockRejectedValueOnce(new Error('任务根目录不可用'))` 断言提示文案，`renderer-browser-panel.test.ts:50` 的 `listTasks` 返回类型只写了 `{tasks:[], skipped:[]}`。
- 归档经验：`bili23-link-download` knowledge（`verifyArtifacts` 覆盖子目录、`attempt` 隔离、`runJob` 消息先于/晚于 exit 竞态）、`result-validation` knowledge（状态字段与磁盘事实分开、写失败回滚、1 MiB 读取上限）、`project-skeleton` knowledge（`TaskSummary` 形状、第二实例 `app.quit()` 在 ready 前无效、单实例锁已用 `app.exit(0)`）。
- 不变量：`task.json` schemaVersion 1 与未知字段透传；编排是 `task.json` 唯一写者；`running` 只表示外部下载器或 `utilityProcess` 正在执行，`result` 阶段从不设 `running`；`package` 唯一提交点与证据版本回退、`result` 校验/归档语义不变；不读取 Cookie，不自动续跑。

## Goals / Non-Goals

**Goals:**

- 交付 `task.lock` 单写者：原子获取/占用判定/释放，覆盖 chain 内所有阶段（`environment`→`package`，`manual`/`result` 无外部进程不建锁）。
- 启动与显式恢复时归一化无主锁与孤儿 `running` 阶段；不自动续跑。
- 运行中阶段可取消（`tasks:cancelStage`），删除当前 attempt 媒体（`tasks:deleteVideo`），复用成功产物前做 SHA-256 校验。
- 根目录失联时 `tasks:list`/`tasks:get`/写操作返回 `ROOT_UNAVAILABLE`，界面展示恢复态。
- 阶段时间线 UI 与操作入口（继续/重试、取消、删除视频）。

**Non-Goals:**

- 不做任务根目录迁移或修复；不改 `settings-store` 既有 `root-unavailable` 判定。
- 不重放/恢复被取消阶段的半截 attempt。
- 不新增 `task.json` 必填字段，不改变 IPC 既有通道签名与既有成功返回形状。
- 不做真实 `bili23` 人工验收替代；真机清单写入 `verification.md`。

## Architecture Decisions

### D1 锁模块与原子创建

- 新增 `src/main/task-lock.ts`（只被 `TaskOrchestration` 调用，不写 `task.json`）。导出 `ensureTaskLock(taskDir, taskId, entry)`、`inspectLock(taskDir, taskId)`、`releaseOwnedLock(taskDir, taskId, ownership)`、`isProcessAlive(pid)`；内部 `ownership` 为 `{ taskId, ownerPid, stage, attemptId, startedAt }` 的完整快照（见 D2）。
- 锁文件固定为 `<taskDir>/task.lock`，形状严格按 `architecture.md:68-78`：`schemaVersion:1`、`taskId`、`ownerPid:process.pid`、`stage`、`attemptId`（`attempt-NNN`，沿用阶段 `attempt` 编号；`environment`/`link` 也用 `attempt-NNN` 以保持形状一致）、`startedAt`（ISO-8601，当前时间）。不新增字段，因此**自持判定不依赖额外 token**（见 D2 的进程内持锁表）。
- 原子创建：**单步 `fs.writeFile(lockPath, JSON.stringify(entry) + '\n', { flag: 'wx' })`**，不写临时文件再 rename（rename 会覆盖已有锁，绕过占用判定）。`EEXIST` 时读现有锁判定占用/无主（D2）；无主时 `fs.rm(lockPath, { force: true })` 后以 `wx` 重试一次，仍 `EEXIST` 返回 `STAGE_BUSY`。写锁失败（非 `EEXIST`）返回 `LOCK_WRITE_FAILED`，不启动阶段、不写 `running`。
- 半写/损坏锁（进程在写入中途崩溃留下的截断 JSON）：按 `architecture.md:81` 属于“锁 JSON 损坏→无主”，由无主归一化处理；归一化只在 `initialize()` 与显式恢复入口执行（D3），不与运行中取锁并发，因此不会删除存活进程刚创建的完整锁（创建方在 `writeFile` 返回后锁即完整）。D2 的“占用”判定中，完整且 `taskId` 匹配且 `ownerPid` 存活的锁永不删除。
- 进程存活：`process.kill(pid, 0)`；`EPERM` 视为存活；`ESRCH` 不存活；`pid` 非正整数视为无主。

### D2 占用、无主与自持判定

- 读取锁结果分四类：`missing`；`corrupt`（解析失败/形状非法/`schemaVersion !== 1`）；`occupied`（`schemaVersion===1`、形状合法、`taskId` 匹配、`ownerPid` 存活）；`orphan`（形状合法但 `taskId` 不匹配或 `ownerPid` 不存活，或该锁被本进程自身 `activeLocks` 表识别为“非本进程当前持有”的同 PID 残留——Windows 上 `ownerPid === process.pid` 但 `activeLocks` 无对应 `startedAt`/`attemptId` 时视为孤儿，防止旧实例 PID 复用或上次崩溃残留的同 PID 锁阻塞自己）。
- 占用时返回 `STAGE_BUSY` 且**不删除**；不比较 `startedAt`。
- `TaskOrchestration` 内存持 `activeLocks: Map<taskId, { stage, attemptId, startedAt }>`。取锁成功后记录快照；释放时仅当磁盘锁仍为 `occupied` 且其 `startedAt`、`attemptId`、`stage`、`ownerPid` 与快照完全一致（即本次写入，未被他人替换/清理）才 `fs.rm`（忽略 `ENOENT`）；不匹配则不删并清除内存条目。该完整快照比对解决“仅凭 `taskId`+`ownerPid` 在 Windows PID 复用或同 PID 残留时会误删他人锁”的问题。释放顺序：先 `updateTask` 写终态，再删锁；写 `task.json` 抛错时仍尝试删锁并进入现有失败路径。
- 同一 task 在本进程内 `activeLocks` 已存在时再次取锁直接 `STAGE_BUSY`（在 `acquireLane` 之后即可命中进程内 lane 单飞，持锁表作为防御）。

### D3 无主锁归一化与中断（只在这里改 `running`）

- 统一私有函数 `normalizeOrphanLock(task, taskDir): Promise<{ normalized: boolean; occupied: boolean }>`：
  1. `inspectLock` → `missing`：若存在 `running` 阶段（旧数据无锁），保持既有行为改 `failed`/`INTERRUPTED` 并写盘，`normalized=true`；无 `running` 返回 `{normalized:false, occupied:false}`。
  2. `occupied`：**跳过不改**（存活进程持有）返回 `{normalized:false, occupied:true}`；不碰 `task.json`。
  3. `orphan`/`corrupt`：若 `task.json` 有 `running` 阶段，先写盘改该阶段 `failed`、`INTERRUPTED`、`finishedAt=now`，再删锁；若锁存在但 `task.json` 无 `running` 阶段，**只删锁**不改状态；`needs_user`/已保存结果不动。`normalized=true`。（`corrupt` 锁无 `ownerPid` 可信，按架构视为无主；执行顺序先改状态后删锁。）
- `initialize()`：遍历 `taskStore.listTasks()`（捕获 `RootUnavailableError` 时直接返回，不崩溃启动）；每条任务 `getTask` 后调用 `normalizeOrphanLock`。**先 `inspectLock` 再决定是否改 `running`**，因此 `occupied` 任务不会被改成 `INTERRUPTED`。不调用任何 `runJob`、不自动续跑。
- 显式恢复入口 `continueTask`/`retryStage`/`cancelStage`/`deleteVideo`：在 `acquireLane` 之后、任何其他判断之前先 `normalizeOrphanLock`；`occupied` 时返回 `STAGE_BUSY`；`normalized` 后按正常流程（此时 `running` 已变 `failed`）。`deleteVideo` 若归一化后有 `running`（不可能，归一化后无 `running`）按 D5。
- 取消后的孤儿 `running` 阶段（进程被杀）同样由上述路径恢复；启动后不自动续跑。

### D4 取锁时机、校验顺序与取消

- **取锁与校验严格分离**：`retryStage`、`continueTask` 在 `acquireLane` 后依次：① `normalizeOrphanLock`；② 读任务与 `stageName` 校验（存在、可重试、前驱 `succeeded`——注意前驱 `succeeded` 仅看状态，校验见 D6）；③ **D6 前驱产物哈希校验**（此时**尚未取锁、尚未写 `running`**）；校验失败则写重置后的 `task.json`、返回 `ARTIFACTS_INVALID`、`releaseLane`，无锁可释放；④ `markRunning`：在**写 `task.json` 为 `running` 之前**先 `ensureTaskLock`（`EEXIST/占用 → STAGE_BUSY`，`LOCK_WRITE_FAILED → LOCK_WRITE_FAILED`），成功后写 `running` + 新 `attempt` + `startedAt`，记录 `activeLocks`；若写 `task.json` 失败则删锁并返回既有错误。⑤ 调度 chain；chain 的各阶段结束时按 D2 释放锁（`runChain` 每个阶段串行持有；阶段成功进入下一个前一个阶段的锁已释放，下一阶段 `markRunning` 重新取锁）。
- chain 内部：`runChain` 对每个非 `succeeded` 阶段调用 `markRunning`（同 ④，先取锁再写 `running`）；若当前 stage 的 `markRunning` 取锁失败（理论上不与用户入口并发因 lane 单飞，防御返回停止 chain）。
- `activeJob` 表：`Map<jobId, { taskId, stage, attemptId, jobId, cancel: () => void }>`。`runStageJob` 在调用 `deps.runJob(job, { onCancelReady })` 时，`runJob` 实现内**同步**调用 `onCancelReady(cancelFn)` 登记到 `activeJob`；此外 `markRunning` 成功即把 `{taskId, stage, attemptId, jobId}` 预登记到 `activeRuns: Map<taskId, { stage, attemptId, jobId, cancel: null | (() => void), cancelled: boolean }>`，覆盖 `runChain` 在 `markRunning` 后、`runJob` 前的窗口期（`getTask`/`nextAttemptNumber`/`getTaskRootPath` 异步读盘）。取消在这些窗口期到达时置 `cancelled = true`，`runJob` 一旦 `onCancelReady` 被调用立即 `cancel()` 并置已取消。
- **锁释放统一出口**：`runStageJob` 用 `try { ... } finally { await this.releaseStageLock(taskId); }`，覆盖 `applyOutcome` 全部出口（成功进入下一阶段前释放、失败、取消、`WORKER_CRASHED`、`failEvidence`/`commitPackage` 失败、`applyOutcome` 抛错）；`releaseStageLock` 按 D2 完整快照比对删除 `task.lock` 并删除 `activeLocks`/`activeRuns` 条目；`runChain` 在 `stop=true` 或进入下一阶段前前一把锁已由 `finally` 释放。若 `markRunning` 成功但 `runStageJob` 尚未进入（如调度异常），`runFrom` 的 `finally` 也调用 `releaseStageLock` 兜底。任何失败后锁不残留，后续 `retryStage` 不会因本进程残留锁得到 `STAGE_BUSY`。
- `cancelStage(taskId)`: `acquireLane` 后 `normalizeOrphanLock`（`occupied → STAGE_BUSY`）；查 `activeRuns.get(taskId)`，无则返回 `STAGE_NOT_RUNNING`；有则置 `cancelled=true`、若 `cancel` 已就绪调用之；**不等待** job 结算即返回 `{ ok: true, task }`（当前 `task.json`，阶段仍 `running`——取消是异步收尾；渲染端靠轮询看到 `failed`/`DOWNLOAD_CANCELLED`）。取消结果映射：`applyOutcome` 开始时先查 `activeRuns`/取消标记，若已取消则**无论 event 内容**强制按 `getDownloadError('DOWNLOAD_CANCELLED')` 处理（`needsUser:false` 保证写 `failed` 而非 `needs_user`），阶段 `failed`、`code`/`message`/`retryAction` 取该表，`finishedAt=now`；`material` 阶段把当前 attempt 目录下**磁盘实际存在**但尚未登记的产物（遍历 `source/<attempt-NNN>/` 文件，计算 sha256/sizeBytes）登记为 `partial`（`event.artifacts` 若非空也一并 `partial`）；`subtitle`/`package` 不产物、不进入后续；`runChain` 见到返回 `stop=true` 即结束；释放锁与 lane（`finally`）；后续 pending chain 照常调度。
- 取消与完成竞态：若阶段成功已写盘（`succeeded`）且 `applyOutcome` 已结束、`activeRuns` 已删除，随后到达的 `cancelStage` 返回 `STAGE_NOT_RUNNING`；若取消到达时 `applyOutcome` 正在写盘（`cancelled` 已在 `applyOutcome` 入口检查之后置位）则该 job 已按成功路径结算，`cancelStage` 看到 `activeRuns` 仍在但 job 已结算——在 `applyOutcome` 成功写盘后删除 `activeRuns`，`cancelStage` 在 `applyOutcome` 写盘前调用 `cancel()` 会令 `applyOutcome` 入口检查命中（`cancelled`）并按取消结算。测试用可控 deferred `runJob` 覆盖。
- `package` 阶段取消：`runJob` 取消后，编排在 `applyOutcome` 的取消分支 `fs.rm(path.join(taskDir, 'package-next-*'), { recursive: true, force: true })` 清理 staging（按 `package-next-` 前缀，仅 taskDir 直接子目录；失败忽略），不触碰既有 `package/`。
- 取消后到真实进程退出之间的残留占用：`utilityProcess.kill()` 触发 worker `close` 后 worker 调 `bili23-client.killChild()`（`stage-worker.ts` 已在 close 时处理，核对后保留）；`runJob` 的 `cancel` 注册为 `child.kill()`，且 `Promise.race` 以 3 秒超时按取消结算，共享 `settled` 标志（`exit` 后到的 `crashEvent` 被忽略）。`verification.md` 真机清单核对下载取消后无残留 `bili23.exe`；若实测发现残留，补 `bili23-client` 信号处理并在 `verification.md` 记录。删除视频（D5）要求无运行阶段且无锁；取消结算即释放锁，残留进程若异常写文件发生在旧 attempt 目录（下一次 `material` 重试新建 attempt），且取消已清理 staging，不加额外冷却期。

### D5 删除视频

- `deleteVideo(taskId)`: `acquireLane` 后 `normalizeOrphanLock`（`occupied → STAGE_BUSY`；归一化后有 `running` 阶段 → `STAGE_BUSY`）；`material.status !== 'succeeded'` → `MATERIAL_NOT_READY`。
- 路径安全：只处理 `task.paths.video`（相对路径，形如 `source/attempt-NNN/<file>`）。`resolve(taskDir, rel)` 后要求 `path.dirname(resolved)` 等于 `resolve(taskDir, 'source', attemptDirName(currentAttempt))` 且不是绝对路径/含 `..` 越出 `taskDir`；否则返回 `DELETE_FAILED` 不删。删除 `fs.rm(resolved, { force: false })`，`ENOENT` 视为已删；其他错误返回 `DELETE_FAILED` 且不改 `task.json`。
- 更新：`paths.video = null`；`artifacts` 中 `kind==='video'` 且路径等于该视频路径且 `lifecycle==='current'` 的条目 `lifecycle = 'deleted'`（`TaskArtifact.lifecycle` 联合扩展 `'deleted'`，旧记录无需迁移；保留历史记录而非删除条目）；`material` 保持 `succeeded`、`paths.source` 保持当前 attempt、字幕与元数据 artifact 保留、`subtitle`/`package`/`manual`/`result`/`paths.finalNote` 不变；`updatedAt=now` 写盘，返回 `{ok:true, task}`。不删字幕、元数据、任务包、用户结果、笔记。
- 交互：`package` worker 只读 `task.subtitle.path` 与 attempt 目录内字幕（`stage-worker.ts:263-291`），不读视频，因此删除视频后重新生成任务包仍可成功；`material` 重试新建 attempt 并 `promoteArtifacts` 将旧 `current` 条目（含 `deleted` 的 video 条目）标 `superseded`（`promoteArtifacts` 现有循环覆盖 `current`，`deleted` 条目保持 `deleted` 作为历史，不被 reactivate）；`resetDownstreamStages` 不涉及 `deleted`。`verifyArtifactsForStage` 的 `material` 检查只遍 `lifecycle==='current'` 条目，天然跳过 `deleted`；且 `paths.video === null` 时不额外要求视频存在。

### D6 产物哈希校验复用

- 新增 `verifyArtifactsForStage(task, taskDir, stageName)`（`material`：`lifecycle==='current'` 且 `kind in video|subtitle|metadata` 且路径位于 `source/<当前 attempt>`——**注意 `subtitle` 阶段也会登记一个 `kind==='subtitle'` 的 `current` 产物（`task-orchestration.ts:1236-1254`），`material` 检查需排除该条**：判定为 `artifact.path` 等于 `paths.subtitle` 且 `kind==='subtitle'` 时仅当 `subtitle` 阶段尚未成功；更简单可靠的规则：`material` 检查只覆盖 `material` 阶段登记的视频与元数据（`kind === 'video'` 或 `kind === 'metadata'`）及 `paths.video===null`（已删除）时不查视频；字幕归属 `subtitle` 阶段检查。**裁定：`material` 检查 `kind==='video' || kind==='metadata'` 的 `current` 条目**；`subtitle` 检查 `kind==='subtitle'` 的 `current` 条目（路径存在、大小、sha256）；`package` 沿用 `verifyPackage`）。逐文件流式 `createHash('sha256')`，不整读入内存。
- 校验点：只在恢复入口（`continueTask`/`retryStage`，见 D4 ③）对**所有前驱 `succeeded` 阶段**执行；链路内部推进不重复（`runChain` 直接复用已校验产物）。
- 失效处理：`material` 任一检查条目缺失/大小不符/哈希不符 → 重置 `material`（`status=pending`、清错误与时间、`attempt` 保持已用编号由 `nextAttemptNumber` 再增）、`paths.video=null`、`paths.source=null`、相关 `current` 条目标 `superseded`，并同步重置下游 `subtitle`/`package`（含清 `subtitle`/`paths.subtitle`、`package` 产物标 `superseded` 的既有 `resetDownstreamStages` 逻辑；`package` 版本语义走既有 `commitPackage` 下一轮版本变化归档旧笔记）；`subtitle` 任一检查条目失效 → 重置 `subtitle`+`package`；`package` 建议：若 `package` 已 `succeeded` 但磁盘 `package/` 缺失/`verifyPackage` 失败，重置 `package` 待重试。返回最早失效阶段名与路径列表；`continueTask` 据此返回 `{ok:false, code:'ARTIFACTS_INVALID', message: 列出失效路径的稳定文案}` 并先把重置后的 `task.json` 写盘；界面显示失效路径并提示重试该失效阶段（`retryStage` 对该 `pending` 阶段可再次调用）。`retryStage(stageName)` 本身若 `stageName` 正在重试后段而前驱失效，同样先重置并返回 `ARTIFACTS_INVALID`。
- `paths.video === null`（已删除视频）不算 `material` 失效。

### D7 根目录失联

- `TaskStore.listTasks`：根目录 `ENOENT`、`EACCES`、`EPERM` 或其他 `readdir` 失败统一抛出 `RootUnavailableError`（继承 `Error`，`code='ROOT_UNAVAILABLE'`）；**这改变现有 `ENOENT → 空列表` 行为**：受影响调用点核对如下——`createTask` 已有 `catch → ROOT_UNAVAILABLE` 不变；`initialize()` 捕获并返回；`ipc.ts` 的 `tasks:list`/`tasks:get`/`tasks:create`/`tasks:retry`/`tasks:cancelStage`/`tasks:deleteVideo`/`results:*` 统一包一层 `withRootGuard(handler)` 捕获 `RootUnavailableError` 返回 `{ ok:false, code:'ROOT_UNAVAILABLE', message }`；`TaskStore.getTask` 仍吞错（根目录失联时返回 `undefined`），但 IPC 入口先 `listTasks()`（`tasks:get` 已调用；新 handler 在操作前先调用 `getTaskRootPath` 的磁盘可读性检查 `listTasks` 或 `fs.access` 根目录——统一改为 `assertRootReadable()` 内部 `listTasks` 轻量 `fs.access(root, constants.R_OK)`，或直接捕获 `RootUnavailableError`）。既有测试确认：`task-store.test.ts:89-139` 在根目录存在时调用 `listTasks` 不受影响；`external-boundary.test.ts:31`、`ipc-security.test.ts:405,485` 根目录存在；**`task-store.test.ts` 需新增根目录不存在/删除后 `listTasks` 抛 `RootUnavailableError` 的测试**；`ipc-security.test.ts` 需新增 `tasks:list`/`tasks:get` 在根目录失联时返回 `{ok:false, code:'ROOT_UNAVAILABLE'}` 的测试。`settings-store` 的 `root-unavailable` 映射不变，`settings:get` 失联时 `tasks:*` 通过 `assertRootReadable` 返回 `ROOT_UNAVAILABLE`，与 `settings:get` 的 `ROOT_UNAVAILABLE` 一致（在 `verification.md` 覆盖）。`tasks:create` 在 `createTask` 返回 `{ok:false, code:'ROOT_UNAVAILABLE'}` 时 IPC 统一用 D10 的 `getDownloadError('ROOT_UNAVAILABLE')` 文案覆盖 `message`（与 `tasks:list`/`get` 的错误文案一致）；`createTask` 自身仍返回 `{ ok:false, code:'ROOT_UNAVAILABLE', message: 原异常文案 }`，既有 `task-store.test.ts:149-153` 不变。
- **renderer 形状**：`TaskApi.listTasks` 返回类型扩展为 **宽松联合** `Promise<{ tasks; skipped } | { ok: false; code: 'ROOT_UNAVAILABLE'; message?: string } | { tasks?: undefined }>`，`renderer-browser-panel.test.ts:50` 的 `listTasks: () => Promise<{tasks:[], skipped:[]}>` 仍可赋给该联合类型（函数返回值是联合的成员），既有 mock 全部通过 typecheck；不破坏 mock 形状。IPC `tasks:list` 在根目录失联时返回 `{ ok:false, code:'ROOT_UNAVAILABLE', message }`；renderer 端 `TaskPanel.refresh` 对 `listTasks` 结果做宽松读取：`Array.isArray(result?.tasks)` 为真才更新列表，为假（含 `{ok:false}` 与被 `invoke` reject 的旧路径 try/catch）时沿用现有“任务根目录不可用”错误提示与恢复态，不把错误当空列表、不清空当前任务列表；现有 `renderer-task-panel.test.ts:376` 的 `mockRejectedValueOnce(new Error('任务根目录不可用'))` 继续通过，并新增返回 `{ok:false, code:'ROOT_UNAVAILABLE'}` 形态的测试。`getTask` 返回 `{ok:false, code:'ROOT_UNAVAILABLE'}` 时界面显示同一恢复态；`retryTask`/`cancelStage`/`deleteVideo` 返回 `ROOT_UNAVAILABLE` 时界面显示恢复态并提示重新选择任务根目录。

### D8 阶段时间线与界面

- `TaskDetail`/`TaskStageView` 增加可选字段：`attempt?: number`、`finishedAt?: string | null`、`paths.video?: string | null`。`artifacts.lifecycle` 可含 `'deleted'`。每阶段显示：中文状态标签、`#attempt` 尝试编号、开始/结束时间（格式化，空值 `—`）、错误码、消息、`retryAction`；`failed`/`pending`（非 `succeeded`）阶段显示“继续/重试”，`running` 阶段显示“取消阶段”，`material=succeeded` 且无 `running` 阶段显示“删除视频”；删除视频后 `paths.video === null` 显示“视频已删除”；`ARTIFACTS_INVALID` 时在面板显示失效提示（code+message）。新增 `cancelStage(taskId)`、`deleteVideo(taskId)` 到 `TaskApi`、`preload/index.ts` 白名单（`tasks:cancelStage`、`tasks:deleteVideo`）。`tests/unit/renderer-task-panel.test.ts` 的 `panelApi` 及 `withBrowserApi` 自动补齐这两个 mock（默认 `{ok:false, code:'STAGE_NOT_RUNNING'}`）；`renderer-browser-panel.test.ts` 的 `listTasks` 类型不变无需改。保持现有轮询、草稿保活与结果面板逻辑不变。

### D9 单实例

- `window.ts` 已有 `requestSingleInstanceLock`（失败 `app.exit(0)` 后 `return`，`onShellReady` 不会被调用，因此不建窗、不注册 IPC、不 `initialize`）与 `second-instance`（`activeWindow?.isMinimized()` 则 `restore()`，随后 `focus()`）。本变更只补测试（`tests/unit/window-security.test.ts`）：锁失败不建窗/不执行 `onShellReady`；第二实例触发 `second-instance` 时已有窗口恢复并聚焦；`activeWindow` 为 `undefined` 时 `second-instance` 不抛错（不额外重建窗口，macOS `activate` 路径保持现有重建行为）。不改 `main/index.ts` 启动顺序（`configureRendererScheme` 在 `startApplicationShell` 之前是协议注册，不涉及任务写）。

### D10 契约与错误码

- `download-contracts.ts` 增补错误项（含 `code`/`message`/`retryAction`/`needsUser:false`，不含绝对路径）：`STAGE_NOT_RUNNING`（取消时无运行阶段）、`LOCK_WRITE_FAILED`、`MATERIAL_NOT_READY`、`DELETE_FAILED`、`ARTIFACTS_INVALID`、`ROOT_UNAVAILABLE`（`errorResult` 先查 `getDownloadError` 再查 `getEvidenceError`，均可命中）。`ROOT_UNAVAILABLE` 的 `message` 与既有设置错误语义一致（“任务根目录不可用，请重新选择任务根目录。”）。`task-schema.ts` 的 `TaskArtifact.lifecycle` 联合扩展 `'deleted'`（可选取值，旧记录无需迁移）。
- `TaskOrchestrationDeps.runJob` 类型为 `(request: Bili23JobRequest, controls?: { onCancelReady?: (cancel: () => void) => void }) => Promise<Bili23WorkerEvent>`；第二参数可选，既有 `tests/integration/task-orchestration.test.ts` 的 `runJob: async (req) => event` 全部兼容不需改。`main/index.ts` 的 `runJob` 在 `utilityProcess.fork` 后同步调 `controls?.onCancelReady?.(() => child.kill())`；`Promise` 内 `settled` 共享：`finish` 置 `settled=true` 后 `race` 超时结算与 `exit` 的 `crashEvent` 都只在 `!settled` 时 resolve。
- 新增 `TaskOrchestrationDeps.onCancelTimeoutMs?`（测试用，默认 3000）可选。

## Impact Analysis

- 直接改：新增 `src/main/task-lock.ts`；`src/main/task-orchestration.ts`（`initialize`、`retryStage`、`continueTask`、`markRunning`、`runStageJob`、`runChain`、`applyOutcome` 的锁/取消/释放/哈希校验）、新增 `cancelStage`/`deleteVideo`；`src/main/ipc.ts`（新增 `tasks:cancelStage`/`tasks:deleteVideo`、`withRootGuard`、`ROOT_UNAVAILABLE` 文案统一）；`src/preload/index.ts`（两个白名单方法）；`src/main/index.ts`（`runJob` 的 `onCancelReady` 句柄）；`src/pipeline/task-store.ts`（`RootUnavailableError`）；`src/shared/download-contracts.ts`（新错误码）；`src/shared/task-schema.ts`（`lifecycle` 增 `'deleted'`）；`src/renderer/task-panel.ts`（时间线、按钮、根目录恢复态、宽松读取 `listTasks`）。
- 受影响调用方：`renderer/app.ts` 的 `ApplicationApi` 与 `task-panel` 测试 mock 需补 `cancelStage`/`deleteVideo`；`tests/integration/task-store.test.ts`、`tests/integration/ipc-security.test.ts` 的通道清单、`tests/unit/window-security.test.ts`。
- 存量数据：已有 `task.json` 无需迁移（`deleted` 为可选取值；无锁任务按旧行为归一化）；已有 `task.lock` 仅在启动/恢复时处理。

## Compatibility

- `task.json` schemaVersion 1 不变；未知字段透传；新增 `'deleted'` 为可选枚举扩展，旧读取方兼容。IPC 既有通道签名不变；`tasks:list` 成功返回仍为 `{tasks, skipped}`，仅在根目录失联时返回 `{ok:false, code:'ROOT_UNAVAILABLE', message}`。`TaskStore.listTasks` 对根目录不存在从返回空列表改为抛 `RootUnavailableError`，所有内部调用方已捕获或有测试覆盖（D7）。无版本迁移窗口。

## Regression Scope

- `subtitle`/`package` 五阶段自动链、单飞 lane、`package` 唯一提交点与证据版本回退、`result` 保存/校验/归档、attempt 隔离与产物差集、`settings-store` 的 `root-unavailable`/损坏/未来版本处理、单实例、浏览器工作区，以及全量 278 项测试基线。

## Rollback

- 本地提交按任务组切分，可 `git revert` 单个任务提交；无数据库/外部系统迁移。回退后可能残留 `task.lock`，由回退版本的“无锁也归一化 running”旧逻辑或人工删除 `task.lock` 处理，不影响 `task.json` 合法性。

## Checkpoints

- L3 检查点：CP1 = 任务组 1 结束（锁模块、错误码、编排：归一化/取锁/取消/删除视频/哈希校验/根目录失联），任务组 2 结束（IPC、preload、renderer 时间线与端到端、全量回归）。到达时记录代码恢复点；按用户已授权“完成全部、推荐优先”自动推进，记录后继续，不阻塞。

## Risks / Trade-offs

- **锁获取与 lane 并发**：`retryStage` 在 lane 忙时已返回 `STAGE_BUSY`，锁在 lane 内、校验之后、写 `running` 之前取得；若写 `running` 失败立即删锁防泄漏。
- **`listTasks` 抛错**：根目录 `ENOENT` 从空列表改为 `RootUnavailableError`，需同步 `task-store.test.ts` 新增断言并确认 `createTask`、`ipc.ts`、`initialize` 捕获；`getTask` 仍吞错。
- **SHA-256 校验成本**：仅恢复入口对前驱流式计算，大文件用流式哈希；测试用小文件。
- **取消残留**：3 秒超时结算不等待真实进程退出；真机验证取消后无残留 `bili23.exe`，异常时补 `bili23-client` 信号处理并记录。
- **`deleted` 语义**：`material` 检查只覆盖 `video`/`metadata` 的 `current` 条目；`deleted` 不参与校验、不被 `promoteArtifacts` 复活；`package` 不读视频不受影响。
- **`cancelStage` 立即返回 `running` 状态**：异步收尾导致调用后短暂 `running`，渲染端轮询在 1 秒内看到 `failed`/`DOWNLOAD_CANCELLED`；不新增 `cancelling` 阶段状态（状态枚举不变）。

## Open Questions

无阻塞项；以下为阶段 4 实现时确认的细节：`artifact` 校验是否用 `sizeBytes` 先筛再算哈希（建议是）；`package` 缺失时重置文案。

## Verification

- 单元：`task-lock.test.ts`（`wx` 原子创建、`EEXIST` 占用、无主三类条件、同 PID 非自持视为孤儿、完整快照释放不误删、损坏锁）；错误码表新码与 `TaskArtifact.lifecycle` 类型。
- 集成：`task-recovery-flow.test.ts`（启动归一化无主/占用/旧 running、取消含窗口期与完成竞态、删除视频含路径安全与已删后再校验、前驱哈希失效与 `ARTIFACTS_INVALID`、根目录 `ENOENT`/失联、`package` staging 清理）；`task-orchestration.test.ts` 补锁与取消；`task-store.test.ts` 补 `listTasks` 根目录不存在抛错；`ipc-security.test.ts` 补 `tasks:cancelStage`/`tasks:deleteVideo` 白名单、origin 与根目录失联返回；`renderer-task-panel.test.ts` 补时间线、attempt/时间、取消/删除按钮、`ROOT_UNAVAILABLE` 恢复态与旧 reject 路径；`window-security.test.ts` 补单实例。
- 全量 `npm test -- --maxWorkers=4`（278 基线不回归）、`npm run lint`、`npm run typecheck`、`npm run make`；真机人工验收清单写入 `verification.md`（含取消后无残留 `bili23.exe`、根目录失联界面恢复态）。
