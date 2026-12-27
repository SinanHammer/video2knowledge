# 验证记录：task-management-metadata

任务起点提交：86d51c1

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/task-schema.test.ts tests/unit/bilibili-zones.test.ts tests/unit/task-id.test.ts tests/unit/download-contracts.test.ts tests/integration/ipc-security.test.ts`；`npm run typecheck` | 5 个文件、35 项通过；typecheck 退出 0 | `main/ipc.ts` 改用共享 `isValidTaskId` |
| 1.2 | `npx vitest run tests/unit/bili-metadata-client.test.ts tests/unit/stage-worker.test.ts tests/unit/stage-worker-pipeline.test.ts tests/unit/download-contracts.test.ts tests/integration/external-boundary.test.ts`；`npm run lint`；`npm run typecheck` | 5 个文件、55 项通过；lint 与 typecheck 退出 0 | 为 union 新增分支同步收窄 `tests/integration/task-orchestration.test.ts` 的既有假 runner（Files 漏列） |
| 2.1 | `npx vitest run tests/integration/task-store.test.ts`；`npm run lint`；`npm run typecheck` | 17 项通过；lint 与 typecheck 退出 0 | 用 spy 模拟子文件删除失败与最终空目录 rmdir 失败，验证 `task.json` 最后删除及半删除边界 |
| 2.2 | `npx vitest run tests/integration/task-orchestration.test.ts`；`npm run lint`；`npm run typecheck` | 50 项通过；lint 与 typecheck 退出 0 | 既有请求顺序断言过滤新增 `fetch-metadata`；`settle()` 同时等待后台元数据队列空闲，覆盖删除/重命名/刷新/补齐/link 入队与并发写回 |
| 2.3 | `npx vitest run tests/integration/ipc-security.test.ts tests/integration/local-scaffold-flow.test.ts tests/integration/external-boundary.test.ts`；`npm run lint`；`npm run typecheck` | 3 个文件、31 项通过；lint 与 typecheck 退出 0 | 固定通道/preload 清单加入 3 个通道与 3 个方法；覆盖 origin、非法 id、重命名入参、错误透传、根目录不可用与 `tasks:list` 成功后非阻塞调度 |
| 3.1 | `npx vitest run tests/unit/renderer-task-panel.test.ts`；`npm run lint`；`npm run typecheck` | 40 项通过；lint 与 typecheck 退出 0 | 新增本地搜索/主分区/联动子分区/五态状态筛选/清空、按主分区折叠分组与 `task-item-meta`、`displayName` 优先标签与 tooltip；既有列表/阶段/结果测试全部回归 |
| 3.2 | `npx vitest run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts`；`npm run lint`；`npm run typecheck` | 2 个文件、75 项通过；lint 与 typecheck 退出 0 | 新增详情完整名称、元数据信息卡字段/占位/子分区缺失/简介 160 码点截断与切换重置/失败提示保留缓存/刷新按钮禁用与失败回载/独立 `metadataPollTimer` 摘要变化刷新与 120 秒无进展停止及手动恢复；浏览器面板测试补 `refreshTaskMetadata` 默认桩 |
| 3.3 | `npx vitest run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts`；`npm test -- --maxWorkers=1 --testTimeout=30000`；`npm run lint`；`npm run typecheck` | 定向 2 个文件、84 项通过；全量 47 个文件、558 项通过（3 skipped）；lint 与 typecheck 退出 0 | 新增选中任务操作栏、行内重命名（Enter/Esc/保存/取消/清空恢复默认/失败保留编辑态）、删除二次确认与 `DELETE_TASK_FAILED` 对账、`STAGE_BUSY` 保留确认态、列表请求 token+epoch 与 `deletedTaskIds` 过滤、详情请求 token/`activeTaskId`/epoch/删除态丢弃晚到响应及显式 `onActiveTaskChange(null, null)`；浏览器面板与测试桩补 `renameTask`/`deleteTask` |
| 4.1 | 人工核对三份文档与 `design.md` 契约及规格一致；`git diff --check`；`npm run lint`；`npm run typecheck` | 核对一致；`git diff --check` 仅 LF→CRLF 提示无错误；lint 与 typecheck 退出 0 | `architecture.md` 更新模块职责、数据流、`task.json`/`TaskSummary` 可选字段、3 个固定 IPC 通道与匿名元数据只读接口契约；`rules/project.md` 补外部接口范围与固定 IPC 约束；`prd.md` 补任务删除/重命名/元数据/筛选分组/信息卡范围、R13–R15 与界面说明；未改正式规格 |
| 5.1 | `npx vitest run tests/integration/task-management-flow.test.ts`；`npm run lint`；`npm run typecheck` | 3 项通过；lint 与 typecheck 退出 0 | 用真实 `TaskStore`、`TaskOrchestration`、`registerLocalIpc` 与可控假 runner 覆盖 link 成功触发元数据抓取落盘、`tasks:list` 立即返回且旧任务并发 1 FIFO 补齐、摘要字段搜索/分组/筛选、重命名持久化与清空恢复默认、运行中删除 `STAGE_BUSY`、完成后删除目录移除且在飞/排队元数据写回不重建、手动刷新失败保留缓存与阶段状态 |

## 规格一致性

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | | | | |
| 单元 | | | | |
| 集成 | | | | |
| 兼容性回归 | | | | |
| 端到端 | | | | |
| 性能与安全 | | | | |
| 提交信息 | | | | |

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|

## QA

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|

## 未覆盖的范围

## 交付

变更说明：

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | | |
| PR | | |
| 合并 | | |
| 发布 | | |
| 发布后验证 | | |

本任务记下的范围外问题：
