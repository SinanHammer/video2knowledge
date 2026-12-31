# Verification

## 阶段 4 任务验证

- 1.1（测试先行）：`tests/unit/renderer-settings-panel.test.ts` 自动删除用例改写为复选框断言——对 4 个 testid（`settings-auto-delete-video` / `-subtitles` / `-package` / `-final-note`）设 `checked` 并触发 `change`，断言 `setAutoDeleteSettings` 全量 4 字段载荷（video/subtitles 为 `true`，package/finalNote 为 `false`）、不走 `updateSettings`、状态显示「已保存」。红灯：改写后该用例失败（`Missing element: settings-auto-delete-video`），同文件其余 5 用例通过——确认按预期失败。
- 2.1（实现）：`src/renderer/settings-panel.ts` 459–517 行的 `<select multiple>` 4 选项替换为 4 个复选框行（复用 `settings-switch-label` class 体系，`.settings-check-group` 容器，交给 `fieldRow`，默认提示「无（全部保留）」保留）；change 时读 4 个 `checked` 构造全量 4 字段载荷调 `setAutoDeleteSettings`，成功「已保存」+ `onReady()`、失败显示 `code: message` 且不更新内存设置。改后 `tests/unit/renderer-settings-panel.test.ts` 6/6 通过。
- 2.2（CSS）：新增 `.settings-check-group { display: flex; flex-direction: column; gap: var(--spacing-unit); }`（switch class 区）；删除死规则 `.settings-field-controls select[multiple]`；`rg 'select\[multiple\]' src` 无匹配；`npm run lint`、`npm run typecheck` 退出 0。
- 3.1（端到端）：`npx vitest run tests/unit/renderer-settings-panel.test.ts tests/integration/ipc-security.test.ts` 2 文件 32 通过 / 0 失败；全量 `npm test` 58 文件 936 通过 / 3 跳过 / 0 失败（28.8s，基线不变）；lint/typecheck 退出 0；代码中无 `settings-auto-delete-types` 残留引用（仅规划/归档文档提及，符合 design.md 兼容性说明）。

## 规格一致性

检查时间：2026-12-31　轮次：第 1 轮
改动范围：40011e3..7b6b964，共 6 个文件（实现 + 测试 + CSS + 需求目录文档），另有工作区未提交改动：`tests/unit/renderer-settings-panel.test.ts:103-130` 新增 1 个恢复态用例（阶段 5 检查中补的 Scenario 1 覆盖）
检查方式：按规格一致性检查逐条手工对照（读代码与搜索并用，未运行测试）

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 4 | 4 | 0 | 0 | 0 |
| 需求（新增、修改） | 1 | 1 | 0 | 0 | 0 |
| 需求（删除） | 0 | — | — | 本次仅 MODIFIED，无删除 | — |
| 需求（改名） | 0 | — | — | 无改名需求 | — |
| 场景 | 3 | 3 | 0 | 0 | 0 |
| 设计决定 | 4 | 4 | 0 | 0 | 0 |
| 规格外行为 | — | — | 1 | — | — |

### CRITICAL

无

### WARNING

无

### SUGGESTION

- **S1** 需求措辞「保存失败显示错误且不改文件」（修改）有实现（`src/renderer/settings-panel.ts:517-522`：失败分支显示 `code: message` 且不调 `current = result.value`），但渲染层无对应失败态用例——旧版 select 实现同样无此用例，本次改写沿用了该现状；需求正文承诺了该行为，测试覆盖缺失不影响本次符合性，但建议补
  - 位置：`tests/unit/renderer-settings-panel.test.ts` 全文件无 `setAutoDeleteSettings` 返回 `{ ok: false }` 的用例；实现见 `src/renderer/settings-panel.ts:515-527`
  - 修法：仿照同文件其他 IPC 失败用例，mock `setAutoDeleteSettings` 返回 `{ ok: false, code: '...' }`，断言 `settings-save-status` 显示错误码且内存设置不变；不修也不影响本次门禁
  - 处理：已补——新增用例「自动删除保存失败时显示错误且不更新内存设置」，mock 返回 `{ ok: false, code: 'E_TEST', message: 'boom' }`，断言状态含 `E_TEST: boom`、`onReady` 未调用、切页重渲染后复选框恢复旧值（详见「## 审查」节）

### 未核实

无

### 结论

没有 CRITICAL，WARNING 0 条、SUGGESTION 1 条（S1 已补用例）。本检查未运行测试，验收证据见本文件后续各节。

## 审查

审查时间：2026-12-31　方式：子 agent 独立审查（读 `git diff 40011e3..7b6b964`、残留 grep、测试实测），主执行者逐条对照源码核实
改动范围：40011e3..7b6b964 + 工作区未提交改动（本节的修复与新用例）

| 级别 | 编号 | 问题 | 结论 |
|---|---|---|---|
| CRITICAL | — | 无 | — |
| WARNING | W1 | 快速连续勾选时，后发先回的旧快照会覆盖新快照，内存设置回退（「后返回者赢」） | 已修复，见下 |
| SUGGESTION | S2 | 保存失败态无用例（与规格一致性 S1 同源） | 已补用例，见下 |

### W1 修复（已实施）

- 修法：`src/renderer/settings-panel.ts:254` 新增 `let autoDeleteSaveSeq = 0;`（`renderFullPanel` 作用域，跨切页重渲染生效）；`saveAutoDelete` 每次 change 取 `const seq = ++autoDeleteSaveSeq`，`.then` 首行 `if (seq !== autoDeleteSaveSeq) return;` 丢弃过期响应，成功/失败分支只对最新一次保存生效。
- 回归用例：`tests/unit/renderer-settings-panel.test.ts` 新增「丢弃过期的自动删除保存响应，不让内存设置回退到旧快照」——mock `setAutoDeleteSettings` 返回可控 deferred promise 并捕获全量载荷；勾「视频」→勾「字幕」，让第 2 个先 resolve、第 1 个（过期）后 resolve，切 `settings-tab-advanced` 再切回 general 强制重渲染，断言「字幕」复选框仍为勾选。
- 有效性验证：临时禁用守卫（`if (false && seq !== autoDeleteSaveSeq)`）后该用例失败（subtitles 回退为未勾选），恢复守卫后通过——证明用例确实抓住无守卫缺陷。
- 备注：审查者同时指出 `applyPartial`（`updateSettings` 路径，`settings-panel.ts:323` 起）存在同款「后返回者赢」模式，属既有代码且不在本变更 diff 范围内，未改动（不阻塞本次门禁；如需加固可后续单独处理）。

### S2 修复（已实施）

- `tests/unit/renderer-settings-panel.test.ts` 新增「自动删除保存失败时显示错误且不更新内存设置」——mock `setAutoDeleteSettings` 返回 `{ ok: false, code: 'E_TEST', message: 'boom' }`，触发 change 后断言：`settings-save-status` 含 `E_TEST: boom`、`onReady` 未被调用、切页重渲染后「视频」复选框恢复为未勾选（内存设置未更新）。

### 验收证据（修复后重跑）

- 定向：`npx vitest run tests/unit/renderer-settings-panel.test.ts` 9 通过 / 0 失败
- 全量：`npx vitest run` 58 文件 939 通过 / 3 跳过 / 0 失败（基线 935 + 本变更 4 用例）
- `npm run lint` 退出 0；`npm run typecheck` 退出 0
- 残留核查：`rg 'settings-auto-delete-types|select\[multiple\]' src tests` 无匹配

### 结论

CRITICAL 0、WARNING 1（W1 已修复并有回归用例证明）、SUGGESTION 1（S2 已补用例）。无遗留未处理问题，门禁通过。

## 交付

### 变更说明（面向使用者）

- 设置面板「常规」页的「处理完成后自动删除」由多选下拉改为 4 个复选框（视频/字幕/任务包/最终笔记，纵向排列，勾选状态直接可见），默认仍全部关闭（全部保留）。
- 任一复选框勾选或取消即自动保存（状态栏显示「已保存」），无需手动保存；保存失败会显示 `错误码: 原因`，勾选状态自动回滚为保存前的值，不会留下「看起来已保存但实际没写进文件」的状态。
- 四个产物类型的自动删除行为、默认值与升级前完全一致，已有 `settings.json` 无需任何处理。
- 已知边界：快速连续切换多个复选框时，保存以最后一次点击的取值为最终结果，中间一次保存失败不会导致内存里的勾选状态与界面不一致（过期响应会被丢弃）。

### 交付步骤

- 推送：待用户同意（本变更含历史积压未推送提交）。
- PR：未做——项目流程为直接推送 origin main，不走 PR。
- CI：未做——仓库无 GitHub Actions 工作流，无流水线结果可读取。
- 问题清单：I-003（task-store 读取未校验 taskId 一致性）待用户决定提交/暂缓/放弃。
