# 验证记录：self-contained-package-prompt

任务起点提交：187b559

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts`、`npx eslint src/main/package-prompt.ts tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts`、`npm run typecheck` | 2 文件 19 项通过；eslint 退出 0；tsc 退出 0 | 先写失败测试 8 项失败后实现；覆盖固定顺序自包含拼装、三份规则全文、全部 chunk、任意合法 `chunkIndex` 同 prompt、非整数/越界错误、缺文件/路径越界、1.2.0/1.1.0 旧包读取与 IPC 剪贴板写入 |
| 1.2 | `npx vitest run tests/unit/renderer-browser-panel.test.ts`、`npx eslint src/renderer/browser-panel.ts tests/unit/renderer-browser-panel.test.ts`、`npm run typecheck` | 36 项通过；eslint 退出 0；tsc 退出 0 | 先改提示文案断言见 2 项失败，再替换 `UPLOAD_SCOPE_HINT` 为自包含提示；复制/注入调用次数、`clear` 状态机与错误提示不变 |

## 规格一致性

待阶段 5 填写。

## 回归验证

待阶段 5 填写。

## 审查

待阶段 5 填写。

## QA

待阶段 5 填写。

## 验收条件

待阶段 5 填写。

## 未覆盖的范围

待阶段 5 填写。

## 交付

待阶段 6/7 填写。
