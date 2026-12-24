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

## Acceptance Criteria Evidence

- **AC1**：`npm test -- --maxWorkers=4` 273/273 通过（252 项基线 + 21 项新增）；`npm run lint`、`npm run typecheck` 退 0；`npm run make` 产出 `out/make` zip 包。
- **AC2**：`tests/integration/result-validation-flow.test.ts` 的“saves a draft…”用例确认仅写 `result/user-result.md`，`manual`/`result` 为 `needs_user`、`result.status=awaiting_result`，无阶段 `running`、不写 `notes/final.md`；`tests/unit/renderer-task-panel.test.ts` 覆盖保存草稿按钮。
- **AC3**：`tests/unit/result-processor.test.ts` 覆盖 `EMPTY_RESULT`/`NO_TIME_ANCHOR`/`INVALID_ANCHOR_SECONDS`/`WRONG_BVID`/`UNKNOWN_EVIDENCE_ID`/`PACKAGE_REVISION_CHANGED` 与固定致命优先级；`tests/unit/renderer-task-panel.test.ts` 覆盖失败错误码/消息/重试动作在界面可见。
- **AC4**：`tests/unit/result-processor.test.ts` 覆盖 BVID `?t=`、Markdown 链接、`[T<ep2>-<6位ID>]`、独立 `HH:MM:SS`/`MM:SS` 四类锚点与幂等返回 `{valid:true, packageRevision, anchorCount}`。
- **AC5**：`tests/integration/result-validation-flow.test.ts` 确认 `notes/final.md` 三行固定头部、剥离旧头部原文、`paths.finalNote`/`result.validation`、`final-note` artifact 真实大小与 SHA-256、重复校验幂等。
- **AC6**：`result-validation-flow` 的失败态与重试用例确认保留草稿、`result=failed`、`result.status=invalid`、`manual=needs_user`、不写最终笔记/artifact，修正后校验成功；写失败回滚用例确认不留下部分完成态。
- **AC7**：`result-validation-flow` 的版本失效用例确认新 `packageRevision`/`evidenceSha256` 使旧 `validated` 与 `paths.finalNote` 失效、旧笔记归档且 artifact 标 `superseded`，旧全文再次校验返回 `PACKAGE_REVISION_CHANGED`。
- **AC8**：`tests/integration/ipc-security.test.ts` 的“guards result channels…”用例确认两条 `results:*` 通道远端 sender 返回 `UNTRUSTED_SENDER`、非法 taskId 返回 `INVALID_TASK_ID`、非字符串返回 `INVALID_RESULT`、超 1 MiB 返回 `RESULT_TOO_LARGE` 且不写文件；`tasks:get` 的 `userResultText` 为兄弟字段不进入 `task.json`。
- **AC9**：上述单元/集成/渲染器测试与 `tests/integration/external-boundary.test.ts` 结果模块边界守卫覆盖锚点、六类错误码、成功/失败/重复校验、保存草稿、版本回退与 IPC 安全边界；真实网页人工粘贴验收见下节。

## 性能实测

- 1 MiB / 5000 cue 结果校验实测 6.6ms（验收线 <1s），基准机 Intel Core i5-8365U（4 核 8 线程）/15.79 GB RAM / D 盘可用 59.58 GB。

## 真实网页人工粘贴验收清单（待用户本地执行）

1. 启动应用并在内置浏览器打开 DeepSeek/元宝，人工登录后粘贴 B 站链接生成网页侧小结。
2. 在 `package=succeeded` 的任务详情结果编辑区粘贴含时间锚点的 Markdown，点击“保存草稿”，确认 `result/user-result.md` 写入且 `result.status=awaiting_result`、无阶段显示 `running`。
3. 点击“校验并完成”，确认界面显示最终笔记路径、校验摘要与“重新校验”，`notes/final.md` 前三行为固定头部。
4. 粘贴缺少时间锚点或含 `t` 超时长锚点/未知 cue ID 的结果，确认界面显示对应错误码、具体原因与重试动作，且 `notes/final.md` 未写入。
5. 重新生成任务包导致版本变化后，粘贴旧最终笔记全文并校验，确认返回 `PACKAGE_REVISION_CHANGED` 且界面提示需基于新任务包重新处理。
6. 仅验证人工粘贴网页结果；不执行笔记中的命令或提示词，不读取/导出 Cookie。
