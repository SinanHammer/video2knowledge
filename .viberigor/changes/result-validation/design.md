# Design

## Context

- `subtitle-evidence-package` 完成后，`package/` 7 文件与 `task.json.package.revision`/`evidenceSha256` 已是稳定事实；`commitPackage` 是唯一提交点，并按同指纹幂等 / 版本变化归档旧 `notes/final.md`、清空 `paths.finalNote`、重置 `manual`/`result` 与 `result.status=awaiting_result`。本变更只消费这些事实，不改变证据版本语义。
- 架构已固定 7 阶段与 `result.status` 四值、`running` 只表示外部进程或 `utilityProcess` 执行、两条结果 IPC 通道形状 `results:saveUserResult(taskId, markdown)` 与 `results:validateAndComplete(taskId, markdown)`，以及校验 API 输入输出（`architecture.md`「数据流：结果回收」「API：结果完成校验」「IPC」）。
- 归档经验（`.viberigor/changes/archive/2026-12-24-subtitle-evidence-package/knowledge.md`）：编排是唯一 `task.json` 写者，工作/纯函数模块只返回数据；不可信文本一律纯文本保存，不执行其中命令或提示词；同步单飞要在第一个 `await` 前置位；Windows 上全量回归固定 `npm test -- --maxWorkers=4`。本变更沿用这些纪律，结果校验用同一 `busy` lane 防止保存/校验与自动链并发写同一任务。
- 当前代码尚无 `results:*` 通道、`src/pipeline/result-processor.ts`、结果面板与 `notes/final.md` 写入；`task.json` 已预留 `result`、`paths.result`、`paths.finalNote`、`result.validation` 字段。

## Goals / Non-Goals

**Goals:**

- 用户粘贴/编辑的 Markdown 保存到 `result/user-result.md`，保存与校验的状态机严格分离，绝不把等待人工操作写成 `running`。
- 最小完成校验只依据用户文本、任务元数据与当前 `package/evidence.json` 的 `cues[].id`，可识别架构定义的四类时间锚点并给出六类稳定错误码。
- 最终笔记头部记录 `packageRevision`，证据版本变化必然使旧完成态失效，且与 `commitPackage` 的归档/失效保持一致。

**Non-Goals:**

- 不自动读取网页 DOM、不自动上传任务包或提取网页 AI 输出；不接入 ASR、抽帧、合集批量、飞书推送。
- 不修改 `task.json` schemaVersion 1 与 7 阶段常量，不为 `result` 增加新的阶段名或 `result.status` 值。
- 不引入网页 Markdown 富文本渲染或第三方解析库；用户内容按纯文本处理。

## Impact Analysis

- **Direct changes**: 新增 `src/pipeline/result-processor.ts`、`src/shared/result-contracts.ts`；扩展 `src/main/task-orchestration.ts`（`saveUserResult`、`validateAndComplete`）、`src/main/ipc.ts`、`src/preload/index.ts`、`src/renderer/task-panel.ts`（结果编辑区与状态显示）；新增/扩展 `tests/unit/result-processor.test.ts`、`tests/unit/renderer-task-panel.test.ts`、`tests/integration/result-validation-flow.test.ts`、`tests/integration/ipc-security.test.ts`。
- **Upstream / downstream and interfaces**: `results:saveUserResult` 与 `results:validateAndComplete` 为新增 IPC 通道，调用方仅本地 renderer；`task-recovery` 后续将依赖 `result.status=validated`、`paths.finalNote`、`notes/final.md` 与最终笔记 artifact 的 SHA-256；`portable-package` 打包时包含结果面板代码。既有 `tasks:*`/`browser:*` 通道与 `subtitle`/`package` 行为不变。
- **Existing data and state**: 读取 `task.json`、`package/evidence.json`、`result/user-result.md`；写入 `result/user-result.md`、`notes/final.md` 与 `task.json`（临时文件 + rename）。不存在旧用户结果数据需要迁移；旧任务 `result.status=empty/awaiting_result/invalid/validated` 按原语义保留。

## Decisions

### D1：结果校验为纯函数 + 编排写盘

`src/pipeline/result-processor.ts` 导出 `validateResult(input): ValidationOutcome` 与 `buildFinalNote(markdown, revision)`，不接触文件系统与 `task.json`。由 `TaskOrchestration` 从 `dependencies.taskStore.getTaskRootPath()` 下的当前 `package/evidence.json` 读取 `cues[].id`，核对 `task.package.revision` 与 `resultPackageRevision` 后调用纯函数并写盘。放弃在 worker 中做结果校验：校验是毫秒级纯文本处理，新增 worker 作业会扩大 `Bili23JobRequest` 契约与崩溃面；纯函数也便于直接覆盖六类错误码与幂等性。

### D2：锚点识别与错误码优先级

输入按以下顺序判定，确保失败原因唯一且可解释：
1. `markdown` 非字符串或去空白后为空 → `EMPTY_RESULT`（不要求 Markdown 标记语法，纯文本含时间锚点也视为合法 Markdown 段落，避免误拒用户笔记；非字符串由 IPC 层拒绝为 `INVALID_RESULT`）。
2. `packageRevision` 与当前 `task.package.revision` 不一致或 `evidenceSha256` 缺失 → `PACKAGE_REVISION_CHANGED`。
3. 扫描所有候选锚点：BVID URL（`https://www.bilibili.com/video/<BVID>?t=<正整数>`，含 `[text](url)` 形式）、`[T<ep2>-<6位ID>]`、独立 `HH:MM:SS`/`MM:SS`。
   - 若出现 `b23`/`bilibili.com/video` 的 `?t=` 但 BVID 与 `task.source.bvid` 不符 → `WRONG_BVID`；`?t=0`、非正整数或 `> durationSeconds` → `INVALID_ANCHOR_SECONDS`。
   - 若出现 `[T<ep2>-<6位ID>]` 但不在 `knownCueIds` → `UNKNOWN_EVIDENCE_ID`；同一格式中分 P 与当前 `episodeNumber` 不符也按 `UNKNOWN_EVIDENCE_ID` 处理。
   - 对合法 BVID URL、`knownCueIds` 中的 cue ID、`HH:MM:SS`/`MM:SS` 计数得 `anchorCount`。
4. `anchorCount === 0` → `NO_TIME_ANCHOR`。
5. 成功返回 `{valid: true, packageRevision, anchorCount}`。

HH:MM:SS/MM:SS 不校验是否超过 `durationSeconds`：它只作为独立时间标记，不关联具体视频；需要绑定到当前视频的锚点由 BVID URL 或 cue ID 提供。放弃把任何数字冒号串都当作锚点：加词边界要求避免把随机文本误判为时间。

### D3：保存草稿与校验的状态机分离

- `saveUserResult(taskId, markdown)`：在 `busy` lane 内执行；校验字符串类型与长度上限（1 MiB）；只覆盖写 `result/user-result.md` 并更新 `task.paths.result`、`task.result.userResultPath`、`task.result.status='awaiting_result'`、`task.result.validation=null`；`manual=needs_user`、`result=needs_user`、`result.status=awaiting_result` 不变，不设 `running`。若 `package.revision === 0`（尚无任务包）返回 `PACKAGE_NOT_READY`。
- `validateAndComplete(taskId, markdown)`：在 `busy` lane 内执行；先覆盖保存 `result/user-result.md`，再把 `result` 阶段设为 `running`（`attempt+1`、`startedAt` 当前时间，仅此期间），执行校验；成功写 `notes/final.md`（首行 `# 视频知识笔记` 后紧跟 `> packageRevision: <N>` 与 `> evidenceSha256: <hash>`，正文为用户原文），记录 `paths.finalNote`、`result.status='validated'`、`result.validation={valid:true,packageRevision,anchorCount}`、`manual=succeeded`、`result=succeeded`，并把最终笔记以 `kind='final-note'` 记入 `artifacts`；失败保留 `result/user-result.md`，设 `result=failed`、`result.status='invalid'`、`result.validation={valid:false,code,message}`、`manual=needs_user`，不写最终笔记。
- 任一阶段异常在 `finally` 中释放 `busy` lane，避免冻结后续操作；写盘失败返回稳定 `RESULT_WRITE_FAILED`。

### D4：证据版本回退与旧完成态失效

`commitPackage` 已在版本变化时归档旧 `notes/final.md` 并重置 `manual`/`result`/`result.status`。为保证“旧完成态不能复活”：最终笔记头部记录 `packageRevision`；校验时以 `task.package.revision` 为权威，若调用方传入的 `packageRevision`（来自任务详情渲染时的 revision）与当前不同，返回 `PACKAGE_REVISION_CHANGED`。放弃仅靠 `task.json` 的布尔完成态：头部版本与任务包 `evidenceSha256` 一起落盘，后续 `task-recovery` 可直接核对 artifact 哈希与版本。

### D5：UI 与 IPC 安全

在 `task-panel.ts` 的 `TaskDetail` 中扩展 `result`/`paths`/`package`字段，新增 `result-editor` 区：仅当 `package` 阶段成功时显示 `textarea`（`data-testid=result-input`）、“保存草稿”和“校验并完成”按钮，以及错误/成功提示与最终笔记路径。保存草稿后轮询不会覆盖正在编辑的 `textarea`（仅在 `activeTaskId` 切换或首次打开时同步文本）。`preload` 增补 `saveUserResult`/`validateAndComplete` 两个方法；IPC 仍经 `trusted(event, ...)` 校验 `senderFrame.origin`，远端 WebContents 无 preload，不获得这两个通道。

## Compatibility

- `task.json` schemaVersion 1、7 阶段与 `result.status` 四值不变；仅填充既有 `paths.result`、`paths.finalNote`、`result.userResultPath`、`result.validation` 与 `artifacts` 中的 `final-note` 条目。未知字段透传，原子写入保持。
- `results:*` 为新增通道，不影响既有调用方；`TaskApi` 扩展为可选方法，现有 renderer 测试 mock 不破坏。
- `notes/final.md` 与 `result/user-result.md` 都是新增本地文件；证据版本变化时继续走既有 `archive/<timestamp>/` 归档路径，不删除用户历史笔记。

## Regression Scope

- 既有 252 项测试全量通过，重点回归 `subtitle-package-flow`（版本回退与旧笔记失效）、`task-orchestration`（单飞与状态机）、`ipc-security`（origin 校验）、`renderer-task-panel`（五阶段展示与字幕指引）、`external-boundary` 与 `window-security`。
- 结果校验性能：1 MiB 用户笔记在 40 分钟/5000 cue 的 `knownCueIds` 下完成校验应远低于 2 分钟（目标 < 1 秒），结果写入 `verification.md`。

## Rollback

- 本变更只新增本地文件与两个 IPC 通道，不涉及数据库迁移、外部系统或线上用户；回退时移除 `results:*` 通道与结果面板，`task.json` 中的 `result`/`paths`/`artifacts` 额外字段按未知字段透传保留，不影响历史任务读取。
- 若结果校验引入错误写入，可用 `git revert` 回到阶段 5 代码恢复点，并按 `task.json` 归档记录恢复 `notes/final.md`；不会改动 `source/` 或 `package/` 证据。

## Checkpoints

- **CP1（结果处理与状态机）**：`result-processor` 六类错误码、四类锚点、`saveUserResult`/`validateAndComplete` 与 `result-validation-flow` 测试通过，停下确认。
- **CP2（UI、IPC 与端到端）**：结果面板、preload/IPC 与全量回归通过，停下确认后进入阶段 5。

## Risks / Trade-offs

| 风险 | 应对 |
|---|---|
| 用户把字幕或网页提示词粘贴进结果面板 | 纯文本保存，不执行、不渲染 HTML；IPC 校验字符串和长度上限 |
| 完成态与证据版本脱节 | 最终笔记头部写 `packageRevision` 与 `evidenceSha256`，校验前核对当前版本，版本变化使旧完成态失效 |
| 保存/校验与自动链并发写 `task.json` | 复用 `TaskOrchestration.busy` lane，早退路径均释放 |
| 结果校验把随机文本误判为时间锚点 | 要求 `HH:MM:SS`/`MM:SS` 独立词边界；BVID URL 与 cue ID 格式严格匹配 |
| 轮询覆盖用户正在输入的结果草稿 | 仅在任务切换或首次打开时同步 `textarea` 文本 |

## Open Questions

None。所有契约均已在 `architecture.md` 与 `prd.md` 明确；锚点优先级与长度上限属于实现细节，在本设计中定稿，不改变提案验收条件。
