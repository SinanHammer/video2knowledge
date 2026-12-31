# Design

## Context

- 错误码是 shared 契约：`src/shared/evidence-contracts.ts` 的 `EVIDENCE_ERROR_TABLE`（L152 起）集中定义 code/needsUser/message/retryAction，UI 通用渲染（`task-panel.ts` L3219-3239）按 stage 的 code/message/retryAction 展示，`stage-worker.ts` L415 用 `SUBTITLE_NO_AVAILABLE` 做下游守卫。
- `subtitle-processor.ts` `selectSubtitle`（L335-366）：L340 零候选、L363 语言不匹配，当前同用 `SUBTITLE_NO_AVAILABLE`。
- 任务目录布局：任务根（settings.taskRootPath）/ taskId / `source/attempt-NNN`；`task.json.paths.source = "source/attempt-NNN"`（`task-orchestration.ts` L3961 写入）。renderer 经 `api.getSettings()` 可得 `value.taskRootPath`（`settings-panel.ts` L395 同款用法，`SettingsLoadResult` 定义在 `src/shared/settings-schema.ts` L31）。
- 测试现状：`subtitle-processor.test.ts` L162-169、`stage-worker-pipeline.test.ts` L150-179、`evidence-contracts.test.ts` L86-109（固定码清单 + 路径断言）、`renderer-task-panel.test.ts` L2206-2265（NO_AVAILABLE 语言选择器用例）。
- 参照归档 `2026-12-31-settings-auto-delete-checkboxes`：UI 分派用 testid 断言，文案以 shared 错误表为唯一事实源，不在 renderer 硬编码。

## Goals / Non-Goals

**Goals:**

- 零候选与语言不匹配两个失败语义分开，指引各自正确。
- 重试指引在 UI 上只渲染一次（以错误表 retryAction 为唯一事实源）。

**Non-Goals:**

- 不做 ASR/转写（PRD：MVP 不转写）。
- 不改语言选择器的选项集、重试协议（`tasks:retry` + `subtitleLanguage`）。
- 不改动 `stage-worker.ts` L415 的守卫码。

## Impact Analysis

- **Direct changes**: `src/shared/evidence-contracts.ts`（错误表 +1 项）、`src/pipeline/subtitle-processor.ts`（L340 换码）、`src/renderer/task-panel.ts`（TaskDetail.paths 加 source、字幕失败块按 code 分派、TaskApi 加可选 `getSettings`）、4 个测试文件。
- **Upstream / downstream and interfaces**: 错误码属 shared 契约，renderer 与 stage-worker 都消费；新增码不改动既有码的语义，`stage-worker.ts` L415 守卫保持不变。`tasks:get` IPC 已返回含 `paths.source` 的完整 TaskRecord，无主端改动。
- **Existing data and state**: 不改 task.json 结构；已存在的失败任务记录中 code 字段保持旧值（历史任务不回刷，重新进入该阶段后才产生新码）。

## Decisions

- **新码命名 `SUBTITLE_NO_TRACKS`**：与既有 `SUBTITLE_*` 前缀一致，直述"没有任何字幕候选"。被放弃：`SUBTITLE_EMPTY_DIRECTORY`（暗示目录为空，实际可能是"有文件但无 .srt"）、复用旧码加文案分支（错误表结构不支持同码多文案，且 stage-worker 守卫会歧义）。
- **零候选文案去掉"或选择字幕语言"**：批准文案 message「该视频未提供字幕（素材目录中没有字幕文件）。」retryAction「请手工将该视频的字幕 .srt 文件放入素材目录后重试；MVP 不执行 ASR 转写。」被放弃：沿用旧 retryAction（会引导无效的语言选择）。
- **绝对路径由 renderer 拼装**（taskRootPath + '/' + taskId + '/' + paths.source），不在主端新增 IPC。被放弃：主端 `tasks:get` 补绝对路径字段（改动面更大，且 renderer 已可取全部所需信息）；仅显示相对路径（用户找不到位置，失去指引意义）。
- **`getSettings` 作为 TaskApi 可选方法**（`getSettings?(): Promise<SettingsLoadResult>`）：renderer 测试里 `panelApi` 可不实现，路径行做降级（拿不到根路径时不显示路径行）。被放弃：模块级直接读 preload（破坏 task-panel 的可注入测试结构）。
- **删除 L3284-3289 硬编码指引，不做兼容取舍**：指引唯一来源是错误表 retryAction 的通用渲染（L3233-3239）。被放弃：保留硬编码并去掉通用渲染（其他错误码同样依赖通用渲染，破坏面更大）。

## Compatibility

- `SUBTITLE_NO_AVAILABLE` 语义收窄为"有候选但语言不匹配"；`stage-worker.ts` L415 守卫、`tasks:retry` 语言选项协议均不变。
- 历史任务记录中已写入的 code 不迁移；UI 分派按当前 stage.code 判定，未知 code 走通用渲染，不崩。

## Regression Scope

- 字幕阶段成功链路（`subtitle-processor.test.ts` 选择优先级用例、`stage-worker-pipeline.test.ts` 成功用例）。
- renderer 通用错误渲染（`renderer-task-panel.test.ts`「shows attempt, finished time, error code, message and retryAction per stage」）。
- `evidence-contracts.test.ts` 全表断言（路径/空串/未知码）。

## Rollback

纯本地代码变更，`git revert` 本变更的提交序列即可；无数据、无外部系统需要恢复。

## Risks / Trade-offs

- 历史失败任务显示旧码、旧文案 → 不迁移历史数据，重试进入字幕阶段后自然产生新码；可接受。
- renderer 拿不到 taskRootPath 时路径行缺失 → 降级为只显示错误表指引（通用渲染已覆盖），不阻断重试。路径行是异步读取：渲染时先显示过渡文案「素材目录：正在读取…」，settings 读取成功才替换为绝对路径，失败（`!ok` 或抛错）时移除该行——过渡态与静默移除均为已接受的行为细节，不另加提示。

## Open Questions

None
