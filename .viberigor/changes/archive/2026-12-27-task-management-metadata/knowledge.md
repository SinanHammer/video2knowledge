---
modules: [renderer/task-panel, main/task-orchestration, integration/local-scaffold-flow]
tags: [async-race, stale-response, metadata-backfill, renderer, test-cleanup]
problem_type: 缺陷
---

# 经验记录：task-management-metadata

## 现象

1. 选中任务后在飞的重命名、删除或「刷新信息」请求，在用户切换到另一个任务后才返回时，旧版本的渲染层按请求 token、`activeTaskId`、`stateEpoch` 直接丢弃成功响应：删除成功却留下幽灵任务，重命名成功列表仍显示旧名；失败的刷新响应还会写入新任务的错误区。
2. `tests/integration/local-scaffold-flow.test.ts` 在 `tasks:list` 返回后立即清理临时任务根目录，偶发 `ENOTEMPTY`，因为 `tasks:list` 已非阻塞调度后台元数据队列，队列在清理后仍在写盘。

## 根因

1. 用“当前视图是否还是同一个请求”来决定是否对账服务端已成功的结果。服务端删除/重命名是已生效的持久操作，本地列表必须无条件对账并与旧列表响应隔离；只有错误提示和当前详情渲染才应归属当前选中的任务。此外删除/重命名成功路径不应无条件 `resetActionState()`，否则会清掉用户正在新任务上进行的编辑或确认状态。
2. 后台元数据写盘是 `tasks:list` 返回后的异步副作用，测试只等待 IPC 响应，没有等待编排队列空闲就清理目录。

## 失败的尝试

把成功分支保留在 `activeTaskId === taskId && requestToken === actionRequestToken` 校验之后。看上去能防过期响应，但删除了“已成功就必须落地到本地状态”的事实，问题只是从“迟到响应写错界面”变成“迟到响应丢失对账”。

## 有效的方案

1. `submitRename`/`confirmDelete` 的成功回调先无条件对账本地列表（登记 `deletedTaskIds` 或更新对应列表项、必要时调用 `refreshList`），再仅在目标仍是当前任务时更新详情与动作状态；刷新失败只在 `activeTaskId === taskId` 时写错误区，遇到删除态（`deletedTaskIds` 或 `TASK_NOT_FOUND`）静默移除并刷新列表。
2. 编排层测试辅助 `settle()` 同时等待阶段链与后台元数据队列空闲；集成测试在清理临时目录前先 `await orchestration.settle()`。

## 验证证据

- `tests/unit/renderer-task-panel.test.ts` 新增 3 项回归测试（切换任务后晚到的刷新失败、删除成功、重命名成功），修复前失败、修复后通过；该文件 62 项全部通过。
- `tests/integration/local-scaffold-flow.test.ts` 连续 10 次通过；全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 48 文件、564 通过、3 跳过、0 失败（提交 `6ca17d3`）。

## 预防

- 对于“服务端已成功、本地必须对账”的异步操作，交换顺序：先无条件对账持久状态，再按当前选中/请求归属决定是否更新界面提示与详情态。
- 任何会在响应后继续写盘的后台队列，都应提供可等待的 `settle()` 并在测试清理临时目录前调用。
