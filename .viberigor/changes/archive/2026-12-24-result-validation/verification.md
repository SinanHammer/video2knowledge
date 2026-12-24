# 验证记录：result-validation

任务起点提交：415a8e3

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 命令 | 结果 | 覆盖 |
|---|---|---|---|
| 1.1 | `npm test -- result-contracts`、`npm run typecheck` | 3/3 通过，typecheck 退 0 | 错误码表、1 MiB 上限、三行头部解析与 IPC 返回形状 |
| 1.2 | `npm test -- result-processor`、`npm run typecheck` | 6/6 通过，typecheck 退 0 | 四类锚点、固定致命优先级、幂等、1 MiB/5000 cue 实测 6.6ms（<1s）；头部不叠加 |
| 1.3 | `npm test -- result-validation-flow`、`npm test -- --maxWorkers=4`、`npm run lint`、`npm run typecheck` | 8/8 通过；全量 269/269；lint/typecheck 退 0 | 草稿不设 running、旧笔记归档与 superseded、失败态重试、证据版本失效、包哈希校验、notes/final.md 写失败与 task.json 写失败回滚、归档失败、busy lane 并发 |
| 2.1 | `npm test -- ipc-security`、`npm run typecheck` | 11/11 通过，typecheck 退 0 | 两条 `results:*` 通道、preload 白名单、`tasks:get` 的 `userResultText` 兄弟字段、origin/taskId/类型/1 MiB 守卫 |
| 2.2 | `npm test -- renderer-task-panel`、`npm run typecheck`、`npm run lint` | 16/16 通过，typecheck/lint 退 0 | 仅 package=succeeded 显示结果编辑区；保存/校验按钮；失败错误码/消息/重试动作；validated 显示笔记路径/校验摘要/重新校验；轮询复用同一 textarea DOM 节点保活草稿 |
| 2.3 | `npm test -- external-boundary`、`npm test -- --maxWorkers=4`、`npm run lint`、`npm run typecheck`、`npm run make` | 8/8 通过；全量 273/273（252 项基线 + 21 项新增）；lint/typecheck 退 0；make 产物生成于 `out/make` | 结果模块无 `node:child_process`/网络/Cookie 访问、用户笔记按纯文本处理；AC1–AC9 证据见下；真实 GUI 与网页人工粘贴验收未自动化，待用户本地执行 |
| 阶段 5 修复后重跑 | `npm test -- --maxWorkers=4`、`npm run lint`、`npm run typecheck` | 全量 278/278（252 基线 + 26 新增）；lint/typecheck 退 0 | 修复审查 1 CRITICAL / 4 WARNING / 1 SUGGESTION 与规格一致性 W1–W4、S1；新增 5 个回归用例（重校验归档、startedAt 清理、后台刷新保活、超 1 MiB 旧头部版本拒绝、`result/user-result.md` 写失败回滚×2、重启加载、`saveUserResult` 写失败回滚、非法 BVID/优先级断言） |

## Acceptance Criteria Evidence

- **AC1**：`npm test -- --maxWorkers=4` 278/278 通过（252 项基线 + 26 项新增）；`npm run lint`、`npm run typecheck` 退 0；`npm run make` 产出 `out/make` zip 包。
- **AC2**：`tests/integration/result-validation-flow.test.ts` 的“saves a draft…”用例确认仅写 `result/user-result.md`，`manual`/`result` 为 `needs_user`、`result.status=awaiting_result`，无阶段 `running`、不写 `notes/final.md`；`tests/unit/renderer-task-panel.test.ts` 覆盖保存草稿按钮；重启后草稿作为 `userResultText` 兄弟字段返回且不写入 `task.json`。
- **AC3**：`tests/unit/result-processor.test.ts` 覆盖 `EMPTY_RESULT`/`NO_TIME_ANCHOR`/`INVALID_ANCHOR_SECONDS`/`WRONG_BVID`/`UNKNOWN_EVIDENCE_ID`/`PACKAGE_REVISION_CHANGED` 与固定致命优先级（含 `durationSeconds=null` 下致命锚点错误优先于 `PACKAGE_NOT_READY`）；`tests/unit/renderer-task-panel.test.ts` 覆盖失败错误码/消息/重试动作在界面可见。
- **AC4**：`tests/unit/result-processor.test.ts` 覆盖 BVID `?t=`、Markdown 链接、`[T<ep2>-<6位ID>]`、独立 `HH:MM:SS`/`MM:SS` 四类锚点与幂等返回 `{valid:true, packageRevision, anchorCount}`。
- **AC5**：`tests/integration/result-validation-flow.test.ts` 确认 `notes/final.md` 三行固定头部、剥离旧头部原文、`paths.finalNote`/`result.validation`、`final-note` artifact 真实大小与 SHA-256、重复校验幂等（同版本重校验也会归档旧笔记）。
- **AC6**：`result-validation-flow` 的失败态与重试用例确认保留草稿、`result=failed`、`result.status=invalid`、`manual=needs_user`、不写最终笔记/artifact，修正后校验成功；写失败回滚用例确认 `notes/final.md`、`task.json`、`result/user-result.md` 写失败均恢复旧笔记与旧草稿、不留下部分完成态。
- **AC7**：`result-validation-flow` 的版本失效用例确认新 `packageRevision`/`evidenceSha256` 使旧 `validated` 与 `paths.finalNote` 失效、旧笔记归档且 artifact 标 `superseded`，旧全文再次校验返回 `PACKAGE_REVISION_CHANGED`（含超 1 MiB 的旧头部笔记）。
- **AC8**：`tests/integration/ipc-security.test.ts` 的“guards result channels…”用例确认两条 `results:*` 通道远端 sender 返回 `UNTRUSTED_SENDER`、非法 taskId 返回 `INVALID_TASK_ID`、非字符串返回 `INVALID_RESULT`、超 1 MiB 返回 `RESULT_TOO_LARGE` 且不写文件；`tasks:get` 的 `userResultText` 为兄弟字段不进入 `task.json`。
- **AC9**：上述单元/集成/渲染器测试（含后台刷新不丢草稿、validated 仍可重新校验）与 `tests/integration/external-boundary.test.ts` 结果模块边界守卫覆盖锚点、六类错误码、成功/失败/重复校验、保存草稿、版本回退与 IPC 安全边界；真实网页人工粘贴验收见下节。

## 性能实测

- 1 MiB / 5000 cue 结果校验实测 6.6ms（修复后复测 1.8ms），验收线 <1s；基准机 Intel Core i5-8365U（4 核 8 线程）/15.79 GB RAM / D 盘可用 59.58 GB。

## 真实网页人工粘贴验收清单（待用户本地执行）

1. 启动应用并在内置浏览器打开 DeepSeek/元宝，人工登录后粘贴 B 站链接生成网页侧小结。
2. 在 `package=succeeded` 的任务详情结果编辑区粘贴含时间锚点的 Markdown，点击“保存草稿”，确认 `result/user-result.md` 写入且 `result.status=awaiting_result`、无阶段显示 `running`。
3. 点击“校验并完成”，确认界面显示最终笔记路径、校验摘要与“重新校验”，`notes/final.md` 前三行为固定头部。
4. 粘贴缺少时间锚点或含 `t` 超时长锚点/未知 cue ID 的结果，确认界面显示对应错误码、具体原因与重试动作，且 `notes/final.md` 未写入。
5. 重新生成任务包导致版本变化后，粘贴旧最终笔记全文并校验，确认返回 `PACKAGE_REVISION_CHANGED` 且界面提示需基于新任务包重新处理。
6. 仅验证人工粘贴网页结果；不执行笔记中的命令或提示词，不读取/导出 Cookie。

## 规格一致性

检查时间：2026-12-24　轮次：第 1 轮
改动范围：415a8e3..c323a8b，共 17 个文件（13 个源码/测试 + 4 个需求目录文档）
检查方式：按规格一致性检查逐条手工对照（读代码与搜索并用，未运行测试）

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 6 | 6 | 0 | 0 | 0 |
| 需求（新增、修改） | 7 | 7 | 0 | 0 | 0 |
| 需求（删除） | 0 | — | — | skip_specs | — |
| 需求（改名） | 0 | — | — | 无改名需求 | — |
| 场景 | 17 | 17 | 0 | 0 | 0 |
| 设计决定 | 5 | 4 | 1 | 0 | 0 |
| 规格外行为 | — | — | 1 | — | — |

### CRITICAL

无

### WARNING

- **W1** 设计 D5 承诺 `TaskDetail` 扩展 `source?: {bvid, episodeNumber, durationSeconds}`；实现未加入该字段
  - 位置：`src/renderer/task-panel.ts:17-49` 的 `TaskDetail` 只有 `stages`/`subtitle`/`package`/`paths`/`result`/`artifacts`，无 `source`；`tests/unit/renderer-task-panel.test.ts:1010-1043` 的面板数据也没有 `source`
  - 归因：实现
  - 修法：在 `TaskDetail` 中补可选 `source?: { bvid: string; episodeNumber: number; durationSeconds: number | null }`，并同步面板测试夹具；或由阶段 2 修订 D5 去掉该字段（当前面板未消费它，不影响行为）
  - 处理：已修复（阶段 5 修复提交）。`TaskDetail` 与测试 `PanelDetail` 均补可选 `source` 字段
- **W2** 任务 1.3 要求「`notes/final.md` 写失败、`task.json` 写失败时从精确归档路径回拷旧笔记并恢复草稿返回 `RESULT_WRITE_FAILED`」，设计 D3 要求「任意后续步骤失败」统一回滚；现有集成用例未覆盖 `result/user-result.md` 写失败分支
  - 位置：`src/main/task-orchestration.ts:615-623`（`result/user-result.md` 原子写失败时调用 `restoreFiles(previousDraft, archivedTarget, null, taskDir)` 并返回 `RESULT_WRITE_FAILED`）；`tests/integration/result-validation-flow.test.ts:477-595` 仅有 `notes/final.md` 写失败、`task.json` 写失败、归档失败三个用例
  - 归因：实现
  - 修法：在 `tests/integration/result-validation-flow.test.ts` 补一个对 `fs.rename` 目标为 `result/user-result.md` 失败的用例，断言返回 `RESULT_WRITE_FAILED`、旧笔记从归档目标回拷、旧草稿不变
  - 处理：已修复（阶段 5 修复提交）。补两个用例：`validateAndComplete` 与 `saveUserResult` 的 `result/user-result.md` 写失败（并修复 `saveUserResult` 写失败未回滚已归档旧笔记的缺陷）
- **W3** 场景「Restart preserves result state without persisting the draft inside task.json」（`local-task-workspace` 修改）要求进程重启后 `tasks:get` 返回 `userResultText` 兄弟字段、`task.json` 不含该字段；现有测试只直接断言 `tasks:get` 的返回形状，没有模拟重启后重新加载
  - 位置：`tests/integration/ipc-security.test.ts:486-510` 断言 `userResultText` 兄弟字段与 `task.json` 无该字段；`tests/integration/result-validation-flow.test.ts:267-324` 覆盖落盘但未新建 `TaskStore`/`TaskOrchestration` 重载；全仓库搜索 `restart`/重新加载无对应用例
  - 归因：实现
  - 修法：在 `result-validation-flow.test.ts` 的“稳定结果态落盘”用例后新增一次重新实例化 `TaskStore` 并调用 `getTask`，再经 `ipc.ts` `tasks:get` 返回 `userResultText`，断言 `task.json` 无 `userResultText`
  - 处理：已修复（阶段 5 修复提交）。在保存草稿用例中新增重启模拟：重新实例化 `TaskStore`/`TaskOrchestration`，校验 `task.json` 无 `userResultText`、`getTask` 无该属性、新编排可继续保存并返回 `userResultText`
- **W4** `task-orchestration.ts` 残留未使用的私有方法 `invalidateFinalNoteLegacy` 与 `restoreArchivedFinalNote`（`src/main/task-orchestration.ts:1350-1411`），是旧 `archiveFinalNote` 改名与旧回滚逻辑的遗留；它们不在任何调用路径上，但会误导后续维护者认为存在两条归档/回滚实现
  - 位置：`src/main/task-orchestration.ts:1350`、`src/main/task-orchestration.ts:1387`；搜索 `src/` 与 `tests/` 无任何调用
  - 归因：实现
  - 修法：删除这两个私有方法（不涉及对外行为）；`git diff` 确认无调用后由阶段 4 清理，必要时补一个外部边界/无死代码检查
  - 处理：已修复（阶段 5 修复提交）。删除两个未调用私有方法

### SUGGESTION

- **S1** `ipc.ts` 的 `tasks:get` 在 `userResultText` 为 `null`（文件不存在或超过 1 MiB）时省略该键（`src/main/ipc.ts:225-229`），而 `result-contracts.ts` 的 `GetTaskResult` 把它声明为必填 `string`（`src/shared/result-contracts.ts:53-57`）；类型与实际响应在无草稿任务上不一致，renderer 已按可选处理
  - 位置：`src/main/ipc.ts:225-229`、`src/shared/result-contracts.ts:53-57`
  - 修法：二选一：把 `GetTaskResult.userResultText` 改为可选，或在无草稿时返回空字符串；不影响现有测试
  - 处理：已修复（阶段 5 修复提交）。`tasks:get` 无草稿/超限时返回 `userResultText: ''`，与 `GetTaskResult` 必填声明一致
- **S2** `src/renderer/task-panel.ts:517` 的 `renderResultDetail` 中 `result-error-code`/`result-error-message`/`result-retry-action` 在 `result` 阶段 `needs_user` 时也会显示阶段 `code`/`message`/`retryAction`，但 `EVIDENCE_VERSION_CHANGED` 等非结果错误码出现在结果面板会是同一条阶段错误的重复（阶段列表已有 `stage-code`/`stage-message`）；设计未要求重复，可能造成视觉噪音
  - 位置：`src/renderer/task-panel.ts:428-450`
  - 修法：可只在 `result.status === 'invalid'` 或 `resultStage.code` 属于 `ResultValidationCode` 时显示，或保留以与阶段列表一致；不改不影响 AC

### 未核实

无

### 结论

没有 CRITICAL，WARNING 4 条、SUGGESTION 2 条。本检查未运行测试，验收证据见本文件后续各节。

## 回归验证

检查时间：2026-12-24　范围：415a8e3..c323a8b（阶段 5 复跑时 HEAD 为 c323a8b；仅 `verification.md` 未提交改动除外）

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 静态检查（Lint） | `npm run lint` | 通过，退出 0 | `eslint .` |
| 类型检查 | `npm run typecheck` | 通过，退出 0 | `tsc --noEmit -p tsconfig.json` |
| 单元测试 | `npm test -- --maxWorkers=4` | 25 个文件、278/278 通过，退出 0 | 252 项基线 + 26 项新增（result-contracts 3、result-processor 6、result-validation-flow 12、renderer-task-panel 新增 4、ipc-security 扩展 1、external-boundary 新增 1） |
| 集成测试 | `npm test -- --maxWorkers=4` | 含于全量 278/278，退出 0 | 9 个集成文件（含 `result-validation-flow`、`ipc-security`、`external-boundary`） |
| 兼容性回归 | `npm test -- --maxWorkers=4`；`CI=true npm test -- --maxWorkers=4` | 278/278 通过；CI=true 复跑 25/25 文件、278/278 通过 | 既有 252 项全部通过，无历史失败；`task.json` schemaVersion 1、7 阶段、`subtitle`/`package` 链、单飞、attempt 隔离、产物差集、SHA-256 清单、Cookie 边界、IPC origin 校验均有既有测试守住 |
| 端到端 | jsdom 渲染器测试 + 全量测试；无真实浏览器/自动化 GUI 工具 | 通过（自动化替代） | **未做真实浏览器验证**；真实网页人工粘贴验收清单 6 项见本文件“真实网页人工粘贴验收清单（待用户本地执行）”，由用户本地执行 |
| 性能与安全 | `npm test -- result-processor`（含 1 MiB/5000 cue 计时）；`npm test -- ipc-security external-boundary` | 结果校验 6.6ms（<1s）；ipc-security 11/11、external-boundary 8/8 通过 | 基准机 Intel Core i5-8365U（4 核 8 线程）/ 15.79 GB RAM / D 盘可用 59.58 GB；结果模块无进程/网络/Cookie 访问、用户笔记按纯文本处理；两条结果通道 origin/taskId/类型/1 MiB 守卫 |
| 构建 | `npm run make` | 通过，退出 0 | 2026-12-24 复跑，产物 `out/make` zip；`out/make-results` 已保存 |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 415a8e3..HEAD` | 通过，退出 0 | 覆盖 3ac95f9、6c81c60、6d9b836、61f6abe、c782633、c323a8b、a3ec1e2 全量 7 条提交；本地 hook 已接入（`core.hooksPath=tools/git-hooks`），未使用 `--no-verify` |
| 受管工程文件 | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过，全部受管文件 `ok` | 阶段 5 复跑 |
| CI 等价检查 | `CI=true npm test -- --maxWorkers=4` | 通过，278/278 | 仓库暂无 `.github` CI 配置；CI 结果待阶段 6 推送后读取（若开 PR） |

历史失败对照：`baseline.md` “已知失败”为空，本轮无历史遗留失败；新增失败 0 项。`baseline.md` 覆盖缺口中的真实 GUI/登录态/resize/U2/U3 等仍未自动化验证，与本变更无关但继续留待用户人工验收。

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| [CRITICAL][引入] `src/main/task-orchestration.ts:607` `validateAndComplete` 仅在 `task.paths.finalNote` 非空时调用 `invalidateFinalNote`；同一任务再次校验（`validated` → 重校验）时旧 `notes/final.md` 被直接覆盖、未归档，`commitPackage` 版本回退找不到应归档文件，验收 #7 与 `subtitle-evidence-package` 场景「Changed fingerprint archives the old final note before swapping」被破坏；依据：design D3「随后调用 `invalidateFinalNote` 失效旧最终笔记」 | 子 agent 第 1 轮 #1 | 已修复（阶段 5 修复提交）。`invalidateFinalNote` 在 `paths.finalNote` 为空但磁盘存在 `notes/final.md` 时也归档并标旧 artifact `superseded`，`archiveFinalNoteFile` 统一归档实现 |
| [WARNING][引入] `src/main/task-orchestration.ts:624-680` 成功分支未清理 `resultStage` 残留的 `startedAt`（仅 652 行 `clearStageError`），且 644/671 行直接重写 `task.result` 对象；依据：design D3 第 61 行「清空 `manual` 阶段错误字段」与状态字段约定 | 子 agent 第 1 轮 #2 | 已修复（阶段 5 修复提交）。`validateAndComplete` 两条分支均 `clearStageError(resultStage)` 且把 `resultStage.startedAt` 置 `null`；补集成断言 |
| [WARNING][引入] `tests/unit/renderer-task-panel.test.ts:934-951` 草稿保活用例把 `result` 阶段设为 `running` 以触发 1000ms 轮询，未覆盖非 `running` 阶段的后台状态刷新（`loadDetail` 返回 `userResultText`、重新挂载同一 DOM 节点）；依据：`result-validation` 场景「Draft survives status polling」 | 子 agent 第 1 轮 #3 | 已修复（阶段 5 修复提交）。新增「后台刷新（非 running）」用例：保存触发 `loadDetail` 重渲染后复用同一 textarea DOM 且保留用户输入；同时 `renderResultDetail` 重渲染时显式保留同任务输入值 |
| [WARNING][引入] `src/pipeline/result-processor.ts:19-23` `BVID_ANCHOR_PATTERN` 用 `https?` 接受 `http://`，且无 `t` 的 BVID URL 进入 `wrongBvid`/`invalidBvidSeconds` 分支；`needsMetadata`（154-156 行）优先级排在 `invalidTimeSeconds` 之前，与 spec 的固定致命优先级不一致；依据：`result-validation` 场景「Invalid anchors fail with stable codes」与 design D2 第 5 步 | 子 agent 第 1 轮 #4 | 已修复（阶段 5 修复提交）。BVID URL 仅认 `https://www.bilibili.com`；其他 BVID 一律 `WRONG_BVID`，本 BVID 缺 `t`/非法 `t` 为 `INVALID_ANCHOR_SECONDS`；`PACKAGE_NOT_READY` 仅在没有其他致命错误且无合法锚点时返回。补单元断言 |
| [WARNING][引入] `src/main/task-orchestration.ts:746-761` `checkDiskVersion` 通过上限 1 MiB 的 `readOptionalText` 读 `notes/final.md`，文件超过 1 MiB 时返回 `null`，存在性/头部核对被跳过；依据：design D4「`notes/final.md` 存在且头部…不符时判定（文件不存在时跳过）」 | 子 agent 第 1 轮 #5 | 已修复（阶段 5 修复提交）。新增 `readStaleFinalNoteHeader` 只读文件头部并区分不存在/过期/正常；补超 1 MiB 旧头部笔记的集成断言 |
| [SUGGESTION][引入] `src/shared/result-contracts.ts:53-57` 与 `src/main/ipc.ts:222-229` `GetTaskResult.userResultText` 声明必填但无草稿/超限时被省略；依据：spec `result-validation`「`tasks:get` 与两条结果通道返回 `userResultText`…capped at 1 MiB」 | 子 agent 第 1 轮 #6 | 已修复（阶段 5 修复提交，同规格一致性 S1）：`tasks:get` 无草稿/超限时返回 `userResultText: ''` |

门禁提示：CRITICAL 1 条（已修复）、WARNING 4 条（均已修复）、SUGGESTION 1 条（已修复）。

## QA

- **方式**：无真实浏览器/自动化 GUI 工具，按流程降级为端到端测试（jsdom 渲染器测试 + 全量集成测试）；**未做真实浏览器验证**。
- **已走通主路径（自动化）**：应用以 `renderTaskPanel` → 任务详情 → 结果编辑区保存草稿 → 校验并完成 → 成功显示最终笔记路径/校验摘要/重新校验 → 失败显示错误码/消息/重试动作 → 版本变化后旧全文校验返回 `PACKAGE_REVISION_CHANGED` → 后台刷新保留草稿；主进程侧覆盖草稿落盘、最终笔记三行头部、artifact 哈希、逆序回滚、两条 `results:*` 通道守卫。
- **未执行（需用户本地真实环境）**：内置浏览器人工打开 DeepSeek/元宝生成网页结果并粘贴的 6 项清单见上节「真实网页人工粘贴验收清单（待用户本地执行）」；真实 GUI 的按钮点击、文本域输入与拖拽/缩放布局未自动化验证。

## 未覆盖范围

- 真实浏览器/Electron 窗口与内置浏览器登录态人工路径（无工具，按项目约束由用户本地验收）。
- `bili23 3.0.0` 本地配置缺 WBI key 时 `parse --json` 的 stderr/退出码行为、`--subtitle srt` 附件占位实现（属 `bili23-link-download` 已记录的既有限制，与本变更无关）。
- 大规模真实任务根目录下多任务并发的 UI 刷新（单飞与并发由单元/集成测试单元级覆盖，未做真实文件系统压力测试）。
- 与既有 `subtitle-evidence-package` / `browser-workspace` 相关的人工验收项仍待用户本地执行（不计本变更范围）。

## 阶段小结

- **范围与结果**：交付 `result-validation` 全部 6 项任务与 9 条验收条件；新增/修改源码 5 个（`src/shared/result-contracts.ts`、`src/pipeline/result-processor.ts`、`src/main/task-orchestration.ts`、`src/main/ipc.ts`、`src/renderer/task-panel.ts`），新增/扩展测试 5 个；全量 278/278 通过，lint/typecheck/make 通过。
- **关键决定落地**：`result` 阶段从不设 `running`；两条 IPC 签名不变，由编排读磁盘旧版本/笔记头部/粘贴文本前三行判定 `PACKAGE_REVISION_CHANGED`；任意非空纯文本视为合法 Markdown；错误码固定优先级、三行固定头部、`userResultText` 兄弟字段、草稿 textarea DOM 保活、有序事务与逆序回滚均按 design D1–D5 实现。
- **审查与规格一致性处理**：1 CRITICAL、4 WARNING、1 SUGGESTION 全部修复；规格一致性 W1–W4、S1 已修复，S2（结果面板重复显示阶段错误，设计未要求）不处理且不影响验收条件。所有 WARNING 均已解决，无需用户确认豁免。
- **未解决**：真实浏览器/内嵌网页人工粘贴验收待用户本地执行（清单已列于本文件）；`bili23 3.0.0` 本地 WBI key 限制与既有验收项留待各自任务记录追踪。
- **说明**：`verification.md` 中审查与规格一致性记录的 `位置` 行号按审查/检查时的 `c323a8b` 记录；修复后代码行号可能偏移，以函数名与提交为准。

## 交付

变更说明：

- 用户结果面板接入结果编辑区（保存草稿 / 校验并完成 / 重新校验）、失败错误码与重试指引、成功后的最终笔记路径与校验摘要；`result` 阶段从不设为 `running`。
- 新增 `results:saveUserResult` 与 `results:validateAndComplete` 两条通道及 preload 白名单；`tasks:get` 与两条结果通道以 `task` 兄弟字段返回 `userResultText`（不写入 `task.json`），并接入本地 sender 与 taskId 守卫。
- 完成校验：支持 BVID `?t=` 链接、Markdown 链接、`[T<ep02>-<6位ID>]` cue ID 与独立 `HH:MM:SS`/`MM:SS` 四类时间锚点；固定致命优先级 `WRONG_BVID` > `INVALID_ANCHOR_SECONDS`(BVID) > `UNKNOWN_EVIDENCE_ID` > `INVALID_ANCHOR_SECONDS`(时间标记)；任意非空纯文本均视为合法 Markdown。
- 成功写 `notes/final.md`（三行固定头部：`# 视频知识笔记` / `> packageRevision: <N>` / `> evidenceSha256: <hash>`，剥离旧头部）与 `result/user-result.md`，记录真实大小与 SHA-256 的 `current` `final-note` artifact；失败保留草稿与稳定错误码；写失败按逆序从精确归档路径回滚；旧完成态在草稿重存或任务包版本变化时归档失效，旧最终笔记全文再次校验返回 `PACKAGE_REVISION_CHANGED`。
- 对使用的影响：任务详情在 `package` 成功后才出现结果编辑区；已完成任务可重新校验；保存草稿或后台状态刷新不会丢失正在输入的结果文本。
- 升级注意：`task.json` 仍为 schemaVersion 1，只新增 `result.userResultPath`/`result.validation` 等可选或已有结构字段；`tasks:get` 无草稿时 `userResultText` 为 `""`；`TaskDetail` 增加可选 `source` 字段。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已完成（阶段 6） | 新建 `.viberigor/specs/result-validation/spec.md`（5 条新增需求）；合并 `.viberigor/specs/bili23-download/spec.md`（2 条修改）、`.viberigor/specs/local-task-workspace/spec.md`（4 条修改）、`.viberigor/specs/subtitle-evidence-package/spec.md`（1 条修改）；逐条自检通过（无 delta 标题、每条需求含 SHALL/MUST 与场景 WHEN/GIVEN/THEN、无同名需求、修改场景无缺失） |
| 变更说明 | 已完成 | 见上 |
| PR | 未执行（仅本地提交，需用户当次同意） | |
| 合并 | 未执行（仅本地提交，需用户当次同意） | |
| 发布 | 未执行（仅本地提交，需用户当次同意） | |
| 发布后验证 | 未执行 | |

本任务记下的范围外问题：无。

首版交付后需求回写 `prd.md`：本变更属首版七个变更之一（`roadmap.md` 第 5 项），不追加新需求行；首版交付前暂不回写。
