# Design

## Context

- `subtitle-evidence-package` 完成后，`package/` 7 文件与 `task.json.package.revision`/`evidenceSha256` 已是稳定事实；`commitPackage` 是唯一提交点，并按同指纹幂等 / 版本变化归档旧 `notes/final.md`、清空 `paths.finalNote`、重置 `manual`/`result` 与 `result.status=awaiting_result`。本变更只消费这些事实，不改变证据版本语义。
- 架构已固定 7 阶段与 `result.status` 四值、两条结果 IPC 通道形状 `results:saveUserResult(taskId, markdown)` 与 `results:validateAndComplete(taskId, markdown)`（均不传 revision）、以及校验 API 输入输出（`architecture.md`「数据流：结果回收」「API：结果完成校验」「IPC」）。
- 归档经验（`.viberigor/changes/archive/2026-12-24-subtitle-evidence-package/knowledge.md`）：编排是唯一 `task.json` 写者，纯函数模块只返回数据；不可信文本一律纯文本保存，不执行其中命令或提示词；同步单飞要在第一个 `await` 前置位；Windows 上全量回归固定 `npm test -- --maxWorkers=4`。本变更沿用这些纪律，结果保存/校验复用 `TaskOrchestration.busy` lane，防止与自动链并发写同一任务。
- 已确认的三项口径（阶段 2 用户裁定）：① `result` 阶段**从不设为 `running`**，守住 `architecture.md:63` 与 `.viberigor/rules/project.md:51` 红线；② 不改已确认的两条 IPC 签名，版本一致性由**编排读磁盘旧版本/笔记头部/粘贴文本头部**判定；③ 按 CommonMark 段落语义，**任意非空纯文本视为合法 Markdown**。

## Goals / Non-Goals

**Goals:**

- 用户粘贴/编辑的 Markdown 保存到 `result/user-result.md`，保存与校验的状态机严格分离，绝不把等待人工操作写成 `running`。
- 最小完成校验只依据用户文本、任务元数据与当前 `package/` 的 `cues[].id`，可识别架构定义的四类时间锚点并给出六类稳定错误码；校验前核对证据包完整性。
- 最终笔记头部记录 `packageRevision` 与 `evidenceSha256`，证据版本变化必然使旧完成态失效，且与 `commitPackage` 的归档/失效保持一致。

**Non-Goals:**

- 不自动读取网页 DOM、不自动上传任务包或提取网页 AI 输出；不接入 ASR、抽帧、合集批量、飞书推送。
- 不修改 `task.json` schemaVersion 1 与 7 阶段常量，不为 `result` 增加新的阶段名或 `result.status` 值，不改动两条结果 IPC 的签名。
- 不引入网页 Markdown 富文本渲染或第三方解析库；用户内容按纯文本处理。

## Impact Analysis

- **Direct changes**: 新增 `src/shared/result-contracts.ts`、`src/pipeline/result-processor.ts`；扩展 `src/main/task-orchestration.ts`（`saveUserResult`、`validateAndComplete`、`invalidateFinalNote`、`result-state` 读盘）、`src/main/ipc.ts`、`src/preload/index.ts`、`src/renderer/task-panel.ts`；文档一致性修正 `architecture.md` 数据流「结果回收」一句中「校验进程真正执行期间才设为 running」的措辞和 `proposal.md` 对应措辞（红线 `architecture.md:63`、`.viberigor/rules/project.md:51` 不变）；新增/扩展 `tests/unit/result-processor.test.ts`、`tests/unit/renderer-task-panel.test.ts`、`tests/integration/result-validation-flow.test.ts`、`tests/integration/ipc-security.test.ts`。
- **Upstream / downstream and interfaces**: `results:saveUserResult` 与 `results:validateAndComplete` 为新增 IPC 通道，调用方仅本地 renderer；`task-recovery` 后续将依赖 `result.status=validated`、`paths.finalNote`、`notes/final.md` 头部版本与最终笔记 artifact 的 SHA-256；`portable-package` 打包时包含结果面板代码。既有 `tasks:*`/`browser:*` 通道不变，`subtitle`/`package` 不改变证据版本语义（仅补 `commitPackage` 旧 `final-note` artifact 失效，见 D4）。
- **Existing data and state**: 读取 `task.json`、`package/evidence.json`、`package/source.json`、`result/user-result.md`；原子写入 `result/user-result.md`、`notes/final.md` 与 `task.json`（临时文件 + rename）。不存在旧用户结果数据需要迁移；旧任务 `result.status=empty/awaiting_result/invalid/validated` 按原语义保留。

## Decisions

### D1：结果校验为纯函数 + 编排写盘

`src/pipeline/result-processor.ts` 导出 `validateResult(input): ValidationOutcome` 与 `buildFinalNote(markdown, revision, evidenceSha256)`，不接触文件系统与 `task.json`，输入只有 `markdown`、`bvid`、`episodeNumber`、`durationSeconds`、`knownCueIds`、`packageRevision`，与 `architecture.md:281` 一致。由 `TaskOrchestration` 在 `busy` lane 内：核对证据包完整性 → 读取 `knownCueIds` → 核对磁盘旧版本 → 调用纯函数 → 原子写盘并更新 `task.json`。放弃在 worker 中做结果校验：校验是毫秒级纯文本处理，新增 worker 作业会扩大 `Bili23JobRequest` 契约与崩溃面；纯函数便于直接覆盖六类错误码与幂等性。

### D2：错误码优先级与锚点识别

`src/shared/result-contracts.ts` 定义完整错误表（含 `code`、`needsUser`、`message`、`retryAction`）：
- 六类校验码：`EMPTY_RESULT`、`NO_TIME_ANCHOR`、`INVALID_ANCHOR_SECONDS`、`UNKNOWN_EVIDENCE_ID`、`WRONG_BVID`（覆盖 BVID 或分 P 不属于当前任务）、`PACKAGE_REVISION_CHANGED`。
- 编排/IPC 码：`INVALID_RESULT`（非字符串）、`RESULT_TOO_LARGE`（UTF-8 字节 > 1 MiB）、`RESULT_WRITE_FAILED`（写盘或回滚失败）、`PACKAGE_ARCHIVE_FAILED`（旧最终笔记归档失败）、`PACKAGE_NOT_READY`（`package` 阶段未成功或元数据不足以判定 BVID URL 秒数）、`PACKAGE_VERIFY_FAILED`（证据包文件哈希/版本不符）、`STAGE_BUSY`（同任务并发操作，复用既有码）。

判定顺序（每条错误唯一且可解释，固定按序扫描，与文本出现顺序无关）：
1. `markdown` 非字符串 → `INVALID_RESULT`；`Buffer.byteLength(markdown,'utf8') > 1048576` → `RESULT_TOO_LARGE`；去空白后为空 → `EMPTY_RESULT`。按 CommonMark 段落语义，任意非空纯文本都是合法 Markdown，不要求标题/列表等标记。
2. `package` 阶段未 `succeeded` 或 `task.package.revision < 1` 或 `evidenceSha256 === null` → `PACKAGE_NOT_READY`。
3. 磁盘旧版本核对（见 D4）不一致 → `PACKAGE_REVISION_CHANGED`。
4. 证据包完整性：`package/` 全部文件（6 个固定文件与 `evidence.json.chunks[].id` 对应的 `evidence/<chunkId>.md`）与 `current` package artifacts 的 SHA-256 逐项一致且无多余文件，`package/source.json.packageRevision === task.package.revision`、`package/source.json.evidenceSha256 === task.package.evidenceSha256`，`package/evidence.json` 的 `cues[].id` 可读；否则 → `PACKAGE_VERIFY_FAILED`。
5. 扫描全部候选锚点，按下列致命优先级判定（**致命项无论是否已有合法锚点都立即返回**，忽略项不计入 `anchorCount`）：
   - 致命 1 `WRONG_BVID`：在原文及 `[text](url)` 链接形式中扫描同一 URL 规则，host/path 符合 `https://www.bilibili.com/video/<BVID>?t=<正整数>`（host 大小写不敏感；除可选 `p` 与 `t` 外不接受其他 query），但 BVID 与 `task.source.bvid` 或 `p` 与 `task.source.episodeNumber` 不符；扫描 BVID/p 时不以 `t` 合法性为前置条件，因此「BVID/分 P 不匹配且 `t=0`」也返回 `WRONG_BVID`，优先于秒数错误。
   - 致命 2 `INVALID_ANCHOR_SECONDS`（BVID URL）：`t` 非正整数，或（`durationSeconds !== null` 且 `t > durationSeconds`）；若 `durationSeconds === null` 且出现 BVID URL `t` → `PACKAGE_NOT_READY`。
   - 致命 3 `UNKNOWN_EVIDENCE_ID`：`[T<ep2>-<6位ID>]` 形式的分 P 与当前 `episodeNumber` 不符或字符串不在 `knownCueIds`。
   - 致命 4 `INVALID_ANCHOR_SECONDS`（时间标记）：独立 `HH:MM:SS`/`MM:SS` 词边界匹配且各字段为两位数字、`HH` 00–99、`MM`/`SS` 00–59，但（`durationSeconds !== null` 且总秒数 > `durationSeconds`）。
   - 忽略：字段范围非法的 `HH:MM:SS`/`MM:SS`（如 `12:99:56`、`99:99:99`；`MM:SS` 的 `MM` 00–59，长视频须用 `HH:MM:SS`），以及不符合上述任何形式的时间样文本，均不计为锚点。
6. 合法锚点（有效 BVID URL、`knownCueIds` 中的 cue ID、范围内 `HH:MM:SS`/`MM:SS`）按去重的字符串计数得 `anchorCount`；`anchorCount === 0` → `NO_TIME_ANCHOR`。
7. 成功返回 `{valid: true, packageRevision, anchorCount}`，同一输入与同一 `packageRevision` 重复调用返回同一结果。

`architecture.md:281` 的 API 输入契约不变；`validateResult` 的 `packageRevision` 由编排从 `task.package.revision` 传入，不经 IPC 透传。

### D3：保存草稿与校验的状态机分离

- `saveUserResult(taskId, markdown)`：在 `busy` lane 内执行；先执行 D2 第 1 步输入校验，再读取任务并要求 `package` 阶段 `succeeded`（否则 `PACKAGE_NOT_READY`）。显式写入 `manual=needs_user`、`result=needs_user`、`result.status='awaiting_result'`、`result.validation=null`、`paths.result='result/user-result.md'`、`result.userResultPath='result/user-result.md'`，并清空 `manual`/`result` 的 `code`/`message`/`retryAction`、`finishedAt=null`。若此前已 `validated` 或 `paths.finalNote` 非空，先调用 `invalidateFinalNote` 归档旧笔记（归档失败返回 `PACKAGE_ARCHIVE_FAILED` 且不写任何文件）、清空 `paths.finalNote`、将旧 `final-note` artifact 标 `superseded`（防止旧完成态复活）。
- `validateAndComplete(taskId, markdown)`：在 `busy` lane 内执行；先执行 D2 第 1–4 步与版本核对（第 3 步不一致返回 `PACKAGE_REVISION_CHANGED`，第 4 步不一致返回 `PACKAGE_VERIFY_FAILED`，均在任何写盘之前）；调用 `validateResult`；随后调用 `invalidateFinalNote` 失效旧最终笔记（归档失败返回 `PACKAGE_ARCHIVE_FAILED` 且不写任何文件）；两条分支统一写 `paths.result='result/user-result.md'` 与 `result.userResultPath='result/user-result.md'`，并清空 `manual` 阶段错误字段；原子写 `result/user-result.md`；成功时剥离与固定头部同形的旧头部后原子写 `notes/final.md` 并追加 `kind='final-note'` 的 `current` artifact（含真实 `sizeBytes`/`sha256`），设置 `paths.finalNote='notes/final.md'`、`result.status='validated'`、`result.validation={valid:true,packageRevision,anchorCount}`、`manual=succeeded`、`result=succeeded`，清空 `manual`/`result` 错误字段并写 `finishedAt`；失败时保留 `result/user-result.md`、设置 `result=failed`、`result.status='invalid'`、`result.validation={valid:false,code,message,packageRevision}`、`manual=needs_user`，写 `result` 阶段 `code`/`message`/`retryAction`/`finishedAt`，不写任何 `final-note` artifact。
- 写序与失败补偿（有序事务，逐项逆序回滚）：`result/user-result.md` 与 `notes/final.md` 均 UTF-8/LF 临时文件 + rename 原子写；覆盖写前备份旧 `user-result.md`（若存在），`invalidateFinalNote` 归档前记录精确归档目标路径。任意后续步骤（`notes/final.md` 写盘、`task.json` 更新）失败时：删除新写的 `notes/final.md`，从归档目标路径回拷旧 `notes/final.md` 并恢复 `paths.finalNote` 与 `final-note` artifact，从备份恢复旧 `result/user-result.md`（无备份则删除新文件），最后返回 `RESULT_WRITE_FAILED`；回滚本身失败时返回 `RESULT_WRITE_FAILED` 并保留归档文件供人工恢复。`task.json` 更新是最后一步。`result` 阶段全程**不设置 `running`**，因此无磁盘 `INTERRUPTED` 泄漏；`finally` 只用 `releaseLane()` 释放 lane，绝不调用 `scheduleChain`。补「归档失败 / 笔记写失败 / task.json 写失败」三个集成用例。

### D4：证据版本回退与旧完成态失效

- `commitPackage` 版本变化时归档旧 `notes/final.md` 并重置 `manual`/`result`/`result.status`（不改变版本语义，仅补旧 `final-note` artifact 失效）；本变更补 `invalidateFinalNote` 同时把旧 `final-note` artifact 标 `superseded`，供 `saveUserResult`、`validateAndComplete` 与 `commitPackage` 共用，保证 `artifacts` 不留指向已移走文件的 `current` 条目。
- 编排在覆盖写盘前核对磁盘旧版本，任一不一致即返回 `PACKAGE_REVISION_CHANGED` 且不写任何文件：① 仅当 `task.result.status === 'validated'` 且 `task.result.validation?.valid === true` 且 `task.result.validation.packageRevision !== task.package.revision` 时判定（失败态的 `validation` 也写入 `packageRevision`，但绝不因失败态自身触发不一致）；② `notes/final.md` 存在且头部 `packageRevision`/`evidenceSha256` 与当前不符时判定（文件不存在时跳过）；③ 粘贴文本**前三行**中固定头部 `> packageRevision: <N>` 或 `> evidenceSha256: <hash>` 与当前不符时判定（覆盖“再次校验旧最终笔记全文”的场景；与最终笔记头部解析共用同一函数）。
- 最终笔记固定头部三行：`# 视频知识笔记`、`> packageRevision: <N>`、`> evidenceSha256: <hash>`，随后空一行再放用户原文；解析只读取前三行。放弃仅靠 `task.json` 布尔完成态：头部版本与证据哈希一起落盘，供后续 `task-recovery` 直接核对 artifact 哈希与版本。

### D5：UI、IPC 与草稿保活

- `TaskDetail` 扩展 `result?: {status, userResultPath, validation}`、`paths.result`、`paths.finalNote`、`source?: {bvid, episodeNumber, durationSeconds}`；`tasks:get` 与 `results:*` 响应附带**兄弟字段** `userResultText`（从 `result/user-result.md` 读取、限 1 MiB，仅用于渲染回填，绝不写入 `TaskRecord` 或 `task.json`）。`TaskApi` 增加必填 `saveUserResult` 与 `validateAndComplete`，同步更新 `ApplicationApi`、preload 与 `withBrowserApi` 测试 mock。
- 结果编辑区仅在 `package` 阶段 `succeeded` 时显示：`<textarea data-testid="result-input">`、“保存草稿”(`result-save`)、“校验并完成”(`result-validate`)、错误/成功提示(`result-error`)、最终笔记路径(`result-final-note`) 与校验摘要(`result-validation`)，`validated` 态保留可编辑 `textarea`（用 `userResultText` 回填）与“重新校验”入口。UI 状态矩阵：

| `result.status` | `result` 阶段 | 界面 |
|---|---|---|
| `empty` | `pending` | 显示结果编辑区与保存/校验按钮（正常链到达时已被 `awaiting_result` 取代） |
| `awaiting_result` | `needs_user` | 显示编辑区与保存/校验按钮，保留草稿 |
| `invalid` | `failed` | 显示编辑区、错误码/消息/重试动作与保存/校验按钮，保留草稿 |
| `validated` | `succeeded` | 显示最终笔记路径、校验摘要、可编辑 `textarea` 与“重新校验”入口 |

- 草稿保活：`renderTaskPanel` 闭包持有 `resultEditor: {taskId, textarea}`；`renderDetail` 渲染前保存当前 `textarea.value`，清空 `detailRegion` 后若 `activeTaskId` 未变则**重新挂载同一个 textarea DOM 节点**，轮询与状态刷新不会丢草稿；仅在切换任务或首次打开时新建 textarea 并用 `userResultText` 回填。补 jsdom 用例覆盖“轮询/状态刷新不丢草稿”。
- 两条 IPC 通道均经 `trusted(event, ...)` 校验 `senderFrame.origin` + `TASK_ID_PATTERN` + `typeof markdown === 'string'` + `Buffer.byteLength(markdown,'utf8') <= 1048576`；返回精确形状定义在 `src/shared/result-contracts.ts`：`SaveUserResultResult = {ok:true; task:TaskRecord; userResultText:string} | {ok:false; code:string; message:string}`，`GetTaskResult = {ok:true; task:TaskRecord; userResultText:string} | {ok:false; code:string}`，`ValidateAndCompleteResult = {ok:true; validation:ValidationSuccess; task:TaskRecord; userResultText:string} | {ok:false; code:string; message:string}`（即架构 `ValidationResult` 的具体形状）。远端 WebContents 无 preload，不获得这两个通道。同步更新 `tests/integration/ipc-security.test.ts` 的精确通道清单与 preload 方法名断言。

## Compatibility

- `task.json` schemaVersion 1、7 阶段与 `result.status` 四值不变；仅填充既有 `paths.result`、`paths.finalNote`、`result.userResultPath`、`result.validation` 与 `artifacts` 中的 `final-note` 条目。未知字段透传，原子写入保持。
- `results:*` 为新增通道，不影响既有调用方；`TaskApi` 扩展为必填并同步更新 renderer mock，`ApplicationApi` 与 preload 方法名一一对应。
- `notes/final.md` 与 `result/user-result.md` 都是新增本地文件；证据版本变化与草稿重存时继续走既有 `archive/<timestamp>/` 归档路径，不删除用户历史笔记。

## Regression Scope

- 既有 252 项测试全量通过，重点回归 `subtitle-package-flow`（版本回退与旧笔记失效）、`task-orchestration`（单飞与状态机）、`ipc-security`（origin/通道清单/preload 方法清单）、`renderer-task-panel`（五阶段展示与草稿保活）、`external-boundary` 与 `window-security`。
- 性能基准：1 MiB 用户笔记在 40 分钟/5000 cue 的 `knownCueIds` 下，用 `result-processor` 单元测试计时校验耗时，目标 < 1 秒（远低于 PRD 2 分钟约束），结果写入 `verification.md`。
- AC9 真实网页人工粘贴验收清单写入 `verification.md`（覆盖保存草稿、校验成功、校验失败与证据版本回退后重新处理）。

## Rollback

- 本变更只新增本地文件与两个 IPC 通道，不涉及数据库迁移、外部系统或线上用户；回退时移除 `results:*` 通道与结果面板，`task.json` 中的 `result`/`paths`/`artifacts` 额外字段按未知字段透传保留，不影响历史任务读取。
- 若结果校验引入错误写入，可用 `git revert` 回到阶段 5 代码恢复点；恢复 `notes/final.md` 时按头部 `packageRevision`/`evidenceSha256` 与 `archive/<timestamp>/final.md` 内容核对后回拷，不直接取最新目录；不会改动 `source/` 或 `package/` 证据。

## Checkpoints

- **CP1（结果处理与状态机）**：`result-processor` 六类错误码、四类锚点与范围校验、`saveUserResult`/`validateAndComplete` 与 `result-validation-flow` 测试（含归档失败 / 笔记写失败 / task.json 写失败补偿、失败后重试成功）通过，停下确认。
- **CP2（UI、IPC 与端到端）**：结果面板、preload/IPC、精确清单测试与全量回归通过，停下确认后进入阶段 5。

## Risks / Trade-offs

| 风险 | 应对 |
|---|---|
| 用户把字幕或网页提示词粘贴进结果面板 | 纯文本保存，不执行、不渲染 HTML；IPC 校验字符串和 UTF-8 字节上限 |
| 完成态与证据版本脱节或旧完成态复活 | 最终笔记头部写 `packageRevision` 与 `evidenceSha256`，覆盖写盘前核对磁盘旧版本，保存/校验/版本回退均失效旧笔记与 artifact |
| 保存/校验与自动链并发写 `task.json` | 复用 `TaskOrchestration.busy` lane，早退路径均 `releaseLane()`；`result` 从不写 `running` |
| 结果校验把随机文本误判为时间锚点 | `HH:MM:SS`/`MM:SS` 字段范围 + 时长上界，BVID URL 严格匹配，cue ID 必须在 `knownCueIds` 中 |
| 轮询覆盖用户正在输入的结果草稿 | 按 `activeTaskId` 复用并重新挂载同一个 `textarea` DOM 节点，仅切换任务时回填 |

## Open Questions

None。三项会改变契约与验收口径的问题已由用户在阶段 2 裁定并落实到 D1–D5；其余判定顺序与实现细节在本设计中定稿，不改变提案验收条件。
