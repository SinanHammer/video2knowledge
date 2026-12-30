# Design

## Context

- 当前 `src/renderer/task-panel.ts` 的 `renderTasks()`（约 3794–3843 行）先 `syncFilterControls()`，再对 `filterTasks()` 的结果按 `taskCategory(task)` 进行 `Map` 分组，遍历 `sortCategoryNames()` 渲染 `li.task-group > button.task-group-header` 与 `ul.task-group-items`；折叠态由内存 `collapsedGroups: Set<string>`（约 677 行）维护。
- 筛选控件（约 978–1059 行）已包含搜索、主分区、子分区、状态下拉和「清空筛选」，与分组头表达的主分区信息重复。分组头还带来额外的折叠/展开状态与 DOM 层级。
- 归档经验 `.viberigor/changes/archive/2026-12-28-bilibili-style-layout/knowledge.md`：样式与 DOM 改动尽量只动必要选择器，且 renderer 单测（jsdom）不能验证视觉效果，因此本次只做 DOM 级删除和样式清理，不引入新样式或视觉重排。
- 归档经验 `.viberigor/changes/archive/2026-12-27-task-management-metadata/knowledge.md`：列表渲染涉及异步刷新与状态对账，因此必须保留 `renderTasks()` 中的 `renderSkipped()`、`renderActionBar()`、`renderPartPanel()` 调用时序，不改变筛选与刷新链路。
- 正式规格 `.viberigor/specs/local-task-workspace/spec.md` 的 `Task list supports local search, filters, and category grouping`（311–335 行）以及 `prd.md` R15、`architecture.md` 均明确写了「按主分区折叠分组」，需要随本次变更同步移除该需求层描述。

## Goals / Non-Goals

**Goals:**

- 任务列表以单层平铺呈现所有通过搜索/筛选的任务项，分区筛选只由现有「主分区/子分区」下拉承担。
- 保持 `createdAt` 倒序与全部既有筛选/搜索/任务项行为不变。

**Non-Goals:**

- 不新增分区标签栏或其他筛选控件（用户已明确选择「只删掉列表分组，保留现有下拉筛选」）。
- 不改变任何 IPC、任务存储、外部接口或详情区行为。
- 不做视觉重设计（沿用现有 `.task-item-row` 卡片样式与间距）。

## Impact Analysis

- **Direct changes**:
  - `src/renderer/task-panel.ts`：删除 `collapsedGroups` 状态与 `renderTasks()` 中的分组/折叠渲染；平铺追加 `renderTaskItem(task)`。
  - `src/renderer/styles.css`：删除 `.task-group`、`.task-group-header`、`.task-group-items`（含 `::before` 折叠箭头）样式块。
  - `tests/unit/renderer-task-panel.test.ts`：改写 `task panel list organization` 中的分组头/折叠用例，移除 `groupHeaders()` 辅助函数；补充断言无分组节点且平铺顺序正确。
  - 文档同步：`prd.md`、`architecture.md`、`.viberigor/specs/bilibili-video-metadata/spec.md`（简介措辞），以及 `.viberigor/changes/task-list-flat-grouping/specs/local-task-workspace/spec.md`。
- **Upstream / downstream and interfaces**: 无公共契约、IPC 通道或 `data-testid` 契约变化；移除 `task-group*` 测试选择器属于本变更明确范围（已在归档设计 2026-12-27-task-management-metadata 的内部选择器清单中）。
- **Existing data and state**: 无持久化数据、缓存或配置变化；`collapsedGroups` 仅当前面板内存态，随删除消失。

## Decisions

1. **删除分组渲染而非把分组头改成标签**：用户已选择只删分组、保留下拉筛选；平铺是最小且无重复控件的做法。放弃「可点击分区标签行」——它虽更直观，但会新增控件与测试范围，超出用户选择。
2. **平铺顺序直接沿用 `filterTasks()` 返回顺序**：`filterTasks()` 按 `tasks` 数组原顺序过滤，`tasks` 来自 `listTasks()` 的 `createdAt` 倒序；不再按分区排序。放弃按主分区排序——那仍是变相分组，违背平铺目标。
3. **保留 `renderTasks()` 末尾的副作用调用顺序**：`renderSkipped()`、`renderActionBar()`、`renderPartPanel()` 原样保留，避免影响详情、跳过记录与分 P 选择态。

## Compatibility

- 渲染层 DOM 结构变更，仅移除分组包裹层；`task-item`、`task-item-meta`、`task-item-video-title`、`task-search`、`task-filter-*` 等既有选择器不变。
- 无存量数据迁移；旧任务记录与 `task.json` 格式不变。
- `prd.md` R15 与正式规格按本次变更同步更新，避免文档落后于代码。

## Regression Scope

- `tests/unit/renderer-task-panel.test.ts`：搜索、主/子分区筛选联动、状态筛选、清空筛选、任务项标签/meta、重命名/删除操作栏、分 P 选择面板。
- `tests/integration/local-scaffold-flow.test.ts` 与其余全量测试。
- `npm run lint`、`npm run typecheck`、`npm run make`。

## Rollback

- 纯本地渲染层改动，无数据迁移；回退只需撤销本次提交的代码与样式改动，并回写文档描述即可恢复分组显示。

## Risks / Trade-offs

- 风险：移除分组后用户短期内失去「按分区快速折叠」能力 → 应对：分区筛选下拉仍可用，且本次改动是用户明确要求。
- 风险：现有测试中对 `task-group-header` 的依赖需要逐处改写，可能遗漏断言 → 应对：先改写测试使新断言在旧实现下失败，再实现，并跑全量测试与 lint/typecheck。

## Open Questions

- None
