# Proposal

## Why

失败任务 `BV1Ugtb6KEsf-p1` 暴露出两个问题：

1. **错误码语义混用**：素材目录里根本没有 `.srt`（零候选）和"有候选但语言全不匹配"两种失败都用 `SUBTITLE_NO_AVAILABLE`，重试指引是"放入 .srt **或** 选择字幕语言"。零候选时选语言毫无意义，用户会浪费时间。
2. **UI 重复渲染**：任务详情里同一句重试指引被渲染两次——通用 `retryAction` 渲染（`task-panel.ts` L3233-3239）和字幕块里的硬编码同句（L3284-3289），硬编码文案与错误表文案将来一改就漂移。

不做的话：零候选的失败任务继续引导用户去点一个无效的语言选择器，且失败面板上同一句话显示两遍。

## Classification

- **Type**: bug
- **Level**: L2（C=3：一个错误表项、一处失败分支、一处 UI 分派、4 个测试文件；R=3：仅本地渲染与错误码文案，不触碰任务数据、包生成与既有成功链路）

## What Changes

1. `evidence-contracts.ts` 错误表新增 `SUBTITLE_NO_TRACKS`（`needsUser: true`）：message「该视频未提供字幕（素材目录中没有字幕文件）。」retryAction「请手工将该视频的字幕 .srt 文件放入素材目录后重试；MVP 不执行 ASR 转写。」
2. `subtitle-processor.ts` 零候选分支（`selectSubtitle` L340）改用 `SUBTITLE_NO_TRACKS`；语言不匹配分支（L363）保持 `SUBTITLE_NO_AVAILABLE`。
3. 任务详情字幕失败块按 code 分派：
   - `SUBTITLE_NO_AVAILABLE`：保留语言选择器 + "选择语言后重试"，**删除** L3284-3289 的硬编码重复指引（指引只由通用 retryAction 渲染一次）。
   - `SUBTITLE_NO_TRACKS`：**不渲染**语言选择器，改渲染该任务素材目录的绝对路径（任务根路径 + taskId + `paths.source`），指引只渲染一次。
4. `TaskDetail.paths` 类型补 `source?: string | null`（主端 `task.json` 已有该字段，无主端改动）。
5. 测试同步：`subtitle-processor` 零候选断言改新码、`stage-worker` 零候选断言改新码、`evidence-contracts` 错误码清单加新码、renderer 保留 NO_AVAILABLE 用例并新增 NO_TRACKS 用例。

## Existing Behavior To Preserve

- 语言不匹配场景仍失败于 `SUBTITLE_NO_AVAILABLE`，UI 仍提供语言选择器与"选择语言后重试"（规格 `subtitle-evidence-package` Scenario「Language selection retries the subtitle stage」「Subtitle missing shows language selection and manual placement guidance」）。
- 下游守卫 `stage-worker.ts` L415 保持 `SUBTITLE_NO_AVAILABLE` 不变——两种失败场景都会经过该分支，行为不受影响。
- 所有错误文案仍满足"固定字符串、不含裸文件系统异常文本与本地绝对路径"约束（`evidence-contracts.test.ts` 的 `[A-Z]:\\|\\\\` 断言对新码同样生效）。
- 规格约束「MVP 不执行 ASR 转写」在两种失败文案中均保持明确。

## Acceptance Criteria

1. 零候选失败任务：阶段显示 `SUBTITLE_NO_TRACKS`、指引文案只出现一次、无语言下拉、显示素材目录绝对路径。
2. 向该素材目录放入 `.srt` 后重试通过字幕阶段并生成任务包。
3. 语言不匹配失败仍显示 `SUBTITLE_NO_AVAILABLE`，语言选择器可用，指引只出现一次。
4. `npm test`、`npm run lint`、`npm run typecheck` 全绿。
5. 正式规格同步：`subtitle-evidence-package` 中"无可用字幕"拆为两码后与实现一致。

## Capabilities

### New Capabilities

None

### Modified Capabilities

- `subtitle-evidence-package`: 修改需求「Candidate SRT discovery and subtitle selection」（零候选改用 `SUBTITLE_NO_TRACKS`、场景拆分）、修改需求「Task detail displays subtitle and package state」（按 code 分派 UI，NO_TRACKS 显示素材路径且不渲染语言选择器）

## Impact

- 直接：`src/shared/evidence-contracts.ts`、`src/pipeline/subtitle-processor.ts`、`src/renderer/task-panel.ts`、4 个单元测试文件。
- 间接：任务详情 UI 对 `needs_user` 字幕阶段的呈现；规格同步影响 `subtitle-evidence-package` 正式规格。不涉及主端 IPC 契约（`tasks:get` 已返回完整 TaskRecord）、包生成、数据迁移。
