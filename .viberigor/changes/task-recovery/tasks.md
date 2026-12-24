# Tasks

进度只认 `[x]`。每个任务一轮："先写会失败的测试 → 实现 → 运行 Verify → 记录 → 打勾 → 提交"。L3 检查点：CP1（任务组 1 结束，锁模块、错误码与编排恢复）、CP2（任务组 2 结束，IPC、preload 与渲染器时间线）。到达时记录代码恢复点；用户已授权“完成全部、推荐优先”，按推荐自动推进，记录后继续。

## 1. 锁模块、错误码与编排恢复（CP1）

- [ ] 1.1 恢复错误码表与 `TaskArtifact.lifecycle` 扩展
  - Files: `src/shared/download-contracts.ts`、`src/shared/task-schema.ts`、`tests/unit/recovery-contracts.test.ts`
  - Steps: 先写失败测试（`STAGE_NOT_RUNNING`/`LOCK_WRITE_FAILED`/`MATERIAL_NOT_READY`/`DELETE_FAILED`/`ARTIFACTS_INVALID`/`ROOT_UNAVAILABLE` 六码均存在、`needsUser:false`、`code`/`message`/`retryAction` 非空不含绝对路径；`TaskArtifact.lifecycle` 类型接受 `'deleted'`；`getDownloadError('ROOT_UNAVAILABLE')` 文案为稳定文案）→ 实现 → 运行 `npm test -- recovery-contracts`
  - Verify: `npm test -- recovery-contracts` 全通过；`npm run typecheck` 退 0

- [ ] 1.2 任务锁模块 `task-lock.ts`
  - Files: `src/main/task-lock.ts`、`tests/unit/task-lock.test.ts`
  - Steps: 先写失败测试（`ensureTaskLock` 以 `wx` 单步写 `task.lock` 形状 `{schemaVersion:1,taskId,ownerPid,stage,attemptId,startedAt}`；`EEXIST` 且 `taskId` 匹配、`ownerPid` 存活非本进程持有时返回 `occupied` 不删；`taskId` 不匹配、`ownerPid` 不存活、损坏 JSON、非对象/`schemaVersion!==1`、同 PID 不在 `held` 表均判 `orphan` 并删后 `wx` 重试；写盘失败返回 `LOCK_WRITE_FAILED`；`releaseOwnedLock` 仅当磁盘锁四字段与快照完全一致才删，不一致不删并返回 false；`isProcessAlive` 用 `process.kill(pid,0)`，`EPERM` 视为存活）→ 实现 → 运行 `npm test -- task-lock`
  - Verify: `npm test -- task-lock` 全通过；`npm run typecheck` 退 0
  - Depends on: 1.1

- [ ] 1.3 编排：`initialize` 无主锁归一化、取锁/释放、`cancelStage` 与 `deleteVideo`
  - Files: `src/main/task-orchestration.ts`、`src/main/index.ts`、`tests/integration/task-recovery-flow.test.ts`
  - Steps: 先写失败测试（`initialize` 对 `occupied` 跳过不改、`orphan` 有 `running` 先改 `failed`/`INTERRUPTED` 再删锁、无 `running` 只删锁、无锁 `running` 仍归一化不自动续跑、`needs_user` 与结果不动；`retryStage`/`continueTask` 在 lane 内先 `normalizeOrphanLock`、`occupied → STAGE_BUSY`；`markRunning` 先取锁再写 `running`，`runStageJob` `finally` 释放锁覆盖成功/失败/取消/`WORKER_CRASHED`/`commitPackage` 失败，失败后 `task.lock` 不残留且重试不被 `STAGE_BUSY` 阻挡；`cancelStage` 覆盖运行中（`DOWNLOAD_CANCELLED`、`material` 已写文件登记 `partial`、chain 停止、锁释放、`package-next-*` 清理）、`runJob` 前窗口期、成功已写盘后 `STAGE_NOT_RUNNING`、无运行阶段 `STAGE_NOT_RUNNING`；`deleteVideo` 删除当前 attempt 视频、`paths.video=null`、`video` artifact `deleted`、`material` 与下游保持不变、`material` 未成功 `MATERIAL_NOT_READY`、运行中 `STAGE_BUSY`、越界路径 `DELETE_FAILED`；删除后重试 `package` 不被视为 `material` 失效；`deps.runJob` 第二参数 `controls.onCancelReady` 可取消与 3s 超时结算共享 `settled`）→ 实现（`main/index.ts` 的 `runJob` 注册 `() => child.kill()`）→ 运行 `npm test -- task-recovery-flow task-orchestration`
  - Verify: `npm test -- task-recovery-flow task-orchestration` 全通过；`npm run typecheck` 退 0；`npm run lint` 对改动文件退 0
  - Depends on: 1.2

- [ ] 1.4 `TaskStore` 根目录失联 `RootUnavailableError` 与 IPC 根目录守卫
  - Files: `src/pipeline/task-store.ts`、`src/main/ipc.ts`、`tests/integration/task-store.test.ts`、`tests/integration/ipc-security.test.ts`
  - Steps: 先写失败测试（`listTasks` 根目录不存在/被删除抛 `RootUnavailableError`（`code='ROOT_UNAVAILABLE'`），根目录存在时行为不变；`createTask` 仍返回原异常文案的 `{ok:false,code:'ROOT_UNAVAILABLE'}`；IPC `tasks:list`/`tasks:get`/`tasks:retry`/`tasks:cancelStage`/`tasks:deleteVideo`/`results:*` 根目录失联返回 `{ok:false, code:'ROOT_UNAVAILABLE', message: 稳定文案}` 不抛错、不建目录；`tasks:create` 失联文案统一；`tasks:cancelStage`/`tasks:deleteVideo` 经 `trusted` 与 `TASK_ID_PATTERN` 校验，远端 `UNTRUSTED_SENDER`、非法 `taskId` 返回 `INVALID_TASK_ID`；`initialize` 捕获根目录失联跳过）→ 实现（`withRootGuard` 包装、`ROOT_UNAVAILABLE` 文案统一、`tasks:create` 文案覆盖）→ 运行 `npm test -- task-store ipc-security task-recovery-flow`
  - Verify: `npm test -- task-store ipc-security task-recovery-flow` 全通过；`npm run typecheck` 退 0
  - Depends on: 1.3

- [ ] 1.5 编排：前驱产物 SHA-256 校验复用（`ARTIFACTS_INVALID`）
  - Files: `src/main/task-orchestration.ts`、`tests/integration/task-recovery-flow.test.ts`
  - Steps: 先写失败测试（`continueTask`/`retryStage` 在取锁前校验所有前驱 `succeeded` 阶段：`material` 查 `current` 的 `video`/`metadata`（`paths.video===null` 跳过）、`subtitle` 查 `current` 的 `subtitle`、`package` 用 `verifyPackage`；存在/大小/流式 SHA-256 任一不符则重置最早失效阶段及下游为 `pending`、清错误时间、旧 `current` artifact 标 `superseded`、先写盘再返回 `{ok:false, code:'ARTIFACTS_INVALID', message}` 含失效路径，未取锁未写 `running` 未启动 job；全相符则正常进入；校验通过不登记 `partial`）→ 实现 → 运行 `npm test -- task-recovery-flow result-validation-flow`
  - Verify: `npm test -- task-recovery-flow result-validation-flow` 全通过；`npm run typecheck` 退 0
  - Depends on: 1.4

## 2. IPC 白名单、渲染器时间线与回归（CP2）

- [ ] 2.1 preload 白名单与 `tasks:cancelStage`/`tasks:deleteVideo` 通道
  - Files: `src/preload/index.ts`、`tests/integration/ipc-security.test.ts`
  - Steps: 先写失败测试（精确通道清单与方法名断言更新；`cancelStage`/`deleteVideo` 仅本地 origin；成功返回 `{ok:true, task}`；非法 `taskId` 与非字符串返回 `INVALID_TASK_ID` 且不改文件；预加载 API 暴露这两个方法且远端视图不获得）→ 实现 → 运行 `npm test -- ipc-security`
  - Verify: `npm test -- ipc-security` 全通过；`npm run typecheck` 退 0
  - Depends on: 1.5

- [ ] 2.2 任务详情阶段时间线、取消/删除视频按钮与根目录恢复态
  - Files: `src/renderer/task-panel.ts`、`src/renderer/app.ts`、`tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败测试（`TaskApi` 新增 `cancelStage`/`deleteVideo`，`listTasks` 宽松联合类型 `{tasks,skipped} | {ok:false, code}` 且既有 `renderer-browser-panel` mock 兼容；每阶段显示中文状态标签、`#attempt`、开始/结束时间、错误码、消息、`retryAction`；`failed`/`pending` 显示继续/重试、`running` 显示取消、`material=succeeded` 且无运行阶段显示删除视频、删除后显示“视频已删除”；`ARTIFACTS_INVALID`/`STAGE_NOT_RUNNING` 错误码与消息可见并刷新详情；`listTasks` 返回 `{ok:false, code:'ROOT_UNAVAILABLE'}` 与既有 reject 路径都显示“任务根目录不可用”并保留已加载列表与选择入口，不清空列表；`withBrowserApi`/`panelApi` mock 自动补新方法）→ 实现 → 运行 `npm test -- renderer-task-panel renderer-browser-panel`
  - Verify: `npm test -- renderer-task-panel renderer-browser-panel` 全通过；`npm run typecheck` 退 0
  - Depends on: 2.1

- [ ] 2.3 单实例子 agent 测试、外部边界守卫与全量回归清单
  - Files: `tests/unit/window-security.test.ts`、`tests/integration/external-boundary.test.ts`、`.viberigor/changes/task-recovery/verification.md`
  - Steps: 先写失败测试（单实例：锁失败不执行 `onShellReady`/不建窗；`second-instance` 恢复最小化并聚焦，窗口缺失不抛错；外部边界：新增 `src/main/task-lock.ts` 不导入 `node:child_process`、不读 Cookie、恢复模块不执行字幕/笔记内容）→ 更新守卫列表 → 运行全量 `npm test -- --maxWorkers=4`、`npm run lint`、`npm run typecheck`、`npm run make`；填写 AC1–AC12 逐条证据、真机人工验收清单（取消下载无残留 `bili23.exe`、根目录失联界面恢复态、删除视频后字幕/任务包保留、崩溃重启无主锁归一化）与未覆盖范围；核对任务起点提交号
  - Verify: 以上命令全部退 0；278 项既有测试不回归；`verification.md` 逐条给出 AC 证据与未覆盖范围
  - Depends on: 2.2
