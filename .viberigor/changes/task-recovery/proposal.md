# Proposal

## Why

前五个变更交付后，任务可以创建、下载、生成任务包并完成结果校验，但应用还缺少故障恢复能力：任务目录没有 `task.lock` 单写者保护，崩溃后停在 `running` 的记录只在启动时被标记 `INTERRUPTED` 却不会校验锁与产物、不能取消运行中的阶段、不能删除已下载视频、也不会在复用成功产物前核对 SHA-256 或处理任务根目录失联。PRD 的 R4（部分：复用成功产物）、R10（任务状态可复盘、从失败阶段继续）、R11（失败可重试与部分产物可见）、R12（部分：凭据隔离与本地数据边界）尚未完整落地。

本变更交付 `roadmap.md` 第 6 个变更 `task-recovery`：任务列表与阶段时间线、应用单实例确认、`task.lock` 原子获取与无主锁归一化、崩溃后从失败阶段继续、取消当前阶段、删除视频、产物 SHA-256 校验复用与任务根目录失联处理。

## Classification

- **Type**: feature
- **Level**: L3（复杂度 C3：新增任务锁模块与 `task.lock` 形状、取消/删除/恢复编排路径、产物哈希校验复用与根目录失联状态，涉及 `TaskOrchestration` 核心状态机、`TaskStore`、IPC、preload、renderer 阶段时间线与单实例生命周期；风险 R3：写 `task.lock`、`task.json`、删除用户任务目录内当前 attempt 媒体文件，涉及并发写保护、文件删除边界与崩溃恢复语义）

## What Changes

- 应用单实例：主进程在 `app` ready 前调用 `app.requestSingleInstanceLock()`；已有实例时聚焦已有窗口并退出第二实例（`window.ts` 已有基础实现，本变更补齐第二实例聚焦主窗口与退出行为的验证）。
- 任务锁模块：在任务根目录实现 `task.lock` 原子创建（`{schemaVersion:1, taskId, ownerPid, stage, attemptId, startedAt}`）、占用判定与释放；只有 `taskId` 不匹配、`ownerPid` 不存活或锁 JSON 损坏才视为无主；存活且匹配时返回 `STAGE_BUSY`，不因启动时间删除。
- 无主锁归一化：应用启动与显式恢复任务时读取 `task.lock`；对应 `running` 阶段先改为 `failed`、机器码 `INTERRUPTED`，再删除锁；锁存在但 `task.json` 无同 ID 的 `running` 阶段时只删除锁；`needs_user` 与已保存用户结果不属于中断。
- 取消当前阶段：新增 `tasks:cancelStage(taskId)`，取消当前运行中的外部下载器或 `utilityProcess` 阶段，阶段记 `failed`、机器码 `DOWNLOAD_CANCELLED`（需要时 `INTERRUPTED` 语义），当前 attempt 在 `task.json.artifacts` 中标 `partial`，不进入字幕和任务包，已有成功 attempt 继续有效；无运行中阶段返回稳定错误。
- 删除视频：新增 `tasks:deleteVideo(taskId)`，任务编排确认 `material` 已成功且无运行锁后，删除当前 attempt 的媒体文件，更新 `paths.video=null`，保留 `material=succeeded` 与字幕/任务包/最终笔记状态；不删除字幕、任务包、用户结果或笔记；有运行锁或 `material` 未成功时拒绝。
- 产物哈希校验复用：从失败阶段继续或重试时，对已成功阶段 `artifacts` 中每个声明产物核对路径存在且 SHA-256 相符；相符产物复用，不相符/缺失的产物视为失效并要求重跑对应阶段；不把部分产物显示为已完成。
- 根目录失联处理：任务根目录不存在或不可读时，`tasks:list`/`tasks:get` 与界面返回 `root_unavailable` 恢复态而不是抛错，提示用户重新选择任务根目录；不移动或破坏已有任务记录。
- 阶段时间线：任务详情展示 7 个阶段的状态、开始/结束时间、当前尝试编号、错误码与可执行动作、产物哈希校验结果与“从失败阶段继续/取消阶段/删除视频/重试”入口。
- 扩展 `preload` 白名单与 IPC origin 校验：`tasks:cancelStage`、`tasks:deleteVideo` 只接受本地 renderer，`tasks:list`/`tasks:get`/`tasks:retry` 的根目录失联返回形状保持稳定；远端站点 WebContents 不获得任何任务通道。

## Existing Behavior To Preserve

- `task.json` schemaVersion 1、7 阶段与 `result.status` 四值不变；未知字段透传，更新仍走临时文件 + rename 原子写入，编排仍是唯一 `task.json` 写者。
- 五阶段自动链、同步单飞、attempt 隔离（重试 `material` 新建 attempt 目录）、产物差集与 SHA-256 清单、`package` 唯一提交点、证据版本回退、`result` 阶段从不设 `running`、Cookie 边界与 IPC origin 校验不变。
- `running` 只表示外部下载器或 `utilityProcess` 正在执行；不自动续跑中断任务，除非用户确认继续。
- 不读取/导出 Cookie，不做网页 DOM 自动抓取、ASR、抽帧、合集批量或飞书推送；字幕/网页/用户结果只作纯文本数据。
- 现有 278 项测试全部通过，不回归。

## Acceptance Criteria

1. `npm test -- --maxWorkers=4`、`npm run lint`、`npm run typecheck`、`npm run make` 全部退 0；现有 278 项基线不回归。
2. 主进程启动只允许一个实例持有锁；第二实例启动时聚焦已有窗口并退出，不创建新窗口、不写任务。
3. `task.lock` 原子创建并写入 `taskId`、`ownerPid`、`stage`、`attemptId`、`startedAt`；存活且匹配的锁阻止同一任务并发执行并返回 `STAGE_BUSY`；释放锁后允许下一次执行。
4. 无主锁条件仅限 `taskId` 不匹配、`ownerPid` 不存活或锁 JSON 损坏；存活且匹配的锁不因启动时间不同被删除。
5. 应用启动与显式恢复任务时，无主锁对应的 `running` 阶段归一化为 `failed`/`INTERRUPTED` 后删除锁；无同 ID `running` 阶段时只删锁；`needs_user` 与已保存结果不被改写；启动不自动续跑中断任务。
6. `tasks:cancelStage(taskId)` 取消当前运行中的阶段：阶段记 `failed`/`DOWNLOAD_CANCELLED`，当前 attempt 产物标 `partial`，不进入字幕和任务包，已有成功 attempt 仍有效；无运行中阶段返回稳定错误码。
7. `tasks:deleteVideo(taskId)` 仅在 `material=succeeded` 且无运行锁时删除当前 attempt 媒体文件并把 `paths.video` 置空，返回最新 `TaskState`；保留 `material=succeeded` 与后续阶段状态；有运行锁或 `material` 未成功时返回稳定错误码且不删文件。
8. 从失败阶段继续或重试时，已成功阶段 `artifacts` 逐项核对存在性与 SHA-256；全部相符才复用，任一缺失或哈希不符则要求重跑该阶段，不把失效产物当作已完成。
9. 任务根目录不存在或不可读时，`tasks:list`/`tasks:get` 与界面返回 `root_unavailable` 恢复态，提示重新选择任务根目录，不抛出未处理异常、不删除已有任务记录。
10. 任务详情显示阶段时间线（状态、开始/结束时间、尝试编号、错误码、重试动作、产物校验状态）及继续/取消/删除视频入口。
11. 两条新 IPC 通道经 origin 校验只接受本地 renderer，参数非字符串或未知任务返回稳定错误且不写文件。
12. 单元与集成测试覆盖锁获取/占用/无主判定/释放、中断归一化、取消、删除视频、哈希校验复用、根目录失联、单实例与 IPC 边界；真机人工验收清单写入 `verification.md`。

## Capabilities

### New Capabilities

- `task-recovery`: 任务锁、无主锁归一化、取消阶段、删除视频、产物哈希校验复用与根目录失联恢复态。

### Modified Capabilities

- `bili23-download`: `Stage failures are visible, bounded, and retryable in session`（取消运行中阶段映射 `DOWNLOAD_CANCELLED` 与 `partial`；失败阶段继续前校验产物哈希；崩溃后 `INTERRUPTED` 归一化与锁配合）。
- `local-task-workspace`: `Task list is persisted and ordered`（任务根目录失联 `root_unavailable` 恢复态；阶段时间线字段；`paths.video=null` 与 `material=succeeded` 保留语义）。
- `desktop-app-shell`: 应用单实例行为（已有基础实现需核对第二实例聚焦与退出）。
- `application-settings`: 任务根目录失联时的读取结果与界面恢复态。

## Source

- **Document**: `prd.md` R4/R10/R11/R12、`architecture.md`「任务锁与中断恢复」「数据流：断点恢复/删除视频」「IPC：本地界面到主进程」、`roadmap.md` 第 6 项、`domain-model.md` 任务阶段与产物清单。
- **Date or version**: 2026-12-24；依据当前已确认的 PRD、架构与 roadmap 版本。

## Impact

- 新增 `src/main/task-lock.ts`（或 `src/pipeline/task-lock.ts`）、`tests/unit/task-lock.test.ts`；扩展 `src/main/task-orchestration.ts`（`cancelStage`、`deleteVideo`、`normalizeOrphans`、产物校验复用）、`src/main/ipc.ts`（两条通道与根目录失联处理）、`src/preload/index.ts`、`src/renderer/task-panel.ts`（阶段时间线与操作入口）、`src/main/window.ts`（如单实例细节需补）；新增或扩展 `tests/integration/task-recovery-flow.test.ts`、`tests/integration/ipc-security.test.ts`、`tests/unit/renderer-task-panel.test.ts`。
- 下游 `portable-package` 依赖本变更的恢复态与删除视频语义；`task.json` 沿用 schemaVersion 1，不新增必填字段。
