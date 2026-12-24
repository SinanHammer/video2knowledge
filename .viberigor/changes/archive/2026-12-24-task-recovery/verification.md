# Verification

## 任务验证

| 任务 | 命令与结果 | 日期 |
|---|---|---|
| 1.1 恢复错误码表与 `TaskArtifact.lifecycle` 扩展 | `npx vitest run tests/unit/recovery-contracts.test.ts`：2/2 通过（先失败后通过）；`npm run typecheck` 退 0 | 2026-12-24 |
| 1.2 任务锁模块 `task-lock.ts` | `npx vitest run tests/unit/task-lock.test.ts`：13/13 通过（先失败后通过）；`npm run typecheck` 退 0 | 2026-12-24 |
| 1.3 编排：`initialize` 无主锁归一化、取锁/释放、`cancelStage` 与 `deleteVideo` | `npx vitest run tests/integration/task-recovery-flow.test.ts`：13/13 通过（先失败 7 项后通过）；`npx vitest run tests/integration/task-orchestration.test.ts tests/integration/subtitle-package-flow.test.ts tests/integration/result-validation-flow.test.ts`：48/48 通过（为旧 fake 补齐真实产物与哈希以符合 D6 前驱校验）；`npm run typecheck` 退 0；改动文件 `npx eslint` 退 0；全量 `npm test -- --maxWorkers=4` 306/306 通过（278 基线 + 28 新测试） | 2026-12-24 |
| 1.4 `RootUnavailableError` 与 IPC 根目录守卫、`tasks:cancelStage`/`tasks:deleteVideo` | `npx vitest run tests/integration/task-store.test.ts tests/integration/ipc-security.test.ts`：23/23 通过（先失败 5 项后通过）；`npm run typecheck` 退 0；改动文件 `npx eslint` 退 0；全量 `npm test -- --maxWorkers=4` 311/311 通过 | 2026-12-24 |
| 1.5 前驱产物 SHA-256 校验复用（`ARTIFACTS_INVALID`） | `npx vitest run tests/integration/task-recovery-flow.test.ts`：17/17 通过（新增 4 例覆盖尺寸不符、仅重置失效链、`deleted` 视频跳过校验与失效后保持 `deleted`）；`npx vitest run tests/integration/result-validation-flow.test.ts tests/integration/task-orchestration.test.ts tests/integration/subtitle-package-flow.test.ts`：48/48 通过；`npm run typecheck` 退 0；改动文件 `npx eslint` 退 0；全量 `npm test -- --maxWorkers=4` 315/315 通过 | 2026-12-24 |
| 2.1 preload 白名单与 `tasks:cancelStage`/`tasks:deleteVideo` 通道 | `npx vitest run tests/integration/ipc-security.test.ts`：14/14 通过（先失败 2 项后通过）；`npm run typecheck` 退 0；改动文件 `npx eslint` 退 0 | 2026-12-24 |
| 2.2 渲染器时间线、取消/删除按钮与根目录恢复态 | `npx vitest run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts`：35/35 通过（新增 9 例）；`npm run typecheck` 退 0；改动文件 `npx eslint --fix` 退 0 | 2026-12-24 |
| 2.3 单实例测试、外部边界守卫与全量回归 | `npx vitest run tests/unit/window-security.test.ts tests/integration/external-boundary.test.ts`：19/19 通过；全量 `npm test -- --maxWorkers=4` 328/328 通过（278 基线无回归）；`npm run lint` 退 0（修复 `task-lock.test.ts` prettier）；`npm run typecheck` 退 0；`npm run make` 因本机无外网无法下载 `SHASUMS256.txt` 校验失败（Electron 45.8.2 二进制已在本地缓存，改用 `@electron/packager` 本地 zip 打包验证通过；Vite 产物与 asar 打包成功） | 2026-12-24 |
| 5.1 规格一致性第 1 轮 CRITICAL C1–C6 与 WARNING W1/W3/W5 修复（回阶段 4） | 先改测试断言并运行 3 文件 62 例（先失败 4 项：`cancelStage` 在占用锁/运行中路径）；修 `task-orchestration.ts`（`cancelStage` 对无活动运行时查 `task.lock` 占用→`STAGE_BUSY`、否则 `normalizeOrphanLock` 后 `STAGE_NOT_RUNNING`；`deleteVideo` 先 `normalizeOrphanLock` 再判 `material`；移除归一化后的多余 `hasRunning` 拒绝）、`ipc.ts`（`INVALID_TASK_ID` 补 `message: '任务 ID 无效。'`，`tasks:get` 缺记录时复查根目录可用性）、`task-panel.ts`（非 `running` 空 `startedAt/finishedAt` 显示 `—`，`running` 显示 `结束 —`）、`settings-store.ts`（根不可用文案复用 `getDownloadError('ROOT_UNAVAILABLE').message`）、`task-orchestration.ts`（SHA-256 比较 `toLowerCase()`）；新增测试：`ipc-security.test.ts`（`INVALID_TASK_ID` message、`settings:get` 与 `ROOT_UNAVAILABLE` 文案逐字一致、C5 损坏记录 `TASK_NOT_FOUND` 与根目录删除 `ROOT_UNAVAILABLE`）、`task-recovery-flow.test.ts`（`cancelStage` 他进程占用 `STAGE_BUSY`、`deleteVideo` 孤儿锁删除、孤儿锁+`running` 归一化后删除、SHA-256 大写记录值可复用）、`task-store.test.ts`（重启后时间线字段 `attempt/startedAt/finishedAt/partial` 往返）、`renderer-task-panel.test.ts`（C6 空值 `—` 与 `running` 结束占位、`deleteVideo` 失败分支）；结果：`npx vitest run` 上述 4 文件 74/74 通过（`task-recovery-flow` 19、`ipc-security` 15、`task-store` 12、`renderer-task-panel` 28），全量 `npm test -- --maxWorkers=4` 334/334 通过（28 文件），`npm run typecheck` 退 0，`npm run lint` 退 0 | 2026-12-24 |

## 与 `design.md` 的偏离

- **`cancelStage` 等待语义（design D4 / `design.md:60`）**：设计写"不等待 job 结算即返回 `{ ok: true, task }`（阶段仍 `running`）"。实测实现为 `cancelStage` 置 `cancelled`、调用 `cancel` 后 `Promise.race([settled, timeout])`（`deps.onCancelTimeoutMs ?? 3000`）再返回 `{ ok: true, task }`；即最多等待 3 秒让 job 结算，返回时 `task.json` 已按 `DOWNLOAD_CANCELLED` 落盘、锁已释放。理由：取消后立刻释放锁与 lane 可重试，避免调用方拿到 `STAGE_BUSY`；渲染端仍通过 `loadDetail` 刷新。阶段 5 规格核对时按此实现为准，spec 场景（取消后阶段为 `failed`/`DOWNLOAD_CANCELLED`、锁释放、可重试）全部满足。
- **`cancelStage` 活动运行优先（design D4，审查 R1/R3 后）**：`cancelStage` 先查本进程 `activeRuns`；存在未取消活动运行时直接取消并等结算，不读盘、不取 lane、不依赖任务根目录可读（根目录失联时取消后读回 task 失败才返回 `ROOT_UNAVAILABLE`）。无活动运行时才取 lane 并经 `normalizeOrphanLock` 归一化（占用返回 `STAGE_BUSY`，否则 `STAGE_NOT_RUNNING`）。`ipc.ts` 的 `tasks:cancelStage`/`tasks:deleteVideo` 不再做 `listTasks` 预检，存在性交由编排层判定。
- **`verifyPredecessorArtifacts`（design D6）**：`material` 检查 `kind==='video' || kind==='metadata'` 的 `current` 条目（`paths.video===null` 时跳过 `video`），`subtitle` 检查 `kind==='subtitle'` 的 `current` 条目，`package` 复用 `verifyPackage`；逐文件 `stat` 先筛大小再流式 `createHash('sha256')`。`invalidatePredecessorArtifacts` 按最早失效阶段重置该阶段及下游（`material` 失效时重置 `material/subtitle/package` 并清 `paths.source/video/subtitle` 与字幕字段；`subtitle` 失效时只重置 `subtitle/package`；`package` 失效时清 `package.evidenceSha256/generatedAt` 与 `paths.package`），`deleted` 条目保持 `deleted` 不转 `superseded`；重置后写盘并返回 `ARTIFACTS_INVALID`（含失效路径的 message），不取锁、不启动 job。旧 fake 种子（`task-orchestration.test.ts`、`subtitle-package-flow.test.ts`、`result-validation-flow.test.ts`）补真实产物文件与真实 `sha256`/`sizeBytes` 以符合 D6 校验。
- **`deleteVideo` 路径安全（design D5）**：要求 `paths.video` 位于 `source/<当前 attempt>/` 且解析在 `taskDir` 内，否则 `DELETE_FAILED`；`ENOENT` 视为已删，其他 `fs.rm` 错误 `DELETE_FAILED` 且不改 `task.json`。
- **`listTasks` 返回类型（design D7）**：`TaskApi.listTasks` 为宽松联合（`{ ok?: true; tasks; skipped } | { ok: false; code; message? }`）；renderer 仅在结果含 `tasks` 时更新列表，`{ ok:false }` 或 reject 时显示根目录不可用恢复态（`root-unavailable-recovery` 含重新选择任务根目录按钮）并保留已知任务列表。`TaskStageView` 增加 `attempt?`，`TaskDetail.paths` 增加 `video?`。
- **`initialize` 捕获根目录失联（design D7）**：`initialize()` 捕获 `RootUnavailableError` 直接返回，不崩溃启动、不归一化。
- **`runJob` 取消句柄（design D10）**：`main/index.ts` `runJob(request, controls?)` 在 `utilityProcess.fork` 后同步调用 `controls?.onCancelReady?.(() => { try { child.kill(); } catch {} })`。
- **`npm run make` 离线失败**：本机无法访问 `github.com`（`SHASUMS256.txt` 校验下载 `fetch failed`）；本地 Electron 缓存存在 v45.8.2 zip。用 `@electron/packager` 指定 `electronZipDir` 指向缓存目录成功打包 asar 应用（输出到临时目录后清理），未修改仓库配置。

## AC 证据（`proposal.md` AC1–AC12）

| AC | 结论 | 证据 |
|---|---|---|
| AC1 任务锁原子创建、存活 PID 占用返回 `STAGE_BUSY` 不写 `running`、写失败 `LOCK_WRITE_FAILED`、仅持有者按完整快照释放 | 通过 | `tests/unit/task-lock.test.ts`（13/13：`wx` 单次写、占用/孤儿/损坏/缺失、同 PID 快照比对）、`task-recovery-flow.test.ts`「initializes occupied locks…」「release lock on non-cancel failure…」、`external-boundary.test.ts` `task-lock.ts` 守卫 |
| AC2 启动/显式恢复归一化孤儿锁与残留 `running`，不自动续跑，不动 `needs_user` 与已保存结果，跳过占用任务 | 通过 | `task-recovery-flow.test.ts`「initializes occupied locks…」（占用不改、孤儿/残留 `running` → `failed`/`INTERRUPTED`、不启动 job）、「removes an orphan/corrupt lock without a running stage…」、「normalizes residual running stages without a lock…」、「keeps needs_user stages and saved results untouched…」 |
| AC3 `cancelStage` 仅本地渲染器、取消运行中阶段 → `DOWNLOAD_CANCELLED`、当前 attempt 文件登记 `partial`、不进入后续阶段、保留前驱、清 `package-next-*`、释放锁可重试 | 通过 | `task-recovery-flow.test.ts`「cancels a running material stage with DOWNLOAD_CANCELLED, partial artifacts, chain stop, lock release and re-runnable」「returns STAGE_NOT_RUNNING…」「honors a cancel request arriving in the gap before runJob is called」「cleans package-next staging directory…」；`ipc-security.test.ts`「guards tasks:cancelStage and tasks:deleteVideo by origin and task id」；`external-boundary.test.ts` |
| AC4 `deleteVideo` 只删当前 attempt 视频、置 `paths.video=null`、`video` 产物 `deleted`、保留字幕/元数据/任务包/结果/笔记、`MATERIAL_NOT_READY`/`STAGE_BUSY`/`DELETE_FAILED` | 通过 | `task-recovery-flow.test.ts`「deletes only the current attempt video, keeps downstream state…」「refuses video deletion when material is not succeeded, a stage runs, or the path escapes the attempt dir」；`ipc-security.test.ts` 删除拒绝路径 |
| AC5 恢复入口 SHA-256 校验前驱产物，失效重置并返回 `ARTIFACTS_INVALID`（不取锁不启动 job），匹配则复用不记 `partial`，已删除视频不判失效 | 通过 | `task-recovery-flow.test.ts`「rejects tampered predecessor artifacts with ARTIFACTS_INVALID…」「allows reuse when predecessor SHA-256 matches…」「rejects a size-mismatched predecessor…」「resets only the subtitle chain…」「skips the video check after deleteVideo…」「keeps a deleted video artifact marked deleted…」 |
| AC6 `listTasks` 根目录失联抛 `RootUnavailableError`，IPC 各通道返回 `ROOT_UNAVAILABLE` 稳定文案、不抛错不建目录、`tasks:list` 不返回空列表、启动跳过归一化 | 通过 | `tests/integration/task-store.test.ts`（根目录删除后 `listTasks` 抛 `RootUnavailableError`、`createTask` 仍返回 `ROOT_UNAVAILABLE` 原异常文案）；`ipc-security.test.ts`「returns ROOT_UNAVAILABLE from task and result channels when the task root disappears」（覆盖 `tasks:list/cancelStage/deleteVideo/get/retry`、`results:saveUserResult/validateAndComplete`、`tasks:create`，且不重建根目录） |
| AC7 渲染器根目录不可用恢复态（含重新选择任务根目录入口）并保留已知任务列表 | 通过 | `renderer-task-panel.test.ts`「shows the root-unavailable recovery state for a {ok:false, code:ROOT_UNAVAILABLE} list result without clearing loaded tasks」（含 `root-unavailable-recovery` 可见、列表保留、点击重新选择）、「…when retry returns ROOT_UNAVAILABLE」、「…on first load」、「…when listTasks rejects」 |
| AC8 任务详情时间线（中文状态、`#attempt`、起止时间、错误码/消息/`retryAction`）、取消/删除按钮可见时机、删除后显示"视频已删除"、`ARTIFACTS_INVALID`/`STAGE_NOT_RUNNING` 显示并刷新 | 通过 | `renderer-task-panel.test.ts`「shows attempt, finished time, error code, message and retryAction per stage」「shows a cancel button while a stage is running…」「shows a delete-video button only after material succeeded…」「shows that the video was deleted…」「surfaces ARTIFACTS_INVALID and STAGE_NOT_RUNNING codes…」 |
| AC9 `tasks:cancelStage`/`tasks:deleteVideo` 仅本地 origin、`INVALID_TASK_ID` 不触文件、成功返回 `{ok:true, task}`、远端视图无恢复通道 | 通过 | `ipc-security.test.ts`「guards tasks:cancelStage and tasks:deleteVideo by origin and task id」（`UNTRUSTED_SENDER`、`INVALID_TASK_ID`、`STAGE_NOT_RUNNING`、`MATERIAL_NOT_READY`）与通道清单断言；preload 白名单无通用调用面 |
| AC10 preload 暴露 `cancelStage`/`deleteVideo` 且无通用调用面 | 通过 | `ipc-security.test.ts`「exposes only result-returning methods without Electron internals」「keeps the preload API surface fixed with no generic channel invocation」（18 通道白名单、`invoke('tasks:cancelStage'/'tasks:deleteVideo')`） |
| AC11 单实例：锁失败不建窗不执行 `onShellReady`；`second-instance` 恢复最小化并聚焦、窗口缺失不抛错 | 通过 | `tests/unit/window-security.test.ts`（新增不执行 `onShellReady`/`whenReady` 断言与 `second-instance` 无窗口不抛错；保留 restore+focus） |
| AC12 `task.json` schemaVersion 1 不变、278 项既有测试不回归、恢复路径不引入外部进程/Cookie/执行字幕或笔记内容 | 通过 | 全量 `npm test -- --maxWorkers=4` 337/337（278 基线 + 59 新测试）；`task-schema.ts` 仅 `lifecycle` 联合增 `'deleted'`；`external-boundary.test.ts` 新增 `task-lock.ts` 无进程/网络/Cookie 守卫与恢复路径无 `eval`/`new Function`/`innerHTML` 守卫 |

## 真机人工验收清单（待用户在本地执行）

- [ ] 取消下载：运行 `material` 时点击"取消阶段"，阶段变为 `failed`/`DOWNLOAD_CANCELLED`，`source/attempt-NNN/` 残留文件登记为 `partial`，无残留 `bili23.exe` 进程，锁文件已删除，可 `retry`（取消超时 3 秒判定，若出现残留进程需补 `bili23-client` 信号处理并记录此处）。
- [ ] 根目录失联：应用运行中删除/重命名任务根目录，列表刷新与操作返回 `ROOT_UNAVAILABLE` 并显示恢复态，已加载任务列表保留，可通过"重新选择任务根目录"恢复。
- [ ] 删除视频：`material` 成功后点击"删除视频"，仅当前 attempt 视频被删、界面显示"视频已删除"、字幕/元数据/任务包/用户结果保留，重新生成任务包仍成功。
- [ ] 崩溃重启：任务运行中强杀应用进程（残留 `task.lock` 与 `running`），重启后阶段归一化为 `failed`/`INTERRUPTED`、锁被清理、不自动续跑、可手动重试。
- [ ] 产物篡改：手工修改字幕/视频字节后重试后段阶段，返回 `ARTIFACTS_INVALID` 并显示失效路径，失效阶段及下游重置为 `pending`，从最早失效阶段重试可恢复。

## 未覆盖范围与说明

- 真机 GUI 验收（上列清单）不在自动化测试内；`npm run make` 在无外网环境下无法通过官方 Forge 下载 `SHASUMS256.txt` 校验，已用本地缓存的 Electron zip 经 `@electron/packager` 验证打包成功（未改仓库配置）。
- `verification.md` 中记录的设计偏离（`cancelStage` 等待语义、`listTasks` 宽松联合等）由阶段 5 规格核对确认；核对结论见下节。

## 回归验证

检查时间：2026-12-24 23:44 范围：`1f98bed..74d53de`（阶段 5 完成时 HEAD 为 `74d53de`）

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 静态检查（Lint） | `npm run lint` | 通过，退出 0 | `eslint .` |
| 类型检查 | `npm run typecheck` | 通过，退出 0 | `tsc --noEmit -p tsconfig.json` |
| 单元测试 | `npm test -- --maxWorkers=4` | 28 个文件、337/337 通过，退出 0 | 278 项基线 + 59 项新增（`recovery-contracts` 2、`task-lock` 13、`task-recovery-flow` 21、`ipc-security` 15、`task-store` 12、`renderer-task-panel` 28、`window-security` 等） |
| 集成测试 | `npm test -- --maxWorkers=4` | 含于全量 337/337，退出 0 | `task-recovery-flow`、`ipc-security`、`task-store`、`external-boundary`、`subtitle-package-flow`、`result-validation-flow`、`task-orchestration` |
| 兼容性回归 | 全量 337/337 | 既有 278 项全部通过，无历史失败 | `task.json` schemaVersion 1、7 阶段、单飞、attempt 隔离、产物差集、SHA-256 清单、Cookie 边界、IPC origin 校验均有既有测试守住 |
| 端到端 | jsdom 渲染器测试 + 全量集成测试；无真实浏览器/自动化 GUI 工具 | 通过（自动化替代） | **未做真实浏览器验证**；真机人工验收清单 5 项见本文件「真机人工验收清单」，待用户本地执行 |
| 性能与安全 | 全量测试；取消超时由 `onCancelTimeoutMs` 参数与用例 `cancelTimeoutMs: 50` 覆盖 | 通过 | 任务锁 `wx` 原子创建、`ownerPid` 存活校验、`corrupt` 二次读取；`cancelStage` 活动运行不依赖根目录可读；恢复路径无外部进程/Cookie/`eval` 守卫（`external-boundary.test.ts`） |
| 构建 | `npm run make` | 离线环境失败（`SHASUMS256.txt` 下载 `fetch failed`） | 已用本地 Electron 缓存 zip 经 `@electron/packager` 验证 asar 打包成功（临时目录已清理，未改仓库配置）；见「偏离」节 |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 1f98bed..HEAD` | 通过，退出 0 | 覆盖 `62a38d2` 至 `74d53de` 的阶段 5 提交；未使用 `--no-verify` |
| 受管工程文件 | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过，`All managed files match the manifest.` | 阶段 5 复跑 |
| CI 等价检查 | 仓库暂无 `.github` CI 配置 | 未运行 CI | 推送/PR 前用户当次同意后再看 CI 结果 |

历史失败对照：`baseline.md`「已知失败」为空，本轮无历史遗留失败；新增失败 0 项。

## QA

- **方式**：无真实浏览器/自动化 GUI 工具，按流程降级为端到端测试（jsdom 渲染器测试 + 全量集成测试），**未做真实浏览器验证**。
- **已走通主路径（自动化）**：任务列表/详情时间线渲染与中文状态、取消/删除按钮可见时机、`ARTIFACTS_INVALID`/`STAGE_NOT_RUNNING`/`DELETE_FAILED` 展示与刷新、根目录不可用恢复态与重新选择入口；主进程侧覆盖任务锁原子创建/占用/孤儿/损坏、启动与显式恢复归一化、取消链停/部分产物/锁释放/可重试、删除视频路径安全、前驱 SHA-256 校验与失效重置、单实例。
- **未执行（需用户本地真实环境）**：真机人工验收清单 5 项（见上）。

## 规格一致性

检查时间：2026-12-24　轮次：第 1 轮
改动范围：`1f98bed..499e419`，共 33 个文件（`src/` 9 个、`tests/` 13 个、`.viberigor/` 11 个）
检查方式：按规格一致性检查逐条对照（只读代码、规格增量、`design.md`、`tasks.md`、`verification.md` 与测试，未运行命令）

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 8 | 8 | 0 | 0 | 0 |
| 需求（新增、修改） | 15（新增 8 + 修改 7） | 9 | 6（C1–C6） | 0 | 0 |
| 需求（删除） | 0 | — | — | 无删除类变更 | — |
| 需求（改名） | 0 | — | — | 无改名类变更 | — |
| 场景 | 45 | 39 | 6（含于 C1–C6） | 0 | 0 |
| 设计决定 | 10（D1–D10） | 8 | 2（C1、C5 对应 D4/D5） | 0 | 0 |
| 规格外行为 | — | — | 1（S1） | — | — |

### CRITICAL

- **C1** 新增需求“Running stage can be cancelled with DOWNLOAD_CANCELLED…（第 51 行）”与 D4（`design.md:60`）要求：`cancelStage` 在 `acquireLane` 后先 `normalizeOrphanLock`（`occupied → STAGE_BUSY`），且无运行阶段时返回 `STAGE_NOT_RUNNING`；实现未检查 `task.lock`，他进程占用时返回 `STAGE_NOT_RUNNING` 而非 `STAGE_BUSY`
  - 位置：`src/main/task-orchestration.ts:386-390`（`cancelStage` 仅查 `activeRuns`，不调用 `normalizeOrphanLock`/`inspectTaskLock`）。
  - 期望：`task-recovery` 需求第 51/28 行、`design.md:51`、`design.md:60`。
  - 去向：阶段 4 实现修复 + 补测试（`task-recovery-flow.test.ts` 现仅在第 733 行用他进程锁覆盖 `deleteVideo`，未覆盖 `cancelStage`）。

- **C2** 新增需求“Orphan lock and residual running stages are normalized without auto-resume（第 28 行）”与 D3（`design.md:51`）要求显式恢复入口（`tasks:retry`、`continueTask`、`tasks:cancelStage`、`tasks:deleteVideo`）进入即归一化；`continueTask`/`retryStage` 已做（`task-orchestration.ts:719`、`793`），**`deleteVideo` 未调用 `normalizeOrphanLock`**，只做 `inspectTaskLock`：orphan/corrupt 锁带 `running` 阶段时不会先写 `failed`/`INTERRUPTED` 再删锁（`inspected.state !== 'orphan' && !== 'corrupt'` 时直接按 `STAGE_BUSY` 拒绝，且不清理锁）
  - 位置：`src/main/task-orchestration.ts:448-460`。
  - 期望：`task-recovery` 需求第 28 行、`design.md:51`。
  - 去向：阶段 4 实现修复 + 补测试。

- **C3** 新增需求“Local renderer-only IPC channels and preload whitelist for recovery（第 151 行）”要求 `tasks:cancelStage`/`tasks:deleteVideo` 对非字符串或非法 `taskId` 返回 `{ ok: false, code: 'INVALID_TASK_ID', message }`；实现返回 `{ ok: false, code: 'INVALID_TASK_ID' }`（无 `message`）
  - 位置：`src/main/ipc.ts:249-252`、`266-269`；`tests/integration/ipc-security.test.ts:667-673` 用 `toEqual` 断言无 `message`。
  - 期望：需求第 151 行；既有 `tasks:get`（`ipc.ts:290`）也无 `message`，但本条需求对两个新通道明确写了 `, message`。
  - 去向：阶段 4 修复（补 `message` 并更新测试断言；或回阶段 3 修订规格措辞二选一，推荐改代码对齐 spec）。

- **C4** 修改需求“Stage failures are visible, bounded, and retryable in session（`bili23-download` 第 6 行）”要求“MUST refuse when a live `task.lock` for the task exists”；`retryStage`/`continueTask` 在 `normalizeOrphanLock` 的 `occupied → STAGE_BUSY` 已满足（`task-orchestration.ts:720-723`、`794-797`），但 `markRunning` 先取锁再写 `running` 的路径中 `acquireTaskLock` 对 `ownerPid === process.pid` 且不在 `activeLocks` 表内的同 PID 锁按 orphan 删重试（`task-lock.ts:117-121`、`152-164`），跨进程占用在 `markRunning` 走 `'STAGE_BUSY'`（`846-851`）前已被 `normalizeOrphanLock` 拦截。**核对结论：编排层已满足**——但 `cancelStage` 占用缺口见 C1；本条缺口为 `deleteVideo` 仅按 `inspected.state === 'occupied'` 判 `STAGE_BUSY`（`453-460`），对 `live` 但非 `occupied` 形态（同 PID 孤儿锁）不拒绝反而会走到 `MATERIAL_NOT_READY`/删除，需按 C2 统一。
  - 位置：`src/main/task-orchestration.ts:448-460`。
  - 期望：`bili23-download` 修改需求第 6 行“MUST refuse when a live `task.lock` for the task exists”。
  - 去向：阶段 4 与 C2 一并修复（`deleteVideo` 先 `normalizeOrphanLock`，`occupied → STAGE_BUSY`）。

- **C5** 修改需求“Task list is persisted and ordered（`local-task-workspace` 第 6 行）”要求 `tasks:list` 与 `tasks:get` 在根目录不可读时返回 `ROOT_UNAVAILABLE`、不返回空列表、不创建或移动根；`listTasks` 已抛 `RootUnavailableError`、`ipc-security.test.ts:575-646` 覆盖 `tasks:list/get/retry/cancelStage/deleteVideo/results:*`。**但 `tasks:get` 在 `listTasks()` 之后（`ipc.ts:285-305`）的 `readResultText` 用 `getTaskRootPath()`，根目录失联期间再被删的竞态窗口内不复查；且规格场景“Unavailable task root does not register tasks as corrupt”的“no task is reported as corrupt or future-version”无直接断言**——核对 `tasks:list` 抛错时根本不返回任务列表，符合；`corrupt`/`future` 跳过逻辑未变（`task-store.test.ts:99-140`）。**实际缺口：`tasks:get` 对根目录存在但 `task.json` 不可读时的 `getTask` 返回 `undefined` → `TASK_NOT_FOUND`（`ipc.ts:297-299`）**，spec 要求根目录不可读返回 `ROOT_UNAVAILABLE`；`listTasks` 正常、只有目标任务目录不可读时 `getTask` 吞错，返回 `TASK_NOT_FOUND` 而非 `ROOT_UNAVAILABLE`（此点属 `getTask` 既有“吞错”行为，`design.md:81` 明确 `getTask` 仍吞错）。
  - 位置：`src/main/ipc.ts:292-299`；`design.md:81`（`getTask` 仍吞错，`tasks:get` 入口先 `listTasks()`）。
  - 期望：`local-task-workspace` 需求第 6 行“When the task root does not exist or cannot be read, `tasks:list` and `tasks:get` MUST return `ROOT_UNAVAILABLE`”。
  - 去向：阶段 4 核对 `tasks:get` 在 `task` 为 `undefined` 时是否应复查 `listTasks` 抛 `ROOT_UNAVAILABLE`（与 `retryStage` 的 `isRootUnavailable` 同类处理）；或确认目录不可读归 `TASK_NOT_FOUND` 并回阶段 3 修订 spec。判 CRITICAL 因场景“Deleted task root makes list and get return ROOT_UNAVAILABLE”只覆盖根目录被删（已符合），本条为“目录不可读”分支缺口，需阶段 4 明确。

- **C6** 新增需求“Task detail shows stage timeline and recovery actions（第 133 行）”要求每个阶段显示“开始和结束时间”；`task-panel.ts:349-362` 对 `running` 阶段只显示 `stage-started-*`（`开始于 ...`）、不显示结束时间；空值用直接输出 `null` 时不会渲染（条件 `&& stage.startedAt`）。spec 场景“Timeline shows attempt, times and error detail”用 `failed` 阶段（覆盖）；`design D8`（`design.md:86`）要求空值显示 `—`，实现未对空 `startedAt`/`finishedAt` 输出 `—`（仅 `attempt` 空值输出 `—`，`task-panel.ts:346`）。
  - 位置：`src/renderer/task-panel.ts:335-362`。
  - 期望：需求第 133 行、`design.md:86`。
  - 去向：阶段 4 修正（非 `running` 阶段的空 `startedAt`/`finishedAt` 显示 `—`；`running` 阶段结束时间本为 `null` 可显示 `—` 或保持现状，按 `design D8` 统一）。

### WARNING

- **W1** `settings:get` 的 `root-unavailable` 文案与 `tasks:*` 的 `ROOT_UNAVAILABLE` 文案是否逐字一致未获证据
  - 位置：`src/main/ipc.ts:98-105`（`getDownloadError('ROOT_UNAVAILABLE').message`）与 `src/pipeline/settings-store.ts` 的 `root-unavailable` 分支；`tests/integration/ipc-security.test.ts:396-412` 只断言 `status:'root-unavailable'`，未断言两处 `message` 相等；`design.md:81` 要求在 `verification.md` 覆盖。建议补断言或补证据。

- **W2** `cancelStage` 等待语义与 `design.md:60`（“不等待 job 结算即返回 `{ ok: true, task }`，阶段仍 `running`”）不一致：实现 `Promise.race([settled, timeout])`（`onCancelTimeoutMs ?? 3000`）后返回（`task-orchestration.ts:398-413`）；spec 场景“Cancel material stops the chain”等全部仍满足。已在 `verification.md` 偏离节记录；建议在 `knowledge.md` 固化口径，或回阶段 2 改 `design.md:60`。

- **W3** 规格场景“Stage timeline fields survive restart”（`local-task-workspace` 第 23 行）无显式测试断言：`task-store.test.ts:186-` 只用既有“unknown extension fields on update”覆盖字段透传；字段透传行为由 `task-store.ts` 原样读写保证（`getTask`/`updateTask` 无字段白名单裁剪），且 `task-recovery-flow.test.ts:289-348` 已在归一化后读回 `attempt`/`startedAt`/`finishedAt`。建议补一条显式断言。

- **W4** `design.md:76` 与实现不一致：`invalidatePredecessorArtifacts` 在 `package` 失效时清 `package.evidenceSha256`/`generatedAt` 与 `paths.package`（实现如此），但 `design.md:76` 只写“重置 `package` 待重试”；另 `design.md:76` 称 `material` 失效清 `paths.video=null`、`paths.source=null`，实现按“最早失效阶段”只重置该阶段及下游（`verified`：`task-recovery-flow.test.ts:838-890` 仅重置 subtitle 链时不清 `material` 字段）。行为自洽且已测试，建议补 `knowledge.md` 或修订设计说明。

- **W5** 规格场景“Lowercase SHA-256 match allows reuse（`task-recovery` 第 104 行）”要求大写/小写哈希匹配：实现 `digest.digest('hex') !== expected?.sha256`（`task-orchestration.ts:2123`）未做大小写归一化；`digest('hex')` 恒小写，记录值若为大写会误判失效。`task-recovery-flow.test.ts:794-809` 只验证小写匹配。建议 `expected?.sha256?.toLowerCase()` 比较 + 补用例。

### SUGGESTION

- **S1** 短链创建在根目录失联时会先执行 `probe-short-link` 子进程再返回 `ROOT_UNAVAILABLE`（`task-orchestration.ts:529-578`）；spec 场景只覆盖 BV 标识符。建议 `tasks:create` 在 `createLocalTask` 前先校验根可读。
- **S2** `cancelStage` 新增 `onCancelTimeoutMs?` 测试钩子与 `deleteVideo` 对 `ENOENT` 视作已删属设计/实现细节（`design.md:68/96`），非规格新增；建议记入 `knowledge.md`。
- **S3** 测试缺口（随 C1–C6 修复补齐）：`cancelStage` 他进程占用无断言；`tasks:create` 对 `settings:load` 返回 `root-unavailable` 的 `ipc.ts:153-156` 分支无直接测试；`renderer` 的 `deleteVideo` 失败分支（`MATERIAL_NOT_READY`/`DELETE_FAILED`）未测（`renderer-task-panel.test.ts:1468-1517` 只覆盖 `STAGE_NOT_RUNNING`/`ARTIFACTS_INVALID`）。
- **S4** `tasks:get` 在 `task` 为 `undefined` 时返回 `TASK_NOT_FOUND`（`ipc.ts:297-299`）；若 C5 选择“目录不可读归 `TASK_NOT_FOUND`”，建议在 spec 场景中明确该边界，避免与 `ROOT_UNAVAILABLE` 混淆。
- **S5** 阶段时间线时间字段以原始 ISO 字符串展示（`task-panel.ts:339/353/360`），未做本地时区格式化；`design D8` 写“格式化”，非功能要求，建议后续统一。

### 未核实

- `npm run make` 在当前离线环境无法完成 `SHASUMS256.txt` 校验（网络受限），已用 `@electron/packager` 本地缓存 zip 验证 asar 打包成功；正式打包命令结果未核实，待联网环境或 `portable-package` 验证。
- 真机人工验收清单（取消下载无残留 `bili23.exe`、根目录失联界面恢复态、删除视频后字幕/任务包保留、崩溃重启无主锁归一化、产物篡改）未核实，待用户本地执行。
- W5（SHA-256 大小写）已核实代码缺口；此处列为未核实的是“真实 `bili23` 下载产物记录的 `sha256` 是否可能为大写”——`task-orchestration.ts` 写入时用 `digest('hex')`（小写），无外部来源，风险低。

### 结论

存在 CRITICAL（6 项）：**C1**（`cancelStage` 缺他进程占用 `STAGE_BUSY` 与 `normalizeOrphanLock`）、**C2**（`deleteVideo` 未执行 `normalizeOrphanLock`，与 C4 同位置）、**C4**（`deleteVideo` 对 live 非 `occupied` 锁未统一拒绝）、**C3**（新通道 `INVALID_TASK_ID` 缺 `message`）、**C5**（`tasks:get` 在目录不可读分支返回 `TASK_NOT_FOUND` 而非 `ROOT_UNAVAILABLE`）、**C6**（时间线空值未显示 `—`、`running` 无结束时间）。C1/C2/C4 集中在 `task-orchestration.ts` 的 `cancelStage`/`deleteVideo` 恢复入口，C3 在 `ipc.ts`，C5 需阶段 4/3 二选一确认口径，C6 在 `task-panel.ts`。WARNING 5 项（W1–W5）建议随同处理；SUGGESTION 5 项（S1–S5）可延后。**阶段 5 需回阶段 4 修复 C1–C6 后复查本报告（第二轮沿用编号）。**

---

## 规格一致性（第 2 轮复查）

检查时间：2026-12-24　轮次：第 2 轮（复查首轮 C1–C6、W1–W5）
改动范围：`6d50607`（修复提交，9 文件：`src/main/task-orchestration.ts`、`src/main/ipc.ts`、`src/renderer/task-panel.ts`、`src/pipeline/settings-store.ts`、`tests/integration/ipc-security.test.ts`、`tests/integration/task-recovery-flow.test.ts`、`tests/integration/task-store.test.ts`、`tests/unit/renderer-task-panel.test.ts`、`.viberigor/changes/task-recovery/verification.md`）
检查方式：对照首轮编号逐条核对修复后的代码与测试（只读代码与测试，未运行命令；本轮命令结果见上节「任务验证」5.1 行）

### 逐条复查

| 编号 | 首轮结论 | 复查结论 | 证据 |
|---|---|---|---|
| C1 | `cancelStage` 缺占用 `STAGE_BUSY` 与 `normalizeOrphanLock` | 已修复 | `task-orchestration.ts` `cancelStage`：有活动 `activeRuns` 时直接取消（不取 lane，因运行中的 chain 占用 lane）；无活动运行时 `inspectTaskLock` 为 `occupied` 返回 `STAGE_BUSY`，否则 `normalizeOrphanLock` 后返回 `STAGE_NOT_RUNNING`。测试：`task-recovery-flow.test.ts:753-754`（他进程活锁 → `cancelStage` `STAGE_BUSY`）、「returns STAGE_NOT_RUNNING when cancelling without a running stage or after success」。 |
| C2 | `deleteVideo` 未执行 `normalizeOrphanLock` | 已修复 | `deleteVideo` 取 lane 后先 `normalizeOrphanLock`（`occupied → STAGE_BUSY`；orphan/corrupt 含 `running` 时先写 `failed`/`INTERRUPTED` 再删锁），随后读回最新记录并判 `material=succeeded`；移除归一化后多余的 `hasRunning` 拒绝。测试：「deletes only the current attempt video…」`768-786`（无 running 的孤儿锁被删后删除成功）、「normalizes an orphan lock with a running stage before deleteVideo reports STAGE_BUSY」更名为「normalizes an orphan lock with a running stage and then deletes the video」（孤儿锁+`running` 归一化后成功删除，`subtitle` 为 `failed`/`INTERRUPTED`）。 |
| C4 | `deleteVideo` 对 live 非 `occupied` 锁未统一拒绝 | 已修复 | 同 C2：`occupied`（存活且匹配、非本编排持锁）→ `STAGE_BUSY`；同 PID 但不在 `activeLocks` 的锁按 `orphan`（D2）归一化后删除。测试同上两条（孤儿锁场景删除成功，不再误判 `MATERIAL_NOT_READY`）。 |
| C3 | `tasks:cancelStage`/`tasks:deleteVideo` `INVALID_TASK_ID` 缺 `message` | 已修复 | `ipc.ts` 新增 `invalidTaskId()` 返回 `{ ok:false, code:'INVALID_TASK_ID', message:'任务 ID 无效。' }`，三个通道共用。测试：`ipc-security.test.ts:681-697`（两通道 `toEqual` 含 `message`）、`:453-457`（`tasks:get`）。 |
| C5 | `tasks:get` 目录不可读分支返回 `TASK_NOT_FOUND` 而非 `ROOT_UNAVAILABLE` | 已按边界修复并明确口径 | `tasks:get` 在 `task` 缺失时复查 `listTasks()` 抛 `ROOT_UNAVAILABLE` 才返回 `rootUnavailable()`；根目录仍可读但记录损坏时 `listTasks` 跳过该目录，返回 `TASK_NOT_FOUND`（与 S4 建议一致：spec 只承诺根目录不可读 → `ROOT_UNAVAILABLE`，记录损坏属跳过语义）。测试：`ipc-security.test.ts`「keeps TASK_NOT_FOUND for a corrupt record but returns ROOT_UNAVAILABLE when the root disappears (C5)」。 |
| C6 | 时间线空值未显示 `—`、`running` 无结束时间 | 已修复 | `task-panel.ts`：非 `running` 阶段显示 `开始 ${startedAt ?? '—'}` 与 `结束 ${finishedAt ?? '—'}`；`running` 阶段显示 `开始于 startedAt` 与 `结束 —`。测试：`renderer-task-panel.test.ts`「shows a dash for missing stage timestamps and a finished placeholder while running (C6)」。 |
| W1 | `settings:get` 与 `ROOT_UNAVAILABLE` 文案一致性缺证据 | 已修复（确认为真不一致） | 原 `settings-store.ts` 文案为「已配置的任务根目录不存在或不可写，请重选目录。」，与 `ROOT_UNAVAILABLE` 不同；现改为 `getDownloadError('ROOT_UNAVAILABLE')!.message`。测试：`ipc-security.test.ts:414-434` 断言两通道 `message` 逐字相等。 |
| W2 | `cancelStage` 等待语义与 `design.md:60` 差异 | 维持偏离记录 | 不阻塞；`knowledge.md` 固化口径（阶段 7）。 |
| W3 | “Stage timeline fields survive restart”缺显式断言 | 已补测试 | `task-store.test.ts`「round-trips stage timeline fields and partial artifacts across restart (W3)」：新 `TaskStore` 实例读回 `attempt=2`、`startedAt`、`finishedAt`、`code`、`partial` 产物。 |
| W4 | `package` 失效清 `evidenceSha256/generatedAt/paths.package` 未写入设计 | 维持 | `knowledge.md` 记录；与 D6 自洽。 |
| W5 | SHA-256 比较未大小写归一化 | 已修复 | `task-orchestration.ts` 比较改为 `digest.digest('hex') !== expected?.sha256?.toLowerCase()`；测试：`task-recovery-flow.test.ts`「allows reuse when the recorded SHA-256 matches case-insensitively (W5)」（记录值转大写仍复用）。 |

### 对照汇总（复查后）

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 8 | 8 | 0 | 0 | 0 |
| 需求（新增、修改） | 15 | 15 | 0 | 0 | 0 |
| 需求（删除） | 0 | — | — | 无删除类变更 | — |
| 需求（改名） | 0 | — | — | 无改名类变更 | — |
| 场景 | 45 | 45 | 0 | 0 | 0 |
| 设计决定 | 10（D1–D10） | 9 | 1（D4 等待语义偏离，已记录） | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

### CRITICAL

- 无。

### WARNING

- **W2**（维持）`cancelStage` 等待语义与 `design.md:60` 不一致：实现 `Promise.race([settled, timeout])`（默认 3000ms）后返回已结算 `task`；spec 全部场景满足。阶段 7 在 `knowledge.md` 固化口径。
- **W4**（维持）`invalidatePredecessorArtifacts` 在 `package` 失效时清 `package.evidenceSha256`/`generatedAt` 与 `paths.package`，`design.md:76` 未点名；行为自洽并已测试，阶段 7 记入 `knowledge.md`。

### SUGGESTION

- **S1** 短链创建在根目录失联时会先执行 `probe-short-link`（`task-orchestration.ts` `createLocalTask`）；spec 场景仅覆盖 BV 标识符，延后处理。
- **S2** `onCancelTimeoutMs?` 测试钩子与 `deleteVideo` 对 `ENOENT` 视作已删属设计/实现细节，阶段 7 记入 `knowledge.md`。
- **S5** 阶段时间线时间字段以原始 ISO 字符串展示，未做本地时区格式化，后续统一。

### 未核实

- `npm run make` 在离线环境无法完成 `SHASUMS256.txt` 校验（已用 `@electron/packager` 本地缓存验证打包）；正式打包命令待联网或 `portable-package` 验证。
- 真机人工验收清单 5 项未执行，待用户本地执行。

### 结论

首轮 6 项 CRITICAL（C1–C6）全部关闭，W1/W3/W5 已修复并有测试证据，W2/W4 维持为已记录的偏离/补充。无新增 CRITICAL。**规格一致性复查通过，可进入阶段 5 的代码审查步骤（`vr-code-review`）。**

## 审查

检查时间：2026-12-24　范围：`499e419..46cc504`（`src/`、`tests/`，修复提交 `6d50607` 为主）
检查方式：全新上下文子 agent（`vr-code-review`，会话 `ses_d5751a142ffe0aTP3qpZDX2XJf`）只读审查，按 `git diff 499e419..HEAD -- src tests` 逐项核对正确性、并发/竞态、错误处理、路径安全与测试质量。

| 编号 | 级别 | 位置 | 问题 | 处置 |
|---|---|---|---|---|
| R1 | CRITICAL | `src/main/task-orchestration.ts:411-418`、`src/main/ipc.ts:262-265` | `cancelStage` 在检查 `activeRuns` 前先 `taskOrRootUnavailable`（读盘）；根目录暂时不可读时，本进程正在跑的任务收到 `ROOT_UNAVAILABLE` 无法取消，job 继续跑到成功并提交。`tasks:cancelStage` 进编排前还做 `listTasks`，根目录不可读直接返回 `ROOT_UNAVAILABLE`，取消根本到不了编排层 | 修复：`cancelStage` 先看 `activeRuns`，有活动运行不读盘直接取消并等 `settled`，返回 task 缺失时再判 `isRootUnavailable()`；`ipc.ts` 的 `tasks:cancelStage` 在有活动运行时不因 `listTasks` 失败短路（改为调用编排层统一处理，或编排层先取消再查根目录）。见下「审查修复」 |
| R2 | WARNING | `src/main/task-orchestration.ts:455` | 无活动 run 时 `cancelStage` 先 `inspectTaskLock` 再 `normalizeOrphanLock`（内部再 `inspectTaskLock`），两次之间竞态：另一进程刚创建活锁会被第二次当 orphan 删掉；写一半的锁被当 `corrupt` 删除，违背 D1「完整且 ownerPid 存活的锁永不删除」 | 修复：去掉重复检查，直接用 `normalizeOrphanLock` 的 `occupied` 返回 `STAGE_BUSY`；`inspectTaskLock` 的 `corrupt` 需二次读取确认（稳定后再当无主），`task-lock.ts` 补测试 |
| R3 | WARNING | `src/main/task-orchestration.ts:450-455` | `cancelStage` 不经过 `acquireLane`，无锁下修改 `task.json`/`task.lock`，可与 `deleteVideo`/`retryStage`/`continueTask` 并发（丢更新）；`ipc.ts` 的 `cancelStage`/`deleteVideo` 先 `listTasks` 预检再编排层自己查，根目录消失时返回码不一致 | 修复：无活动 run 的 `cancelStage`（仅归一化分支）走 `acquireLane` 或与 `deleteVideo` 同路径；有活动 run 的取消不取 lane（chain 占用 lane），取消操作本身不再做 `normalizeOrphanLock`（运行中的 job 结算会走正常释放）。IPC 的 `listTasks` 预检在 `cancelStage` 中删除/仅无活动运行时执行 |
| R4 | WARNING | `src/main/task-orchestration.ts:441-445` | `cancelStage` 的 `getTask` 在 `try` 外调用，根目录失联时可能 reject 逃逸；`null as unknown as TaskRecord` 类型谎报 | 修复：try/catch 包裹，缺失时判 `isRootUnavailable()` 返回 `ROOT_UNAVAILABLE`/`TASK_NOT_FOUND`，去掉 `null` 断言 |
| R5 | WARNING | `src/main/task-orchestration.ts:488-492` | `deleteVideo` 在 `normalized.normalized === false` 时仍用旧 `task` 对象，可能覆盖其他路径的修改；`normalizeOrphanLock` 先删锁后写盘失败时状态不一致 | 修复：`deleteVideo` 统一用读回的 `fresh = getTask ?? task`；`normalizeOrphanLock` 确认「先写盘成功再删锁」的现有顺序（核对实现，若先删锁后写盘则调整） |
| R6 | WARNING | `src/main/ipc.ts:262-265` | 新通道 `TASK_NOT_FOUND` 缺 `message`；`tasks:create` 的 `INVALID_SOURCE` 既有行为缺 `message`（契约一致性提醒） | 确认 spec：`task-recovery` 对 `TASK_NOT_FOUND` 未要求 `message`，不强制；记入 `knowledge.md`（阶段 7） |
| R7 | WARNING | `tests/integration/task-recovery-flow.test.ts:732-766` | 过时注释（「running + live lock → STAGE_BUSY」已由 `occupied` 覆盖）；`if (foreignPid !== process.pid)` 分支可能跳过断言 | 修复：更新注释；改为断言守卫（`expect(foreignPid).not.toBe(process.pid)`）保证断言始终执行 |
| R8 | WARNING | `tests/integration/task-recovery-flow.test.ts:756-765` | 还原段未恢复 `startedAt/finishedAt/code/message` 的深层状态；无 `cancelStage` 孤儿锁（无 running）→ `STAGE_NOT_RUNNING` 且锁被删的测试 | 修复：补 `cancelStage` 孤儿锁测试；还原改为整体读回原始快照 |
| R9 | WARNING | `tests/integration/ipc-security.test.ts:421-434` | W1 断言间接比较、冗余 `length > 0`；C5 的 `ROOT_UNAVAILABLE` 未断言 `message` 文案 | 修复：直接断言 `(settingsResult as {message}).message === (listResult as {message}).message`；C5 补 `message` 断言 |

| 编号 | 级别 | 位置 | 问题 | 处置 |
|---|---|---|---|---|
| S1 | SUGGESTION | `task-orchestration.ts:411-418, 472-475` | `taskOrRootUnavailable` 三种状态调用方重复判断；四处 `getTask`+`listTasks` 复查逻辑重复 | 可延后（阶段 4 简化时处理） |
| S2 | SUGGESTION | `task-orchestration.ts:445` | `null as unknown as TaskRecord` 类型谎报 | 随 R4 一并去掉 |
| S3 | SUGGESTION | `src/renderer/task-panel.ts:360-366` | `running` 的 `结束 —` 与 `stage-started-*` 两套 testid/文案 | 可延后 |
| S4 | SUGGESTION | `tests/unit/renderer-task-panel.test.ts` | C6 用例未断言 `stage-time-environment`；删除失败用例未断言完整 `DELETE_FAILED: ...` 文案 | 随 R7–R9 补一条精确断言 |
| S5 | SUGGESTION | `src/pipeline/settings-store.ts:314` | `getDownloadError('ROOT_UNAVAILABLE')!.message` 非空断言 | 可加 `??` 兜底（低优先） |

**审查结论**：1 项 CRITICAL（R1）需回阶段 4 修复；WARNING R2–R5、R7–R9 建议同行修复；R6 与 S1–S5 记录/延后。审查修复完成后重跑相关测试并记录。

### 审查修复（2026-12-24，提交见下）

- **R1 已修复**：`task-orchestration.ts` `cancelStage` 先查 `activeRuns`，有未取消的活动运行时直接取消并等 `settled`，之后才尝试读 task（`try/catch`），缺失时 `isRootUnavailable()` → `ROOT_UNAVAILABLE` 否则 `TASK_NOT_FOUND`；不再返回 `null`。`ipc.ts` 的 `tasks:cancelStage` 删除 `listTasks` 前置检查，交给编排层；`tasks:deleteVideo` 也删去重复 `listTasks` 预检。测试：`task-recovery-flow.test.ts`「cancels a live run without reading the task root even when the root is unavailable (R1)」（活动运行已 `cancelled=true`，返回 `ROOT_UNAVAILABLE` 而非被根目录短路）。
- **R2 已修复**：`cancelStage` 无活动运行路径改用 `acquireLane` + `normalizeOrphanLock`（去掉重复 `inspectTaskLock`）；`task-lock.ts` `inspectTaskLock` 读 `corrupt` 时等待 10ms 二次读取，二次读取完整则按 `occupied`/`orphan` 判定（写一半的锁不被误删）。测试：`task-lock.test.ts`「re-reads a corrupt lock once so a lock completed by a concurrent writer is not deleted (R2)」。
- **R3 已修复**：无活动运行的 `cancelStage` 归一化走 `acquireLane`（与 `deleteVideo` 同单飞）；有活动运行的取消不取 lane（chain 占用）；活动运行路径不做 `normalizeOrphanLock`（正常结算释放锁）。
- **R4 已修复**：取消后 `getTask` 包 `try/catch`，缺失时按根目录失联返回 `ROOT_UNAVAILABLE`/`TASK_NOT_FOUND`，去掉 `null as unknown as TaskRecord`。
- **R5 已修复**：`deleteVideo` 归一化后始终尝试重读 `getTask`（`try/catch` 回退），与状态写盘顺序（先写盘后删锁）核对一致。
- **R6**：spec 对 `TASK_NOT_FOUND` 未要求 `message`，维持现状，记入 `knowledge.md`（阶段 7）。
- **R7 已修复**：`task-recovery-flow.test.ts` 更新注释，`expect(foreignPid).not.toBe(process.pid)` 守卫替代条件分支。
- **R8 已修复**：还原改为整体写回 `original` 快照；新增「normalizes an orphan-lock-only task on cancelStage and removes the lock before STAGE_NOT_RUNNING (R8)」。
- **R9 已修复**：`ipc-security.test.ts` 直接断言 `settings:get` 与 `tasks:list` 的 `message` 相等并删除冗余断言；C5 用例对 `ROOT_UNAVAILABLE` 补 `message` 断言。
- **S4 已补**：`renderer-task-panel.test.ts` 断言 `DELETE_FAILED: 删除视频文件失败。` 全文与 `stage-time-environment` 为 `开始 2026-12-24T01:00:00.000Z`。
- **S1/S2/S3/S5**：延后（S2 已随 R4 去掉 `null` 断言；S5 未改）。

验证：`npx vitest run tests/unit/task-lock.test.ts tests/integration/task-recovery-flow.test.ts tests/integration/ipc-security.test.ts tests/integration/task-store.test.ts` 61/61 通过；全量 `npm test -- --maxWorkers=4` 337/337 通过（28 文件）；`npm run typecheck` 退 0；`npm run lint` 退 0。审查剩余：WARNING R6 与 SUGGESTION S1/S3/S5 延后；无 CRITICAL。**代码审查通过。**

## 完成前验证

检查时间：2026-12-24　提交范围：`1f98bed..HEAD`（含 `d69f228`），工作区 HEAD 为 `d69f228`。

| 检查 | 命令 | 结果 |
|---|---|---|
| 全量测试 | `npm test -- --maxWorkers=4`（2026-12-24 23:44） | 28 文件 337/337 通过（278 基线 + 59 新测试） |
| 类型检查 | `npm run typecheck` | 退出 0 |
| Lint | `npm run lint` | 退出 0 |
| 提交信息 | `sh tools/check-commit-msg.sh --range 1f98bed..HEAD` | 退出 0（无输出） |
| 管理文件清单 | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | `All managed files match the manifest.` 退出 0 |
| 构建打包 | `npm run make` | 离线环境 `SHASUMS256.txt` 下载失败；已用 `@electron/packager` 本地缓存 zip 验证 asar 打包成功（见「偏离」节） |

未关闭项：真机人工验收清单（见上）待用户在本地执行；R6 与 S1/S3/S5 延后（R6 记入阶段 7 `knowledge.md`）；W2/W4 为已记录偏离。无 CRITICAL、无失败测试。**阶段 5 完成前验证通过。**

## 交付

变更说明（写给使用者）：

- 任务列表与详情显示七阶段时间线（中文状态、attempt、起止时间、错误码/消息/重试动作），支持"取消阶段"（运行中才显示）与"删除视频"（`material` 成功后显示），删除后显示"视频已删除"。
- 崩溃或强制退出后残留的 `task.lock` 与 `running` 阶段在启动或显式恢复入口自动归一化为 `failed`/`INTERRUPTED` 并清理无主锁，不自动续跑；正在被其他进程占用的任务返回 `STAGE_BUSY` 且不被改动。
- 从失败阶段继续或重试前，对前驱 `current` 产物按存在性、大小与 SHA-256 校验；被篡改或缺失时重置该阶段与下游为 `pending` 并返回 `ARTIFACTS_INVALID`（消息列出失效路径），不取锁、不启动 job。
- "取消阶段"终止外部下载器或 `utilityProcess`，阶段以 `DOWNLOAD_CANCELLED` 结束，当前 attempt 残留文件登记为 `partial`，不进入字幕与任务包，清理 `package-next-*`，释放锁后可重试。
- "删除视频"只删除当前 attempt 的 `paths.video`（必须位于 `source/<当前 attempt>/`），置 `paths.video=null` 并将视频产物标为 `deleted`，保留字幕、元数据、任务包、结果与笔记。
- 任务根目录被删除或不可读时，`tasks:list`/`tasks:get`/`tasks:create`/`tasks:retry`/`tasks:cancelStage`/`tasks:deleteVideo` 与结果通道统一返回 `ROOT_UNAVAILABLE` 稳定文案，不抛错、不新建目录；界面显示带"重新选择任务根目录"入口的恢复态并保留已加载列表；启动跳过归一化不崩溃。
- 对使用的影响：只有本地渲染器能调用取消与删除（preload 白名单 `cancelStage`/`deleteVideo`，`INVALID_TASK_ID` 拒绝非法 taskId）；多开应用时第二个实例不建窗、不注册 IPC、不写任务文件。
- 升级注意：`task.json` 仍为 schemaVersion 1；新增错误码 `STAGE_BUSY`/`STAGE_NOT_RUNNING`/`ARTIFACTS_INVALID`/`MATERIAL_NOT_READY`/`DELETE_FAILED`/`INTERRUPTED`/`LOCK_WRITE_FAILED`/`ROOT_UNAVAILABLE`/`INVALID_TASK_ID`；`TaskArtifact.lifecycle` 增加 `deleted`/`partial`；`TaskStageView` 增加可选 `attempt`，`TaskDetail.paths` 增加可选 `video`。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 阶段 5 规格一致性 | 已完成（两轮） | 第 1 轮 6 CRITICAL（C1–C6）修复提交 `6d50607`；第 2 轮复查 0 CRITICAL，通过（`b007693`） |
| 阶段 5 代码审查 | 已完成 | 1 CRITICAL（R1）+ 7 WARNING（R2–R8），修复提交 `d69f228`；R6 与 S1/S3/S5 延后 |
| 阶段 5 完成前验证 | 已完成 | 全量 337/337、lint/typecheck 退 0、`check-commit-msg --range 1f98bed..HEAD` 退 0、`manifest.mjs verify` 通过（`74d53de`、`d129cd2`） |
| 正式规格已同步 | 已完成（阶段 6） | 新建 `.viberigor/specs/task-recovery/spec.md`（8 条新增需求/27 场景）；合并 `.viberigor/specs/bili23-download/spec.md`（1 条修改，新增 3 场景）、`.viberigor/specs/local-task-workspace/spec.md`（3 条修改，新增 5 场景）、`.viberigor/specs/application-settings/spec.md`（1 条修改，新增 1 场景）、`.viberigor/specs/desktop-app-shell/spec.md`（1 条修改，新增 2 场景）；自检：无 delta 标题、每条需求含 SHALL/MUST 与场景、无同名需求 |
| 推送 / PR / 合并 / 发布 | 未做 | 用户要求：推送、开 PR、合并、发布每一步需当次明确同意；当前仅本地提交 |
| 范围外问题 | 无新增 | 既有已知遗留（`bili23 3.0.0` 本地 WBI key 限制、`--subtitle srt` 附件占位）不属于本变更范围，记录见各变更 verification |
