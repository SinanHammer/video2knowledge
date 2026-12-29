# 验证记录：任务包提示词一键注入

任务起点提交：2de9658

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/browser-workspace.test.ts --testTimeout=30000`；`npm run typecheck`；`npm run lint` | 37 passed（37）；typecheck exit 0；lint exit 0 | 实现前新增 4 个用例全部失败（`h.workspace.injectPrompt is not a function`）；实现后通过：`injectPrompt` 顺序（写剪贴板→focus→可选 selectAll/delete→paste）、无活动/已销毁/缺方法/异常错误码、`clearProfile` 入 `enqueue` 串行；既有 33 项保持通过 |
| 1.2 | `npx vitest run tests/integration/package-prompt-ipc.test.ts tests/integration/ipc-security.test.ts tests/integration/external-boundary.test.ts --testTimeout=30000`；`npm run typecheck`；`npm run lint` | 41 passed（41，3 文件）；typecheck exit 0；lint exit 0 | 实现前 9 项失败（通道未注册、preload 缺 `injectPrompt`、通道白名单/方法表不匹配）；实现后通过：固定通道白名单（31 通道）、preload 精确方法表（含 `injectPrompt`，`allowed` 31 通道 invoke 31 次）、远端 sender `UNTRUSTED_SENDER` 且不写剪贴板/不 focus/selectAll/delete/paste、参数与 1 MB 上限、缺 browser/clipboard/无活动视图错误码、成功路径与 `clear` 仅严格 `true`；`external-boundary` 保持通过；检查点 1 完成 |
| 2.1 | `npx vitest run tests/unit/renderer-browser-panel.test.ts tests/unit/renderer-task-panel.test.ts tests/unit/renderer-login-panel.test.ts --testTimeout=30000`；`npm run lint`；`npm run typecheck` | 124 passed（124，3 文件）；lint exit 0；typecheck exit 0 | 实现前新增 17 个用例失败（缺注入/停止按钮与状态机）；实现后通过：按钮/聚焦提示显隐、1→N 顺序与 1000ms 间隔、进度/✓/完成态与「重新一键注入」、重新注入仅首块 `clear=true`、首块读取失败不发送清空、运行中复制控件禁用与复制忽略、停止/在途结果忽略/保留已完成标记、读取/注入失败与抛错错误码、任务切换（含切回旧任务与 null）重置、面板卸载清理定时器与在途结果、同一视图 loading/title 更新不取消、url/partitionKey/active=null 目标变化取消后续分块、复制/重来清除瞬时完成提示且重来保留重新注入状态；既有 26 项保持通过；检查点 2 完成 |

## 规格一致性

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|

## QA

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|

## 未覆盖的范围

## 交付

变更说明：待阶段 6 回写。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | | |
| PR | | |
| 合并 | | |
| 发布 | | |
| 发布后验证 | | |

本任务记下的范围外问题：无。
