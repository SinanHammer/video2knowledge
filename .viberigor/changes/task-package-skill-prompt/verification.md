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
| 3.1 | `npm test` | 43 files / 473 passed / 3 skipped | 全量回归无新增失败 |
| 3.1 | `npm run lint`、`npm run typecheck` | 退出 0 | Prettier 格式已修正后复跑通过 |
| 3.1 | `npm run make` | 成功生成 `out/make` | 先关闭运行中的 `out/video2knowledge-win32-x64/video2knowledge.exe`（锁定 `app.asar`）后成功 |
| 3.1 | 提示词长度测量（`resources/processing-rules` + 40 分钟 5000 cue 样例首块） | 规则 4528 + 模板 731 + 清单 432 + 视频信息约 300 + 首块字幕 70343 ≈ 76k 字符 | 固定规范约 6k 字符；即使最大样例块也在剪贴板 1 MB 上限内 |

## 规格一致性

## 回归验证

## 审查

## QA

## 验收条件

## 未覆盖的范围

## 交付
