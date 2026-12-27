# 验证记录：task-package-skill-prompt

任务起点提交：6e678fc

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/evidence-contracts.test.ts tests/unit/evidence-package.test.ts`（实现前） | 3 failed | 新增断言先失败：版本仍为 `1.0.0`、规则缺新章节、模板缺 v0.6 结构 |
| 1.1 | `npx vitest run tests/unit/evidence-contracts.test.ts tests/unit/evidence-package.test.ts`（实现后） | 11 passed | 版本 `1.1.0`、镜像一致、新规则/模板/清单断言通过 |
| 2.1 | `npx vitest run tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts`（实现前，临时换回旧 `package-prompt.ts`） | 4 failed | 旧实现缺自检清单段、未读 `checklist.md`，新断言失败 |
| 2.1 | `npx vitest run tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts`（实现后） | 12 passed | 拼装顺序为规则 → 模板 → 自检清单 → 视频信息 → 本块证据；缺 `checklist.md` 返回 `PACKAGE_UNREADABLE` |

## 规格一致性

## 回归验证

## 审查

## QA

## 验收条件

## 未覆盖的范围

## 交付
