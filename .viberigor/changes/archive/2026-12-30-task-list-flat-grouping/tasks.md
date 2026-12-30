# Tasks

## 1. 测试先行：平铺列表契约

- [x] 1.1 改写 `task panel list organization` 分组相关用例为平铺列表契约（已完成：旧实现下新断言先红——`task-group` 节点 3 个预期 0）
  - Files: `tests/unit/renderer-task-panel.test.ts`
  - Steps: 删除 `groupHeaders()` 辅助函数；将 `groups by main category with uncategorized last and remembers collapse only in the panel session` 改写为平铺用例，断言无 `[data-testid="task-group"]` / `[data-testid="task-group-header"]` / `[data-testid="task-group-items"]`，任务按钮顺序为 `createdAt` 倒序（Alpha 1、未分类 1、Beta 1、Alpha 2），状态筛选后为 Alpha 1、Beta 1，清空筛选恢复全部 4 项且顺序不变；运行目标测试确认在旧实现下失败。
  - Verify: `npm test -- --runTestsByPath tests/unit/renderer-task-panel.test.ts -t "task panel list organization"` 新断言在旧实现下失败（先红）

## 2. 最小实现：移除分组渲染与样式

- [x] 2.1 `renderTasks()` 平铺渲染并删除折叠状态（已完成：定向测试 4 项通过转绿；`renderTasks` 副作用调用顺序保留）
  - Files: `src/renderer/task-panel.ts`
  - Steps: 删除 `collapsedGroups` 声明；把 `renderTasks()` 的分组 `Map`/`sortCategoryNames`/分组头构建循环替换为对 `filterTasks()` 直接调用 `renderTaskItem(task)` 并追加到 `list`；保留 `syncFilterControls()`、`renderSkipped()`、`renderActionBar()`、`renderPartPanel()` 调用。
  - Verify: `npm test -- --runTestsByPath tests/unit/renderer-task-panel.test.ts -t "task panel list organization"` 通过（转绿）

- [x] 2.2 删除分组样式（已完成：CSS 无 `task-group` 命中；lint 退出 0）
  - Files: `src/renderer/styles.css`
  - Steps: 删除 `.task-group`、`.task-group-header`、`.task-group-header::before`、`.task-group-header[aria-expanded='false']::before`、`.task-group-items` 规则块，保留 `.task-list` 与 `.task-item-row` 样式。
  - Verify: `grep -n "task-group" src/renderer/styles.css` 无输出；`npm run lint` 退出 0

## 3. 文档与规格回写

- [x] 3.1 同步 PRD、架构、元数据规格描述（已完成：PRD R15/界面流程、架构两处、元数据规格简介、baseline 注明；grep 仅历史归档保留原措辞）
  - Files: `.viberigor/artifacts/project/product/prd.md`、`.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/specs/bilibili-video-metadata/spec.md`、`.viberigor/artifacts/project/context/baseline.md`
  - Steps: 把 PRD R15 与界面流程两处「按主分区折叠分组」、`architecture.md` 两处、`bilibili-video-metadata/spec.md` 简介「按分区整理」改为平铺展示 + 下拉筛选描述；`baseline.md` 中历史变更的分组描述保留为历史事实并注明本次变更已取消分组。
  - Verify: `grep -rn "按主分区折叠分组" .viberigor/artifacts .viberigor/specs` 仅命中历史归档说明
  - No test needed: 仅文档措辞更新

## 4. 集成检查

- [x] 4.1 全量回归与构建检查（已完成：58 文件 926 通过/3 跳过/0 失败；lint/typecheck/make 退出 0）
  - Files: 无
  - Steps: 运行全量测试、lint、typecheck、make。
  - Verify: `npm test -- --maxWorkers=1 --testTimeout=30000`、`npm run lint`、`npm run typecheck`、`npm run make` 全部退出 0
