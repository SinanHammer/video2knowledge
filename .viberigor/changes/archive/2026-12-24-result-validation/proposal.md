# Proposal

## Why

`subtitle-evidence-package` 交付后，任务在 `package` 成功后停在人工浏览器处理与结果回收：既没有结果面板，也没有把用户笔记保存到任务目录、按时间戳/证据 ID 做最小完成校验、写 `notes/final.md` 并标记任务完成的能力。PRD 的 R8、R9 与 R11（结果保存/校验失败可见）尚未落地，应用无法形成可核对的最终 Markdown 笔记，后续 `task-recovery` 与 `portable-package` 也缺少完成态事实来源。

本变更交付 `roadmap.md` 第 5 个变更 `result-validation`：接通 `results:saveUserResult` 与 `results:validateAndComplete`，实现结果处理模块与最小完成校验，保存用户草稿与最终笔记，并在证据版本变化时使旧完成态失效。

## Classification

- **Type**: feature
- **Level**: L3（复杂度 C3：新增结果处理模块、时间锚点/证据 ID 校验、最终笔记版本标记、结果面板与两条本地 IPC 通道，并需与 `package` 证据版本回退和 `manual`/`result` 阶段状态协同；风险 R3：写 `task.json`、`result/user-result.md`、`notes/final.md`，涉及完成态与失效语义，且用户笔记为不可信纯文本，不执行其中命令或提示词）

## What Changes

- 新增结果处理模块：按 `markdown`、`bvid`、`episodeNumber`、`durationSeconds`、`knownCueIds`、`packageRevision` 执行最小完成校验；非空 Markdown、至少一个可解析时间锚点（BVID + `?t=<正整数秒>` 且 `t <= durationSeconds`、Markdown 链接中的等价 URL、当前 `package/evidence.json` 的 `[T<ep2>-<6位ID>]`、独立 `HH:MM:SS` 或 `MM:SS`），并生成带 `packageRevision` 的最终笔记内容；失败返回稳定机器码 `EMPTY_RESULT`、`NO_TIME_ANCHOR`、`INVALID_ANCHOR_SECONDS`、`UNKNOWN_EVIDENCE_ID`、`WRONG_BVID`、`PACKAGE_REVISION_CHANGED`。
- 新增 `results:saveUserResult(taskId, markdown)`：只覆盖 `result/user-result.md`，保持 `manual=needs_user`、`result=needs_user`、`result.status=awaiting_result`，不把任何阶段设为 `running`，不写最终笔记。
- 新增 `results:validateAndComplete(taskId, markdown)`：全程不把 `result` 阶段设为 `running`；成功时写 `notes/final.md` 头部记录 `packageRevision` 与 `evidenceSha256`、设置 `manual=succeeded`、`result=succeeded`、`result.status=validated` 并记录 `validation`；失败时保留用户结果、设置 `result=failed`、`result.status=invalid`、`manual=needs_user`，不写最终笔记。
- 编排从当前 `package/evidence.json` 读取 `cues[].id` 集合并下发给结果校验，结果处理模块不自行扫描文件；校验前核对当前版本，版本变化返回 `PACKAGE_REVISION_CHANGED`。
- 任务详情增加用户结果编辑区、保存草稿与校验完成入口、错误码与具体原因、最终笔记路径与“重新校验”入口；`result.status=validated` 且 `packageRevision` 一致时显示完成态。
- 扩展 `preload` 白名单与 IPC origin 校验，远端站点 WebContents 不获得这两个通道。

## Existing Behavior To Preserve

- `task.json` schemaVersion 1、`TaskStage` 7 阶段与 `result.status` 四值不变；未知字段透传，全部更新走临时文件 + rename 原子写入，编排仍是唯一 `task.json` 写者。
- `subtitle`/`package` 五阶段自动链、同步单飞、`packageRevision`/`evidenceSha256` 同指纹幂等与版本变更归档旧笔记/失效旧结果、attempt 隔离、产物差集与 SHA-256 清单、Cookie 边界和 IPC origin 校验不变。
- `running` 只表示外部进程或 `utilityProcess` 正在执行；保存结果、等待人工处理与等待粘贴结果一律 `needs_user`。
- 用户笔记、字幕与网页内容一律视为不可信纯文本，不自动执行命令或提示词；不做网页 DOM 自动抓取、ASR、抽帧、合集批量或飞书推送。
- 现有 252 项测试全部通过，不回归。

## Acceptance Criteria

1. `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 全部退 0；现有 252 项基线不回归。
2. 结果面板允许粘贴或编辑 Markdown 并保存到 `result/user-result.md`；保存后 `manual=needs_user`、`result=needs_user`、`result.status=awaiting_result`，不把任何阶段设为 `running`、不写 `notes/final.md`。
3. 最小完成校验：空内容返回 `EMPTY_RESULT`；无时间锚点返回 `NO_TIME_ANCHOR`；`t > durationSeconds` 或非法秒数返回 `INVALID_ANCHOR_SECONDS`；BVID 或分 P 不匹配返回 `WRONG_BVID`；未知 cue ID 返回 `UNKNOWN_EVIDENCE_ID`；版本不一致返回 `PACKAGE_REVISION_CHANGED`；失败原因在界面可见（按 CommonMark 段落语义，任意非空纯文本视为合法 Markdown，不要求标题/列表等标记）。
4. 可识别时间锚点包括 `https://www.bilibili.com/video/<BVID>?t=<正整数秒>`（含 Markdown 链接形式）、`[T<ep2>-<6位ID>]` 且 ID 属于当前 `package/evidence.json`、独立 `HH:MM:SS` 或 `MM:SS`；成功返回 `{valid: true, packageRevision, anchorCount}`，重复调用同一输入与同一 revision 返回同一结果。
5. 校验成功写 `notes/final.md`（头部记录 `packageRevision` 与 `evidenceSha256`，正文为剥离同形旧头部后的用户 Markdown 原文），设置 `manual=succeeded`、`result=succeeded`、`result.status=validated`、`paths.finalNote=notes/final.md`、`result.validation`；文件与 SHA-256 记入 `artifacts`，重复调用同一输入与同一 revision 返回同一结果。
6. 校验失败保留 `result/user-result.md` 与用户草稿，设置 `result=failed`、`result.status=invalid`、`manual=needs_user`，不写最终笔记或 `final-note` artifact，不把部分产物显示为已完成；修正后可重试成功。
7. 证据版本变化（新 `packageRevision` 或 `evidenceSha256`）使旧 `validated` 与 `paths.finalNote` 失效；旧笔记按既有归档规则移到 `archive/<timestamp>/`，再次粘贴旧最终笔记全文校验返回 `PACKAGE_REVISION_CHANGED`，必须基于新任务包重新处理。
8. 两条 IPC 通道经 origin 校验只接受本地 renderer，远端浏览器页不可调用；`markdown` 为非字符串或超长输入返回稳定错误且不写文件。
9. 单元与集成测试覆盖锚点解析、六类错误码、成功/失败/重复校验、保存草稿、证据版本回退与 IPC 安全边界；真实网页人工粘贴验收清单写入 `verification.md`。

## Capabilities

### New Capabilities

- `result-validation`: 用户结果保存、**完成校验**、最终笔记生成与证据版本绑定。

### Modified Capabilities

- `bili23-download`: `Stage failures are visible, bounded, and retryable in session`（`result` 阶段全程不设为 `running`；校验失败可见、错误码与重试动作明确，`running` 仅表示外部进程或 `utilityProcess` 执行）。
- `local-task-workspace`: `Task list is persisted and ordered`（`result.status`、`result.validation`、`paths.finalNote` 与最终笔记 artifact 的持久化与证据版本失效语义，以及 `tasks:get` 的 `userResultText` 兄弟字段）。
- `subtitle-evidence-package`: `Evidence fingerprint and version rollback invalidate stale final notes`（版本回退时旧 `final-note` artifact 标 `superseded`，与 `result-validation` 共用失效逻辑）。

## Source

- **Document**: `prd.md` R8/R9/R11、`architecture.md` 模块/数据流“结果回收”/“证据版本回退”/“API：结果完成校验”/“IPC：本地界面到主进程”/“文件：`task.json`”；`domain-model.md` 用户结果与最终笔记；`roadmap.md` 第 5 项。
- **Date or version**: 2026-12-24；依据当前已确认的 PRD、架构与 roadmap 版本。

## Impact

- 新增 `src/pipeline/result-processor.ts`、`src/renderer/result-panel.ts`（或扩展 `task-panel.ts`）、`src/main/ipc.ts` 两条通道、`src/preload/index.ts` 白名单与 `src/main/task-orchestration.ts` 的结果保存/校验方法；扩展 `src/shared/download-contracts.ts` 或新增结果错误契约、测试文件与 `verification.md`。
- 下游 `task-recovery` 依赖 `result.status=validated`、`paths.finalNote` 与最终笔记 artifact 的哈希校验；`portable-package` 依赖结果面板与静态资源打包。
- `task.json` 沿用 schemaVersion 1 与既有 `result`/`paths`/`stages`/`artifacts` 字段，不新增必填字段；`notes/final.md` 与 `result/user-result.md` 为用户内容，属于本地数据与版权边界内产物。
