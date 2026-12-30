---
modules: [renderer/task-panel]
tags: [task-list, grouping-removal, flat-list, spec-rename, workspace-hygiene, subagent-unavailable]
problem_type: 流程
---

# 经验记录：task-list-flat-grouping

## 现象

1. 任务列表按主分区折叠分组与上方筛选区的「主分区」下拉功能重复，用户要求删掉分组改为平铺；分组逻辑在 `renderTasks()` 内层，删除时容易破坏 `renderSkipped()`/`renderActionBar()`/`renderPartPanel()` 副作用时序。
2. 开始动手时工作区已堆着两组未提交的完整变更（settings-enhancement、task-cleanup-auto-delete-video，其中 `src/main/index.ts` 一度呈现语法损坏），与本次改动叠加在同一批文件上。
3. 规格同步时把正式规格需求标题顺手改成 `...flat display`，但 delta 里 MODIFIED 用的还是旧标题，两边不一致。
4. 独立审查子 agent 因审查模型账号冷却（恢复时间次日）直接失败。

## 根因

1. 分组/折叠是渲染层纯展示状态（`collapsedGroups` 仅面板内存），与筛选、刷新、对账链路解耦，属可整块摘除的逻辑。
2. 前序执行段完成但未提交，导致本变更与既有改动难辨归属、全量门禁被既有语法错误阻塞。
3. 修改类 spec delta 按 merge 规则按标题整块匹配，同步阶段不能单方面改语义（标题）；改名必须走 RENAMED。

## 失败的尝试

- 先在各文件上精确「撤销本次改动→提交既有变更→重放本次改动」三段式：可行但要在三个文件上精确重放两次，成本高且易错。
- 直接在共享测试文件上与既有改动混提：不可行，会把未确认的几百行既有测试改动一起带进本次提交。

## 有效的方案

- 顺序反转：先把本次已做的改动从共享文件中逐处还原（编辑工具精确替换回原文），提交既有两组变更（`15f67e2`），再把本次改动原样重放并从头走红→绿。工作区干净后所有验证结果才可信。
- delta 同步按「改名 → 修改」两步表达：MODIFIED 用新标题整块替换 + RENAMED 记录 FROM/TO；原标题改动经用户裁决后再落。
- 子 agent 不可用时按 Engine 降级主执行者自查，并在 verification.md 里写明降级原因和恢复时间，留用户复核入口。

## 验证证据

- 定向：`npm test -- tests/unit/renderer-task-panel.test.ts -t "task panel list organization"` 先红（`task-group` 节点 3≠0）后绿（4 项通过）。
- 全量：58 文件 926 通过/3 跳过/0 失败；lint/typecheck/make 退出 0；提交信息检查 `--range 15f67e2..HEAD` 退出 0。
- grep：`src/` 无 `task-group`/`collapsedGroups` 残留；tests 仅剩负向断言。

## 预防

- 会话开始发现工作区有大量非本次改动时，先停下确认归属与提交时机，不要在脏工作区上叠加验证结论（本变更方案设计阶段就该识别）。
- 规格同步阶段发现想改 delta 已确认内容（含标题）时，停下来问用户；同步只落已确认的设计。
- 长任务把「阶段产物按阶段提交」执行到位，避免多执行段产物堆在同一个工作区。
