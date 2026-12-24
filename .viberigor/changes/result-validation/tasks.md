# Tasks

进度只认 `[x]`。每个任务一轮："先写会失败的测试 → 实现 → 运行 Verify → 记录 → 打勾 → 提交"。L3 检查点：CP1（任务组 1 结束，结果处理与状态机）、CP2（任务组 2 结束，UI、IPC 与端到端），到达时停下确认并记录代码恢复点。

## 1. 结果契约、纯函数与编排状态机（CP1）

- [x] 1.1 结果错误码表与 IPC 返回契约
  - Files: `src/shared/result-contracts.ts`、`tests/unit/result-contracts.test.ts`
  - Steps: 先写失败测试（六类校验码 `EMPTY_RESULT`/`NO_TIME_ANCHOR`/`INVALID_ANCHOR_SECONDS`/`UNKNOWN_EVIDENCE_ID`/`WRONG_BVID`/`PACKAGE_REVISION_CHANGED` 与编排码 `INVALID_RESULT`/`RESULT_TOO_LARGE`/`RESULT_WRITE_FAILED`/`PACKAGE_ARCHIVE_FAILED`/`PACKAGE_NOT_READY`/`PACKAGE_VERIFY_FAILED` 均存在且 `code`/`message`/`retryAction` 非空、不含绝对路径；`MAX_RESULT_BYTES=1048576`；`ValidationSuccess`/`ValidationFailure`/`SaveUserResultResult`/`GetTaskResult`/`ValidateAndCompleteResult` 形状与 `parseFinalNoteHeader`/`buildFinalNote` 三行固定头部一致）→ 实现 → 运行 `npm test -- result-contracts`
  - Verify: `npm test -- result-contracts` 全通过；`npm run typecheck` 退 0

- [ ] 1.2 结果最小完成校验纯函数与性能基准
  - Files: `src/pipeline/result-processor.ts`、`tests/unit/result-processor.test.ts`
  - Steps: 先写失败测试（`validateResult` 空内容 `EMPTY_RESULT`；四类锚点：BVID `?t=<正整数>` 原文及 `[text](url)` 链接形式、当前 `knownCueIds` 的 `[T<ep2>-<6位ID>]`、独立 `HH:MM:SS`/`MM:SS`；固定致命优先级 `WRONG_BVID` > `INVALID_ANCHOR_SECONDS`(BVID URL) > `UNKNOWN_EVIDENCE_ID` > `INVALID_ANCHOR_SECONDS`(时间标记)，忽略 `12:99:56`/`99:99:99` 等非法分秒；`durationSeconds=null` 时 BVID URL `t` 返回 `PACKAGE_NOT_READY`；`anchorCount` 去重且同输入同 revision 幂等；`buildFinalNote` 剥离同形旧头部后不叠加；1 MiB 文本 + 5000 cue 校验耗时 < 1 秒并输出实测值）→ 实现 → 运行 `npm test -- result-processor`
  - Verify: `npm test -- result-processor` 全通过且输出实测耗时；`npm run typecheck` 退 0
  - Depends on: 1.1

- [ ] 1.3 编排保存草稿、校验完成、回滚与版本失效
  - Files: `src/main/task-orchestration.ts`、`tests/integration/result-validation-flow.test.ts`
  - Steps: 先写失败测试（`saveUserResult` 原子写 `result/user-result.md`、设 `manual=needs_user`/`result=needs_user`/`result.status=awaiting_result`/`result.validation=null`/`paths.result`/`result.userResultPath`、不设 `running`、不写最终笔记，已 `validated` 时归档旧笔记并 `superseded` 旧 artifact；`validateAndComplete` 写盘前核对 `package` 阶段 `succeeded`、全部 package 文件 SHA-256 与 `source.json` 版本/指纹、磁盘旧版本三项守卫，失败态重试不误报 `PACKAGE_REVISION_CHANGED`；成功写带三行头部的 `notes/final.md` 与 `current` `final-note` artifact、设 `validated`；失败保留草稿写 `result` 阶段错误码与 `finishedAt`、不写最终笔记；写 `task.json` 失败时从精确归档路径回拷旧笔记并恢复草稿返回 `RESULT_WRITE_FAILED`；归档失败返回 `PACKAGE_ARCHIVE_FAILED` 且不写文件；`commitPackage` 版本回退把旧 `final-note` artifact 标 `superseded`；`busy` lane 并发返回 `STAGE_BUSY` 且 `finally` 仅 `releaseLane`）→ 实现 → 运行 `npm test -- result-validation-flow`
  - Verify: `npm test -- result-validation-flow` 全通过；`npm test -- subtitle-package-flow task-orchestration` 全通过；`npm run typecheck` 退 0
  - Depends on: 1.1, 1.2

## 2. IPC、界面与端到端（CP2）

- [ ] 2.1 两条结果 IPC 通道、preload 白名单与 tasks:get 兄弟字段
  - Files: `src/main/ipc.ts`、`src/preload/index.ts`、`tests/integration/ipc-security.test.ts`
  - Steps: 先写失败测试（`results:saveUserResult`/`results:validateAndComplete` 经 `trusted(event,...)` 与 `TASK_ID_PATTERN` 校验，远端 sender 返回 `UNTRUSTED_SENDER`，非法 taskId 返回 `INVALID_TASK_ID`，非字符串返回 `INVALID_RESULT`，UTF-8 超 1 MiB 返回 `RESULT_TOO_LARGE` 且不写文件；`tasks:get` 与两条结果通道返回 `userResultText` 兄弟字段且 `task.json` 不含该字段；精确通道清单与 preload 方法名断言同步更新）→ 实现 → 运行 `npm test -- ipc-security`
  - Verify: `npm test -- ipc-security` 全通过；`npm run typecheck` 退 0
  - Depends on: 1.3

- [ ] 2.2 任务详情结果编辑区与草稿保活
  - Files: `src/renderer/task-panel.ts`、`tests/unit/renderer-task-panel.test.ts`、`tests/unit/renderer-app.test.ts`（若存在）
  - Steps: 先写失败测试（`TaskApi`/`ApplicationApi` 必填 `saveUserResult`/`validateAndComplete` 与 `withBrowserApi` mock 同步；仅 `package=succeeded` 显示 `result-input`/`result-save`/`result-validate`；`awaiting_result`/`invalid` 显示保存与校验按钮，错误码/消息/重试动作可见；`validated` 显示 `result-final-note`、`result-validation`、可编辑 `textarea` 与“重新校验”；轮询/状态刷新复用同一 `textarea` DOM 节点不丢草稿，切换任务时用 `userResultText` 回填）→ 实现 → 运行 `npm test -- renderer-task-panel`
  - Verify: `npm test -- renderer-task-panel` 全通过；`npm run typecheck` 退 0
  - Depends on: 2.1

- [ ] 2.3 外部边界守卫与全量回归清单
  - Files: `tests/integration/external-boundary.test.ts`、`.viberigor/changes/result-validation/verification.md`
  - Steps: 先写失败测试（新增 `src/shared/result-contracts.ts`、`src/pipeline/result-processor.ts` 未导入 `node:child_process`、不读取 Cookie，用户笔记按纯文本处理）→ 更新守卫列表 → 运行全量 `npm test -- --maxWorkers=4`、`npm run lint`、`npm run typecheck`、`npm run make`；填写 AC1–AC9 逐条证据、性能实测与真实网页人工粘贴验收清单；阶段 5 起点提交号写入 `verification.md`
  - Verify: 以上命令全部退 0；252 项既有测试不回归；`verification.md` 逐条给出 AC 证据与未覆盖范围
  - Depends on: 2.2
