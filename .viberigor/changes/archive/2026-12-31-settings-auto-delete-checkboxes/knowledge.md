---
modules: [renderer/settings-panel]
tags: [settings-panel, checkboxes, change-即保存, concurrency-guard, sequence-number, stale-response, testid-cleanup]
problem_type: 缺陷
---

# 经验记录：settings-auto-delete-checkboxes

## 现象

设置面板「处理完成后自动删除」由 `<select multiple>` 改为 4 个复选框后，阶段 5 独立代码审查发现一个并发缺陷（W1）：每个复选框 change 即发起一次全量保存请求，快速连续勾选时两个 `setAutoDeleteSettings` 请求在途，**后发出但先返回的旧载荷会覆盖内存设置并显示「已保存」**，用户看到的勾选状态与已持久化的值可能不一致（典型的「后返回者赢」）。

## 根因

- change-即-保存模式下，每次请求的载荷是"发出时刻"的内存快照；Electron IPC 往返耗时不可控，多个请求并发时完成顺序与发出顺序无保证，旧快照后到达即覆盖新值。
- 审查前实现里 `saveAutoDelete` 的 `.then` 无条件 `applyPartial` + `setStatus('已保存')`，没有任何"该响应还有效"的判断。
- 同源缺口（S1/S2）：保存失败只写错误文案，但缺少「失败后内存设置不被更新」的断言用例，若将来有人改成先写内存后请求，该回归无法被测试捕捉。

## 失败的尝试

- 无（审查一次性定位，修复方案直接通过）。

## 有效的方案

- **请求序号守卫**：`settings-panel.ts:254` 在 `renderFullPanel` 作用域维护 `autoDeleteSaveSeq`，每次发起保存自增并捕获当前序号；`.then` 首行 `if (seq !== autoDeleteSaveSeq) return;` 丢弃过期响应，不应用载荷、不改状态。新增请求天然自增，无需显式锁。
- 守卫有效性经过实证而非推断：注释掉守卫 → 新回归用例「连续勾选时丢弃过期响应」失败 → 恢复守卫 → 通过。
- 失败态用例（S1/S2 同源）：「自动删除保存失败时显示 `code: message` 且不更新内存设置」，把内存不被污染的承诺变成可回归断言。
- testid 策略：按复选框拆分 `settings-auto-delete-{video,subtitles,package,final-note}`，废弃的 `settings-auto-delete-types` 仅单测引用（`rg` 全仓核对），改名无跨层涟漪；`select[multiple]` 的 CSS 死规则一并删除并 `rg` 验证无残留。
- 既有代码同款模式留档不动：`settings-panel.ts:323` 起 `applyPartial` 也是「后返回者赢」，但不在本变更 diff 内，记入审查节备注，另开任务处理。

## 验证证据

- 有效性验证（守卫被注释时失败、恢复后通过）：「连续勾选时丢弃过期响应」用例。
- 修复后定向 `tests/unit/renderer-settings-panel.test.ts` 9/9 通过。
- 全量 `npx vitest run` 58 文件 939 通过 / 3 跳过 / 0 失败；`npm run lint`、`npm run typecheck` 退出 0。
- 提交：`7b6b964`（阶段 4 实现）、`1d65c0a`（阶段 5 守卫与用例）、`ba3312f`（阶段 6 规格同步与交付）。

## 预防

- 凡是「每次用户动作即发起请求、响应异步落回 UI」的交互（change-即-保存、防抖搜索、分页切换），实现时默认按"响应可能乱序到达"设计：加请求序号/资源版本号，`.then` 里先验序再应用；不要假设 IPC/HTTP 往返顺序。
- 审查「change-即-保存」类改动时，固定问一句：连续两次触发、第二次响应先到，UI 会显示什么？有对应回归用例吗？
- 失败态路径至少一条「显示错误 + 内存不被污染」的断言用例，防止「乐观更新」悄悄溜进保存路径。
- 存量代码里发现同型缺陷（本例 `applyPartial`）：不在本 diff 内就不顺手改，写进审查记录并走范围外问题清单，避免变更范围漂移。
