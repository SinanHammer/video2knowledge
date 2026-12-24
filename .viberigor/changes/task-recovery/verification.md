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

## 与 `design.md` 的偏离

- **`cancelStage` 等待语义（design D4 / `design.md:60`）**：设计写"不等待 job 结算即返回 `{ ok: true, task }`（阶段仍 `running`）"。实测实现为 `cancelStage` 置 `cancelled`、调用 `cancel` 后 `Promise.race([settled, timeout])`（`deps.onCancelTimeoutMs ?? 3000`）再返回 `{ ok: true, task }`；即最多等待 3 秒让 job 结算，返回时 `task.json` 已按 `DOWNLOAD_CANCELLED` 落盘、锁已释放。理由：取消后立刻释放锁与 lane 可重试，避免调用方拿到 `STAGE_BUSY`；渲染端仍通过 `loadDetail` 刷新。阶段 5 规格核对时按此实现为准，spec 场景（取消后阶段为 `failed`/`DOWNLOAD_CANCELLED`、锁释放、可重试）全部满足。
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
| AC12 `task.json` schemaVersion 1 不变、278 项既有测试不回归、恢复路径不引入外部进程/Cookie/执行字幕或笔记内容 | 通过 | 全量 `npm test -- --maxWorkers=4` 328/328（278 基线 + 50 新测试）；`task-schema.ts` 仅 `lifecycle` 联合增 `'deleted'`；`external-boundary.test.ts` 新增 `task-lock.ts` 无进程/网络/Cookie 守卫与恢复路径无 `eval`/`new Function`/`innerHTML` 守卫 |

## 真机人工验收清单（待用户在本地执行）

- [ ] 取消下载：运行 `material` 时点击"取消阶段"，阶段变为 `failed`/`DOWNLOAD_CANCELLED`，`source/attempt-NNN/` 残留文件登记为 `partial`，无残留 `bili23.exe` 进程，锁文件已删除，可 `retry`（取消超时 3 秒判定，若出现残留进程需补 `bili23-client` 信号处理并记录此处）。
- [ ] 根目录失联：应用运行中删除/重命名任务根目录，列表刷新与操作返回 `ROOT_UNAVAILABLE` 并显示恢复态，已加载任务列表保留，可通过"重新选择任务根目录"恢复。
- [ ] 删除视频：`material` 成功后点击"删除视频"，仅当前 attempt 视频被删、界面显示"视频已删除"、字幕/元数据/任务包/用户结果保留，重新生成任务包仍成功。
- [ ] 崩溃重启：任务运行中强杀应用进程（残留 `task.lock` 与 `running`），重启后阶段归一化为 `failed`/`INTERRUPTED`、锁被清理、不自动续跑、可手动重试。
- [ ] 产物篡改：手工修改字幕/视频字节后重试后段阶段，返回 `ARTIFACTS_INVALID` 并显示失效路径，失效阶段及下游重置为 `pending`，从最早失效阶段重试可恢复。

## 未覆盖范围与说明

- 真机 GUI 验收（上列清单）不在自动化测试内；`npm run make` 在无外网环境下无法通过官方 Forge 下载 `SHASUMS256.txt` 校验，已用本地缓存的 Electron zip 经 `@electron/packager` 验证打包成功（未改仓库配置）。
- `verification.md` 中记录的设计偏离（`cancelStage` 等待语义、`listTasks` 宽松联合等）由阶段 5 规格核对确认。
- 阶段 5/6/7 收尾（`vr-spec-verify`、`vr-code-review`、`vr-spec-sync`、`knowledge.md`、归档）由后续流程执行；本表仅覆盖任务组 1–2 的实现与验证。
