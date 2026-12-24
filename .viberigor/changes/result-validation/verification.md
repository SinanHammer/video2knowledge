# 验证记录：result-validation

任务起点提交：415a8e3

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 1.1 | `npm test -- result-contracts`、`npm run typecheck` | 3/3 通过，typecheck 退 0 | 错误码表、1 MiB 上限、三行头部解析与 IPC 返回形状 |
| 1.2 | `npm test -- result-processor`、`npm run typecheck` | 6/6 通过，typecheck 退 0 | 四类锚点、固定致命优先级、幂等、1 MiB/5000 cue 实测 6.6ms（<1s）；头部不叠加 |
