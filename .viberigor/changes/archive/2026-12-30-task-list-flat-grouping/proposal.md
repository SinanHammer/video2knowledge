# Proposal

## Why

当前任务列表按主分区（如「科技数码」「人工智能」「知识」等）折叠分组显示。用户反馈这与筛选区里已有的「主分区」下拉筛选功能重复，且分组会让列表显得破碎、难以一次性浏览所有筛选结果。改为平铺显示，配合现有的下拉筛选（主分区/子分区/状态/搜索）足以满足定位任务的需求，界面更简洁。

不改的后果：保留重复的分组与筛选，用户体验不一致，分组折叠/展开会干扰快速浏览。

## Classification

- **Type**: refactor
- **Level**: L2（复杂度 C1、风险 R1）。仅改动渲染层展示逻辑，不涉及 IPC、持久化、外部接口或核心链路；现有单元测试已覆盖分组/筛选/搜索行为，改动后需同步修改测试，回归风险可控。

## What Changes

1. **`src/renderer/task-panel.ts`** `renderTasks()`：删除分组逻辑，改为直接按 `filterTasks()` 结果顺序平铺渲染任务项；删除 `collapsedGroups` 折叠状态与相关事件处理；删除分组头（`task-group-header`）渲染。
2. **`src/renderer/styles.css`**：删除 `.task-group`、`.task-group-header`、`.task-group-items` 相关样式。
3. **`tests/unit/renderer-task-panel.test.ts`**：改写 `task panel list organization` 测试套件——删掉依赖分组头/折叠的断言与辅助函数 `groupHeaders()`，改为断言平铺顺序、筛选与搜索行为不变。
4. **文档回写**：`prd.md` R15 与界面流程两处「按主分区折叠分组」；`architecture.md` 两处；`bilibili-video-metadata/spec.md` 简介中「按分区整理」措辞 —— 同步改为平铺 + 下拉筛选描述。

## Existing Behavior To Preserve

- 搜索（标题/自定义名/BV/UP 主/标签/分区名，不区分大小写）功能与交互不变。
- 主分区/子分区/状态下拉筛选、清空筛选按钮的功能与交互不变。
- 任务项内部结构：标题、父视频标题行、meta（子分区、标签）不变。
- 任务项点击打开详情、选中态、操作栏（重命名/删除）不变。
- 列表整体顺序：仍按 `createdAt` 倒序（`listTasks()` 返回的原顺序），不因去分组重排。
- 详情区、浏览器面板、设置等其它区域完全不受影响。

## Acceptance Criteria

1. 任务列表渲染为单层 `<ul>` 平铺，无 `task-group` / `task-group-header` / `task-group-items` 节点。
2. 现有搜索、主分区筛选、子分区筛选、状态筛选、清空筛选在 DOM 测试中仍全部通过，筛选结果数量与内容不变。
3. 任务项顺序仍为 `createdAt` 倒序，且去掉分组后不发生额外重排。
4. 所有既有单元测试（除被删/改的分组相关用例）通过；`npm run lint`、`npm run typecheck`、`npm run make` 退出码 0。
5. 文档（PRD/架构/规格）中关于「按主分区折叠分组」的描述已同步更新为平铺+下拉筛选。

## Capabilities

### New Capabilities

- None

### Modified Capabilities

- `local-task-workspace`（任务列表渲染与筛选交互）：删除「按主分区折叠分组」行为，改为平铺展示，筛选交互保持。

## Impact

- 直接改动：`src/renderer/task-panel.ts`、`src/renderer/styles.css`、`tests/unit/renderer-task-panel.test.ts`、文档三处。
- 无外部调用方、定时任务、第三方库版本受影响。
- 需求目录归档时需更新 `roadmap.md` 状态（本变更为首版建设后的新增变更，已按 roadmap 顺序排期）。