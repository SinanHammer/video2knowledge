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

检查时间：2026-12-27　轮次：第 1 轮
改动范围：86d51c1..6ca17d3，共 31 个文件（初查于 99debe5，其后两次提交稳定新增/关联测试，提交 `6ca17d3` 按审查意见修复渲染层跨任务响应归属，不改变需求/场景覆盖）
检查方式：按规格一致性检查逐条对照（`git diff 86d51c1..HEAD` 逐文件核对实现与测试，测试未运行）

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 10 | 10 | 0 | 0 | 0 |
| 需求（新增、修改） | 10 | 10 | 0 | 0 | 0 |
| 需求（删除） | 0 | 0 | 0 | 0 | 0 |
| 需求（改名） | 0 | 0 | 0 | 0 | 0 |
| 场景 | 30 | 30 | 0 | 0 | 0 |
| 设计决定 | 9 | 9 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

### CRITICAL

无

### WARNING

无

### SUGGESTION

无

### 未核实

无

### 结论

没有 CRITICAL，WARNING 0 条、SUGGESTION 0 条。本检查未运行测试，验收证据见本文件后续各节。

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`；`npm run typecheck` | 均通过：退出 0（lint 无告警，tsc 无错误；审查修复后复跑通过） | 0 | 无 |
| 单元 | `npm test -- --maxWorkers=1 --testTimeout=30000`（含 48 个测试文件） | 最终通过：48 文件、564 项通过、3 项跳过、0 失败，退出 0（基于 `6ca17d3`，含审查新增 3 项回归测试）；`npx vitest run tests/unit/renderer-task-panel.test.ts` 62 项通过 | 0 | 全量运行中 `tests/unit/task-lock.test.ts` 的 R2 重读时序用例偶发 `expected 'corrupt' to be 'occupied'`（修复前 1 次、修复后 1 次；随后连续全量复跑通过）；该测试与实现自任务起点前提交 `d69f228` 起未改动，单独重跑 14 项通过，判为历史时序 flaky（不新增） |
| 集成 | 同上全量；`npx vitest run tests/integration/ipc-security.test.ts tests/integration/external-boundary.test.ts tests/unit/bili-metadata-client.test.ts tests/integration/local-scaffold-flow.test.ts tests/integration/task-management-flow.test.ts tests/unit/task-schema.test.ts tests/integration/task-store.test.ts` | 全量通过；审查修复后定向 7 文件 65 项通过，退出 0 | 0（回归中发现新增测试两处稳定性问题：`task-management-flow` 的 3 秒等待阈值在 Windows 偶发超时，提交 `92815e1` 放宽至 10 秒；`local-scaffold-flow` 在 `tasks:list` 后未等待后台元数据队列即清理临时目录，偶发 `ENOTEMPTY`，提交 `648d9ec` 补 `settle()`；随后全量与连续 10 次单文件重跑均通过） | 无 |
| 兼容性回归 | 全量 `npm test` 中的既有文件：`task-store`、`task-orchestration`、`ipc-security`、`external-boundary`、`local-scaffold-flow`、`renderer-task-panel`、`renderer-browser-panel`、`task-lock` 等；`task-schema` 旧记录/未知字段透传与 `task.json` schemaVersion 1 读取 | 全部通过（含于 564 项） | 0 | 同单元行的 `task-lock` 历史时序 flaky |
| 端到端 | `npx vitest run tests/integration/task-management-flow.test.ts`；`npx vitest run tests/integration/local-scaffold-flow.test.ts` | 3 项通过（连续 5 次 + 修改后多次，含审查修复后 `renderer-task-panel` + `task-management-flow` 定向 65 项中的 3 项）；1 项通过（连续 10 次） | 0 | 无 |
| 性能与安全 | 全量 + 定向 7 文件中的 `ipc-security`、`external-boundary`、`bili-metadata-client`（含匿名请求无 Cookie 源码/请求头断言、主进程禁网、固定通道与 origin 校验） | 安全断言全部通过；全量耗时约 80s（Windows 单 worker 波动，修复前约 62s），与基线同一量级，无性能退化迹象 | 0 | 无；本变更无独立性能验收线（本地过滤、单并发队列与独立轮询均有测试断言，不另设基准） |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 86d51c1..HEAD` | 通过：退出 0、无输出（13 条提交全部合规） | 0 | 无 |

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| [WARNING][存量] `src/pipeline/task-store.ts:496` `getTask` 未按 D3 校验 `isValidTaskId` 并核对返回记录 `record.id === taskId`，仍直接拼接 `path.join(root, taskId, 'task.json')`；`listTasks`（第 200-259 行）也未校验目录名与 `record.id` 一致，本地异常任务记录可经 `createTask` 传入任意 `id` 越出任务根目录读取，且未按 `TASK_NOT_FOUND` 处理；依据：design.md D3（第 104 行 getTask 校验与记录 id 一致）。建议用安全专项复核。 | 子 agent 第 1 轮 #1 | 范围外：`I-003`（`TaskStore.getTask`/`listTasks` 自任务起点前未改动，属存量路径与记录 id 校验缺口；本任务三个新通道已在编排层先校验 `isValidTaskId` 并核对 `record.id === taskId`，不影响本任务验收） |
| [WARNING][引入] `src/renderer/task-panel.ts:1130` `callRefreshMetadata` 的 then/catch 仅检查 `closed`，未校验请求 token、`activeTaskId`、`stateEpoch` 或 `deletedTaskIds`；任务刷新在飞时切换任务，旧任务失败响应仍会写入新任务的 `errorRegion`，删除期间返回的失败也会在已清空 UI 上写入 `TASK_NOT_FOUND` 而非按删除态静默清理；依据：design.md D7 第 142 行（刷新失败回载与删除态清理）。 | 子 agent 第 1 轮 #2 | 已修复，`6ca17d3`；回归测试 `ignores a late metadata refresh failure after switching tasks or deleting the task`（切换后不写新任务错误区；`TASK_NOT_FOUND` 按删除态移除且不报错） |
| [WARNING][引入] `src/renderer/task-panel.ts:822` `confirmDelete` 成功回调在 `activeTaskId !== taskId` 或 token/epoch 变化时直接 return；删除在飞时切换任务会由 `openTask→resetActionState` 使 token 失效，服务端删除成功却不调用 `removeTaskAfterDelete`、不登记 `deletedTaskIds`，而 `refreshList` 旧任务保留分支（第 1886-1894 行）会一直保留该幽灵任务；依据：design.md D6 第 130、134 行。 | 子 agent 第 1 轮 #3 | 已修复，`6ca17d3`；回归测试 `removes a task deleted successfully after the user switched to another task`（删除成功始终本地移除并登记 `deletedTaskIds`，不重置新选中任务操作态） |
| [WARNING][引入] `src/renderer/task-panel.ts:748` `submitRename` 成功回调同样在切换任务后按 token/`activeTaskId` 变化直接丢弃，服务端已保存的新名称不回写 `tasks` 也不触发列表刷新；当前无阶段/元数据轮询时列表项会持续显示旧名称；依据：design.md D6 第 133 行。 | 子 agent 第 1 轮 #4 | 已修复，`6ca17d3`；回归测试 `applies a rename saved after the user switched to another task and drops stale lists`（成功响应始终更新列表项并刷新对账，丢弃保存前的旧列表响应，不干扰新选中任务） |

门禁提示：CRITICAL 0 条（无）、WARNING 4 条（3 条已修复并回归验证，1 条存量已记为范围外 `I-003`）、SUGGESTION 0 条（无）。

## QA

未做真实浏览器验证（当前 Agent 没有浏览器自动化工具）。按工程流程规则降级为端到端测试与渲染层 DOM 测试，主要路径与结果如下：

1. 跨层端到端：`npx vitest run tests/integration/task-management-flow.test.ts` 3 项通过（连续 5 次 + 修改等待阈值后 1 次）——创建后 `link` 成功触发元数据抓取并落盘；`tasks:list` 立即返回且旧任务按并发 1 FIFO 补齐；摘要字段可供搜索/分组/筛选；重命名持久化与清空恢复默认；运行中删除返回 `STAGE_BUSY`；完成后删除目录且排队/在飞元数据写回不重建；手动刷新失败保留缓存与阶段状态。
2. 渲染层交互路径：`tests/unit/renderer-task-panel.test.ts` 62 项中搜索/联动筛选/分组折叠、详情信息卡与简介展开、刷新按钮与失败回载、独立元数据轮询与 120 秒停止、操作栏重命名/删除确认/竞态丢弃、切换任务后晚到刷新/删除/重命名响应归属等 DOM 断言通过；既有阶段详情、结果编辑、根目录恢复、删除视频、浏览器面板测试在 `npm test` 中全部回归通过。
3. 构建路径：`npm run make` 通过，使用本机缓存的 Electron zip 生成 win32 x64 分发包，退出 0。
4. 结果：无阻断问题；主要用户路径与失败路径均有自动化断言覆盖，真实桌面窗口内的视觉与手工交互未验证。

### 无障碍

未做独立无障碍扫描专项（本次未新增自定义 ARIA 交互控件）：新增搜索框/筛选下拉通过 `label` 与 `htmlFor` 关联，分组头为原生 `button` 并带 `aria-expanded`，操作栏与信息卡按钮为原生 `button` 并带明确文本；人工核对未发现阻断性语义问题。

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| AC1 删除任务经二次确认后目录从磁盘移除且列表不再出现；运行中/锁占用时返回稳定错误码且不删除；取消不删除 | `task-orchestration.test.ts`：`deletes the whole task directory and removes the task from the list`、`returns STAGE_BUSY when an occupied task lock exists`、`returns STAGE_BUSY while a stage chain is running and keeps the directory`、`returns TASK_NOT_FOUND when the directory record id does not match`；`task-store.test.ts` 的 `deleteTaskDirectory` 4 项；`task-management-flow.test.ts` 第 2 项；`renderer-task-panel.test.ts`：`cancels delete without IPC, blocks STAGE_BUSY, and keeps confirmation state on failure`、`deletes the confirmed task, clears detail, notifies hooks, and blocks stale list responses from re-adding it`、`reconciles DELETE_TASK_FAILED...` 两项、`removes a task deleted successfully after the user switched to another task`；全量 564 项通过 | 通过 |
| AC2 重命名保存后列表与详情立即显示新名称，重启后仍保留；清空名称恢复默认显示；目录名、`taskId`、`source.title` 不变 | `task-orchestration.test.ts`：`normalizes whitespace and does not change the id, directory or source title`、`accepts 200 Unicode code points and rejects overlong, non-string and missing requests`、`removes displayName when saved empty or whitespace-only`、运行中重命名/清空写回保留 2 项；`task-management-flow.test.ts` 第 1 项（`task.json` 持久化与重新读取）；`renderer-task-panel.test.ts`：`shows task actions only for a selected task and renames inline, cancels with Escape, and clears to default`、`keeps the inline editor and shows INVALID_DISPLAY_NAME when rename fails`、`drops a stale list response returned after a rename`、`drops late detail responses after rename, task switch, and deletion`、`applies a rename saved after the user switched to another task and drops stale lists` | 通过 |
| AC3 元数据抓取成功后 `task.json` 保存分区层级、标签、UP 主、发布时间、时长、统计与简介；旧任务可正常读取；未知分区显示「未分类」 | `bili-metadata-client.test.ts` 3 项；`bilibili-zones.test.ts` 3 项；`stage-worker.test.ts` 的 `runs a fetch-metadata job...` 与 2 项失败归一化；`task-schema.test.ts` 3 项；`task-store.test.ts`：`preserves schemaVersion 1 and passes through unknown extension fields on update`、`patchTask re-reads...`、`updateTask merges concurrent...`；`task-orchestration.test.ts`：`persists normalized metadata on manual refresh and fills an empty title`、`does not overwrite an existing source title on metadata success`；`task-management-flow.test.ts` 第 1 项 | 通过 |
| AC4 新建任务和列表后台补齐不会阻塞列表渲染；手动刷新可更新元数据；接口失败不改变任务状态、不丢失已缓存元数据 | `task-orchestration.test.ts`：`persists a failed status on first failure without changing stages`、`preserves cached fields and fetchedAt when a manual refresh fails`、`always starts a fresh fetch on manual refresh even after success`、`schedules only tasks without metadata and no active chain, one at a time in order`、`does not enqueue metadata for a task whose stage chain is still active`、`queues metadata after link succeeds without blocking the material stage`、`manual refresh replaces a pending background item and inserts at the queue front`、`waits for an in-flight fetch for the same task before running manual refresh`、`records write failures as attempted...`；`ipc-security.test.ts` 的 `schedules metadata backfill after a successful list only`；`task-management-flow.test.ts` 第 1/3 项；`renderer-task-panel.test.ts` 刷新/轮询 7 项（含 120 秒停止、摘要变化重载详情与切换/删除后的晚到刷新响应处理） | 通过 |
| AC5 搜索按标题/自定义名称/BV/UP 主/标签/分区名过滤；主分区/子分区与任务状态筛选可组合；分组可折叠；清空条件恢复全部任务 | `renderer-task-panel.test.ts`：`labels tasks by displayName, title or default, keeps full tooltip and sibling meta`、`filters locally by case-insensitive search across task and metadata fields without IPC`、`combines main category, linked subcategory and five-state filters and clears back to all`、`groups by main category with uncategorized last and remembers collapse only in the panel session`；`task-schema.test.ts` 五态汇总；`task-management-flow.test.ts` 第 1 项摘要字段可用于过滤分组 | 通过 |
| AC6 详情信息卡显示上述元数据字段，简介可展开 | `renderer-task-panel.test.ts`：`shows the full detail name and metadata card fields as text before the stages`、`falls back to the source title and then the default label for the detail name`、`uses placeholders and omits the subcategory row when fields are missing`、`truncates long descriptions by code points and resets expansion when switching tasks`、`shows empty metadata and a failed hint while keeping cached fields`、`shows METADATA_FETCH_FAILED on refresh failure and reloads the persisted failure while keeping cache` | 通过 |
| AC7 新增测试覆盖删除、重命名、元数据映射/失败降级、旧 `task.json` 兼容、筛选搜索；全量测试、lint、typecheck 通过 | `npm test -- --maxWorkers=1 --testTimeout=30000`：48 文件、564 通过、3 跳过、0 失败，退出 0（`6ca17d3`；期间 `task-lock` 历史时序 flaky 单独重跑通过、全量复跑通过，见回归表）；`npm run lint` 与 `npm run typecheck` 退出 0；`npm run make` 退出 0；新增测试文件/用例见上表及本文件“任务验证”各任务行 | 通过 |

## 未覆盖的范围

- 未做真实浏览器/桌面窗口的手工 QA 与视觉走查（无浏览器自动化工具），以端到端与 DOM 测试替代，见“QA”一节。
- 未对真实 B 站接口做联网端到端验证；按设计所有外部请求在自动化测试中使用桩/假响应，`tid_v2` 映射为内置 236 条快照。
- 未做独立性能基准与独立无障碍扫描仪检查（本变更无性能验收线，无障碍按原生语义人工核对）。
- 本地 `bili23 3.0.0` 单 P `parse` 报错为范围外问题 `I-002`，本次未修复。
- 审查发现的存量 `TaskStore.getTask`/`listTasks` 路径与记录 id 校验缺口记为范围外问题 `I-003`，本次未修复。
- 阶段 6 推送/PR/CI 实际结果、合并与发布未执行（见“交付”）。
- 全量套件中既有 `task-lock` R2 时序用例偶发失败（历史 flaky，见回归表），未在本次改动该测试或实现。

## 交付

变更说明：

变更说明：

- **改了什么**：选中任务后新增操作栏「重命名」与「删除任务」。重命名在行内编辑（Enter 保存、Esc 取消），自定义名称优先显示，清空恢复默认，不改任务目录、`taskId` 与 `source.title`；删除任务须经不可恢复提示并二次确认，确认后彻底删除 `<任务根目录>/<taskId>` 目录，阶段运行中或任务锁占用时拒绝并提示。
- **元数据**：新建任务在 `link` 阶段成功后、历史任务在列表加载后，应用匿名调用 B 站公开接口抓取分区层级、标签、UP 主、发布时间、时长、播放/点赞/弹幕与简介并缓存到 `task.json`；抓取不阻塞列表与阶段流程，失败不影响七阶段状态，手动「刷新信息」可重试。
- **列表与详情**：任务列表支持本地搜索（标题/自定义名/BV/UP 主/标签/分区名，不区分大小写）、主分区/子分区/五态状态筛选组合与清空，以及按主分区折叠分组（`未分类` 最后、默认展开）；任务详情顶部显示完整名称与视频信息卡，简介过长可展开/收起。
- **升级注意**：旧 `task.json`（`schemaVersion: 1`、无 `displayName`/`metadata`）无需迁移即可读取，加载后由后台补齐元数据；未知顶层字段继续透传。删除任务不可恢复，操作前请确认。元数据抓取仅匿名只读访问 `api.bilibili.com` 的 `x/web-interface/view` 与 `x/tag/archive/tags`，不读取、不发送 Cookie。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已同步 | 新建 `.viberigor/specs/bilibili-video-metadata/spec.md`（4 条新增需求）；合并 `.viberigor/specs/local-task-workspace/spec.md`（1 条修改：Task list displays the parsed video title；5 条新增：Task deletion requires explicit confirmation、Task renaming changes only the custom display name、Task metadata backfill runs without blocking the list、Task list supports local search, filters, and category grouping、Task detail shows task name and metadata card）；无删除/改名。同步自检通过，两份正式规格均无变更小节标题、无同名需求重复，修改需求保留全部既有场景。PRD `prd.md`（R13–R15、MVP 范围、界面/状态、约束）、`architecture.md` 与 `rules/project.md` 已在任务 4.1 提交 `6f7acec` 回写并与正式规格一致。 |
| PR | 未做 | 未获用户当次明确同意推送或开 PR；改动以本地 `main` 提交保存，未创建 PR，无链接。 |
| 合并 | 未做 | 沿用现有 `main` 分支本地提交，无 PR 合并步骤；用户未要求推送或合并。 |
| 发布 | 未做 | 未获用户当次明确同意发布；`npm run make` 仅作构建验证，产物未发布。 |
| 发布后验证 | 未做 | 未发布。 |

同步前修正：规格同步检查发现 `.viberigor/changes/task-management-metadata/specs/local-task-workspace/spec.md` 中 5 条新增需求误放在 `## MODIFIED Requirements` 标题下（阶段 3 写作笔误，提案 Capabilities 明确列为新增需求），已在不改动任何需求文字的前提下补上 `## ADDED Requirements` 标题并据此合并；未改变确认过的规格内容。

本任务记下的范围外问题：`I-002`（本地 `bili23 3.0.0` 单 P `parse` 报错）与 `I-003`（`TaskStore.getTask`/`listTasks` 路径与记录 id 校验缺口）均保留在 `.viberigor/issues.md`，状态为“待提交”。因推送/PR 未获用户当次明确同意，本次未执行问题跟踪系统提交步骤，去向为留待用户后续决定“提交/暂缓/放弃”。
