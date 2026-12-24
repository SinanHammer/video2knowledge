# 验证记录：result-validation

任务起点提交：415a8e3

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 1.1 | `npm test -- result-contracts`、`npm run typecheck` | 3/3 通过，typecheck 退 0 | 错误码表、1 MiB 上限、三行头部解析与 IPC 返回形状 |
| 1.2 | `npm test -- result-processor`、`npm run typecheck` | 6/6 通过，typecheck 退 0 | 四类锚点、固定致命优先级、幂等、1 MiB/5000 cue 实测 6.6ms（<1s）；头部不叠加 |
| 1.3 | `npm test -- result-validation-flow`、`npm test -- --maxWorkers=4`、`npm run lint`、`npm run typecheck` | 8/8 通过；全量 269/269；lint/typecheck 退 0 | 草稿不设 running、旧笔记归档与 superseded、失败态重试、证据版本失效、包哈希校验、notes/final.md 写失败与 task.json 写失败回滚、归档失败、busy lane 并发 |
| 2.1 | `npm test -- ipc-security`、`npm run typecheck` | 11/11 通过，typecheck 退 0 | 两条 `results:*` 通道、preload 白名单、`tasks:get` 的 `userResultText` 兄弟字段、origin/taskId/类型/1 MiB 守卫 |
| 2.2 | `npm test -- renderer-task-panel`、`npm run typecheck`、`npm run lint` | 16/16 通过，typecheck/lint 退 0 | 仅 package=succeeded 显示结果编辑区；保存/校验按钮；失败错误码/消息/重试动作；validated 显示笔记路径/校验摘要/重新校验；轮询复用同一 textarea DOM 节点保活草稿 |
