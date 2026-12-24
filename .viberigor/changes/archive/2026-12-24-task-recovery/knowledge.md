---
modules: [task-recovery, task-orchestration, task-lock, ipc, renderer-task-panel, task-store]
tags: [task-recovery, task-lock, orphan-lock, cancel-stage, delete-video, sha256, root-unavailable, single-instance]
problem_type: 架构
---

# 经验记录：task-recovery

## 现象

阶段 5 规格一致性与代码审查在任务恢复链路暴露一组结构性问题：

- `cancelStage` 在检查本进程 `activeRuns` 之前先读 `task.json`/根目录，且 IPC 侧先 `listTasks` 预检；任务根目录暂时失联时，本进程正在运行的任务无法取消，job 会继续跑到成功并提交（审查 R1）。
- 无活动运行时 `cancelStage` 先 `inspectTaskLock` 再 `normalizeOrphanLock`（内部再检查一次），两次之间有竞态窗口；锁文件写到一半被读到 `corrupt` 时会被当作无主锁删除，违背“完整且 `ownerPid` 存活的锁永不删除”（R2）；且 `cancelStage` 不取 lane，与 `deleteVideo`/`retryStage` 并发可能丢更新（R3）。
- `deleteVideo` 在归一化后只在 `normalized === true` 时重读任务记录，旧对象可能覆盖并发写（R5）；他进程活锁与孤儿锁混在同一 `running` 阶段判定里导致 `STAGE_BUSY`/归一化顺序不符 D1/D5（规格 C1/C2/C4）。
- `settings:get` 的 `root-unavailable` 文案与 `tasks:*` 的 `ROOT_UNAVAILABLE` 文案不同源（W1）；SHA-256 比较未大小写归一化（W5）；`tasks:get` 缺记录时未复查根目录可读性，目录不可读分支返回 `TASK_NOT_FOUND`（C5）。

## 根因

- 取消的语义对象是“本进程持有的活动运行”，但实现先经过磁盘/根目录查询这一前置闸门，把“任务根目录可读”错误地耦合成了“能否取消”。
- 锁检查被拆成两次调用，中间存在异步间隙；`corrupt` 判定只读一次，没有考虑单步 `wx` 写入尚未完成时的瞬时半写。
- 同一任务状态有多个写者（取消归一化、删除、重试、chain）共用一个不取 lane 的路径，缺少单飞保护。
- 错误文案分散在 `download-contracts` 与 `settings-store` 两处手工维护；哈希比较按记录原样字符串比对，未定义比较口径。
- 根目录失联是全局状态，但 `TaskStore.getTask` 按设计吞错返回 `undefined`，调用方只在部分分支复查根目录。

## 失败的尝试

- 直接在 `cancelStage` 里保留 `taskOrRootUnavailable` 前置、仅把活动运行判断挪到其前面：仍需读盘，且根目录可读性检查在取消时并无必要。
- 用 `if (foreignPid !== process.pid)` 条件分支组织 `STAGE_BUSY` 断言：在部分平台会整段跳过断言；改为 `expect(foreignPid).not.toBe(process.pid)` 守卫更直接（R7）。
- 取消用例里临时构造 `brokenTasks` 假 `TaskStore` 验证根目录失联：无法稳定驱动真实 `activeRuns`，改为注入可观测 `activeRuns` 并断言“被取消且返回 `ROOT_UNAVAILABLE`”而非被前置短路（R1）。

## 有效的方案

- `cancelStage` 先查本进程 `activeRuns`：存在未取消活动运行时不读盘、不取 lane，直接置 `cancelled`、调 `cancel` 并 `Promise.race([settled, timeout])`（默认 3000ms）后返回已结算记录；之后才 `try/catch` 读 task，缺失时按 `isRootUnavailable()` 返回 `ROOT_UNAVAILABLE` 或 `TASK_NOT_FOUND`。无活动运行时才取 lane 经 `normalizeOrphanLock`：`occupied → STAGE_BUSY`，否则 `STAGE_NOT_RUNNING`。`ipc.ts` 的 `tasks:cancelStage`/`tasks:deleteVideo` 删去 `listTasks` 预检，存在性交由编排层统一判定（R1/R3/R4）。
- **W2 固化口径**：`cancelStage` 的交付行为是“最多等待 `onCancelTimeoutMs ?? 3000` 让 job 结算后返回已结算 `task`”（阶段按 `DOWNLOAD_CANCELLED` 落盘、锁已释放），而非 `design.md:60` 字面所写的“不等待即返回 `running`”。渲染端仍通过 `loadDetail` 刷新；spec 场景全部满足。后续变更以本口径为准。
- **W4 固化口径**：`invalidatePredecessorArtifacts` 按最早失效阶段重置该阶段及下游：`material` 失效重置 `material/subtitle/package` 并清 `paths.source/video/subtitle` 与字幕字段；`subtitle` 失效只重置 `subtitle/package`；`package` 失效清 `package.evidenceSha256`/`generatedAt` 与 `paths.package`。`design.md:76` 未逐项点名，行为以本口径和 `task-recovery-flow.test.ts` 断言为准。
- `inspectTaskLock` 读 `corrupt` 时等待 10ms 二次读取，二次读取完整则按 `occupied`/`orphan` 重新判定，写一半的锁不被误删（R2）。
- `deleteVideo` 归一化后始终 `getTask` 重读（失败回退旧值）再判断 `material`，避免旧对象覆盖并发写（R5）。
- 根目录不可用文案单一来源：`settings-store` 复用 `getDownloadError('ROOT_UNAVAILABLE').message`；`tasks:get` 缺记录时以 `listTasks` 复查根目录可读（抛 `ROOT_UNAVAILABLE` 才返回该错误，否则 `TASK_NOT_FOUND`）（W1/C5）。
- **R6 说明**：`tasks:cancelStage`/`tasks:deleteVideo` 的 `TASK_NOT_FOUND` 不含 `message`，spec 未要求；`INVALID_TASK_ID` 一律返回 `{ ok:false, code:'INVALID_TASK_ID', message:'任务 ID 无效。' }`。新增错误通道如需统一文案须先改 spec。
- 任务锁只由 `task-lock.ts` 操作，原子 `wx` 单步写入完整 JSON；释放按完整快照（`taskId/ownerPid/stage/attemptId/startedAt`）比对；`ownerPid === process.pid` 但不在进程内持锁表视为孤儿。
- 单实例由 `app.requestSingleInstanceLock()` 保证：第二实例 `app.exit(0)` 且不调 `onShellReady`；`second-instance` 恢复最小化窗口并聚焦，窗口缺失不抛错。

## 验证证据

- 全量 `npm test -- --maxWorkers=4`：28 个文件、337/337 通过（278 项基线 + 59 项新增）；`npm run typecheck`、`npm run lint` 退 0；`tools/check-commit-msg.sh --range 1f98bed..HEAD` 退 0；`manifest.mjs verify` 通过。
- 新增/修复用例：`task-recovery-flow.test.ts`（R1 活动运行取消不读根目录；R8 无 `running` 孤儿锁 `cancelStage` 归一并 `STAGE_NOT_RUNNING`；孤儿锁+`running` 归一化后删除；他进程占用 `STAGE_BUSY`；SHA-256 大小写归一化；前驱缺失/篡改/尺寸不符/仅重置失效链/已删视频跳过）、`task-lock.test.ts`（`corrupt` 二次读取归为 `occupied`）、`ipc-security.test.ts`（`settings:get` 与 `tasks:list` 文案逐字相等；`TASK_NOT_FOUND` 与根目录删除 `ROOT_UNAVAILABLE` 含 `message`；`UNTRUSTED_SENDER`/`INVALID_TASK_ID`）、`renderer-task-panel.test.ts`（时间线空值 `—`、`running` 结束占位、`DELETE_FAILED` 完整文案、根目录恢复态保留已加载列表）、`window-security.test.ts`（单实例副作用与 `second-instance`）、`external-boundary.test.ts`（恢复路径无进程/Cookie/`eval` 守卫）。
- 离线环境 `npm run make` 因 `SHASUMS256.txt` 下载失败；已用本地缓存 Electron zip 经 `@electron/packager` 验证 asar 打包成功并记录。

## 预防

- 取消/停止这类控制操作不得以“状态存储可读”为前置条件：先判断本进程是否持有活动运行并在内存中完成取消，再处理读盘与返回。
- 锁与状态并发：同一任务的所有写路径要么走 lane 单飞，要么只做内存标记不写盘；检查锁的判定与归一化合并到同一函数，避免两次调用之间的竞态窗口。
- “是否损坏”的一次读取不足以判定瞬时半写：对可能被并发写入的文件先二次确认再删除或覆盖。
- 错误文案与哈希比较口径只保留一处：文案复用 `getDownloadError(...).message`，哈希比较统一 `toLowerCase()`。
- 测试守卫用 `expect(...).not.toBe(...)` 而非条件 `if` 包裹断言，避免分支被整段跳过；恢复/还原用例保存完整原始快照而非逐字段拼装。
- 后续变更调整 `task-recovery` 行为前先读本文件 W2/W4 口径与 `verification.md` 的设计偏离节。
