# Tasks

## 1. 数据与外部层（检查点 1）

- [x] 1.1 共享任务数据契约、任务 ID 校验、内置分区映射与错误码
  - Files: `src/shared/task-schema.ts`、`src/shared/task-id.ts`（新增）、`src/shared/bilibili-zones.ts`（新增）、`src/shared/download-contracts.ts`、`src/main/ipc.ts`、`tests/unit/task-schema.test.ts`（新增）、`tests/unit/bilibili-zones.test.ts`（新增）、`tests/unit/task-id.test.ts`（新增）、`tests/unit/download-contracts.test.ts`
  - Steps: 先写失败的测试覆盖 `TaskRecord` 可选 `displayName`/`metadata` 与未知字段透传、`TaskVideoMetadata` 字段、`toTaskSummary` 五态汇总（running 优先、failed、needs_user、全部 succeeded 为 completed、否则 pending）及 `metadata`/`displayName` 复制、`resolveBilibiliZone` 已知映射与未知/缺失降级 `未分类`、`isValidTaskId` 合法与非法样本、`INVALID_DISPLAY_NAME`/`DELETE_TASK_FAILED`/`METADATA_FETCH_FAILED` 错误表中文文案 → 在共享模块实现类型、纯函数与 `src/shared/bilibili-zones.ts` 的 236 条快照（注释写明来源 URL、抓取日期与样本核对）→ 把 `src/main/ipc.ts` 的 `TASK_ID_PATTERN` 改用共享 `isValidTaskId` 并保持现有 IPC 行为 → 运行测试与 typecheck
  - Verify: `npx vitest run tests/unit/task-schema.test.ts tests/unit/bilibili-zones.test.ts tests/unit/task-id.test.ts tests/unit/download-contracts.test.ts tests/integration/ipc-security.test.ts` 通过，`npm run typecheck` 通过

- [x] 1.2 匿名 B 站元数据客户端与 `fetch-metadata` worker 作业
  - Files: `src/shared/download-contracts.ts`、`src/external/bili-metadata-client.ts`（新增）、`src/worker/stage-worker.ts`、`tests/unit/download-contracts.test.ts`、`tests/unit/bili-metadata-client.test.ts`（新增）、`tests/unit/stage-worker.test.ts`、`tests/unit/stage-worker-pipeline.test.ts`
  - Steps: 先写失败的测试：`fetch-metadata` 作业请求/成功 outcome 契约；客户端只调用匿名 `view` 与 `tag/archive/tags`（用注入的请求/HTTPS 桩捕获手头，断言无 `Cookie` 头、带 `bvid`、解析 `tid/tid_v2`/`title`/`desc`/`pubdate`/`duration`/`owner.name`/`stat` 与 `tag_name` 去重去空白、两次请求都须成功且 `code===0`、失败统一 `METADATA_FETCH_FAILED`）；worker 分发 `fetch-metadata` 成功/失败事件，客户端异常与 worker 外层兜底按 `raw.kind === 'fetch-metadata'` 也返回 `METADATA_FETCH_FAILED`，不落入 `SUBTITLE_UNREADABLE` → 实现客户端（复用现有 HTTPS 请求方式，白名单头不含 Cookie，不读取 `cookie.json`）与 worker 分支 → 运行测试、typecheck 与 `external-boundary` 检查
  - Verify: `npx vitest run tests/unit/bili-metadata-client.test.ts tests/unit/stage-worker.test.ts tests/unit/stage-worker-pipeline.test.ts tests/unit/download-contracts.test.ts tests/integration/external-boundary.test.ts` 通过，`npm run typecheck` 通过
  - Depends on: 1.1

## 2. 存储、编排与 IPC（检查点 2）

- [x] 2.1 TaskStore 按任务串行写队列、字段合并、原子 patch 与安全删除目录
  - Files: `src/pipeline/task-store.ts`、`tests/integration/task-store.test.ts`
  - Steps: 先写失败的测试：`patchTask` 在队列内重读当前记录、任务不存在返回 `undefined` 且不重建目录、清空 `displayName` 删除属性不回填；`updateTask` 与并发重命名/清空/元数据写回串行，磁盘最新的 `displayName`/`metadata` 优先（磁盘缺失则删除传入属性），`source.title` 采用磁盘非空优先于传入空值；两个并发写按 `taskId` 串行不互相覆盖；`deleteTaskDirectory` 拒绝非法 id、`record.id !== taskId` 或解析后路径越界，按自底向上先删内容再把 `task.json` 最后删除，`task.json` 删除前失败返回 `DELETE_TASK_FAILED` 且仍可读，只剩空目录移除失败时仍返回成功语义；现有读取/列表/未知字段透传回归 → 实现队列、`patchTask`、合并函数、`deleteTaskDirectory` → 运行测试与 typecheck
  - Verify: `npx vitest run tests/integration/task-store.test.ts` 通过，`npm run typecheck` 通过
  - Depends on: 1.1

- [x] 2.2 TaskOrchestration 删除/重命名/手动刷新/后台补齐与 link 成功入队
  - Files: `src/main/task-orchestration.ts`、`tests/integration/task-orchestration.test.ts`
  - Steps: 先写失败的测试覆盖：`deleteTask` 在阶段运行中/锁占用/孤儿锁规范化后仍占用时返回 `STAGE_BUSY` 且不删目录，缺失/目录与记录 id 不一致返回 `TASK_NOT_FOUND`，成功后目录不存在且不写回阶段结果；`renameTask` 空白规范化、200 码点上限、空串清除、非字符串/超长 `INVALID_DISPLAY_NAME`、不改目录/id/`source.title`，阶段运行中重命名与清空后阶段结果写回不覆盖；`refreshMetadata` 总是新抓取、替代未开始后台项并插队首、同任务在飞时等待结束后再抓、成功返回 `TaskRecord`、失败写 `status='failed'` 保留缓存并返回 `METADATA_FETCH_FAILED`、runner 超时/崩溃/非预期 outcome 归一化、任务被删返回 `TASK_NOT_FOUND` 且不重建目录；`scheduleMetadataBackfill` 只处理无 `metadata` 且无活跃链条任务、并发 1 按顺序、已失败/已成功/本会话尝试过的 id 不再自动入队、写盘失败记入 `metadataAttemptedIds`、调用即返回不等待作业；`link` 成功后入队且不阻塞阶段链；不改变阶段状态与现有流程 → 实现编排方法与队列 → 运行测试与 typecheck
  - Verify: `npx vitest run tests/integration/task-orchestration.test.ts` 通过，`npm run typecheck` 通过
  - Depends on: 1.2, 2.1

- [x] 2.3 新增三个任务 IPC 与 preload 暴露并更新安全清单
  - Files: `src/main/ipc.ts`、`src/preload/index.ts`、`tests/integration/ipc-security.test.ts`
  - Steps: 先写失败的测试：固定通道列表包含 `tasks:delete`、`tasks:rename`、`tasks:refreshMetadata`，preload 暴露 `deleteTask`/`renameTask`/`refreshTaskMetadata`；未受信 origin 返回 `UNTRUSTED_SENDER`；非法 id 返回 `INVALID_TASK_ID`；根目录不可用经 `withRootGuard` 返回 `ROOT_UNAVAILABLE`；`tasks:rename` 非字符串/超长返回 `INVALID_DISPLAY_NAME` 与中文提示；`tasks:list` 成功返回后非阻塞调用 `scheduleMetadataBackfill`、根目录不可用或失败时不调用；`tasks:delete`/`refreshMetadata` 错误码透传 → 实现三个通道与 preload 方法（保持固定白名单，不新增通用 invoke）→ 运行安全与边界测试、typecheck
  - Verify: `npx vitest run tests/integration/ipc-security.test.ts tests/integration/local-scaffold-flow.test.ts tests/integration/external-boundary.test.ts` 通过，`npm run typecheck` 通过
  - Depends on: 2.2

## 3. 渲染层（检查点 3）

- [x] 3.1 任务列表搜索、筛选、分区折叠分组与任务项映射
  - Files: `src/renderer/task-panel.ts`、`src/renderer/styles.css`、`tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败的 DOM 测试覆盖：渲染层类型对齐共享 `TaskSummary`/`TaskVideoMetadata`/`TaskAggregateStatus` 且兼容旧 fixture；搜索大小写不敏感匹配标题/自定义名/BV/UP 主/标签/分区名且不调用 IPC；主分区/子分区联动与状态五态筛选、AND 组合、清空恢复全部；按主分区折叠分组（`未分类` 最后、组内保持 `createdAt` 倒序、组头显示名称与过滤后计数、`aria-expanded`、默认展开、会话内保留折叠状态、重建面板重置）；`taskLabel` 优先 `displayName` 后 `source.title` 再默认标签，60 码点截断、tooltip 为完整有效名称；`task-item` 文本仍精确等于 `taskLabel(task)`，副信息 `task-item-meta` 为同级元素且无信息不渲染 → 实现列表过滤、分组、控件与样式（含 label 关联与响应式）→ 回归现有列表/阶段测试 → 运行测试与 typecheck
  - Verify: `npx vitest run tests/unit/renderer-task-panel.test.ts` 通过，`npm run typecheck` 通过
  - Depends on: 2.3

- [ ] 3.2 详情任务名称、元数据信息卡、手动刷新与独立元数据轮询
  - Files: `src/renderer/task-panel.ts`、`src/renderer/styles.css`、`tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败的测试覆盖：详情顶部 `task-detail-name` 完整有效名称不截断；`task-metadata-card` 展示主分区/子分区/标签/UP 主/发布时间/时长/播放/点赞/弹幕/简介，占位 `—`/`无标签`/`无简介`、子分区缺失不渲染该行、全部 `textContent`；简介 160 码点截断与展开/收起、按任务切换重置；无 `metadata` 显示 `暂无视频信息`，`metadata.status='failed'` 显示 `metadata-status` 固定提示并保留缓存；「刷新信息」禁用/`刷新中…`、成功后刷新详情与列表、失败显示 `METADATA_FETCH_FAILED` 并重新 `loadDetail`/`refreshList` 保留缓存；`metadataPollTimer` 独立于阶段 `pollTimer`，打开无运行阶段任务、阶段结束 `stopPolling()` 后元数据轮询继续，面板清理清理两个计时器，连续 120 秒无任务获得 metadata 自动停止且手动刷新/重开可恢复；列表轮询返回摘要变化时调用 `loadDetail` 把已打开卡片从“暂无视频信息”更新为完整字段 → 实现详情名称、信息卡、按钮、轮询与样式 → 回归阶段详情全部测试 → 运行测试与 typecheck
  - Verify: `npx vitest run tests/unit/renderer-task-panel.test.ts` 通过，`npm run typecheck` 通过
  - Depends on: 3.1

- [ ] 3.3 任务操作栏行内重命名、删除二次确认与列表/详情响应竞态保护
  - Files: `src/renderer/task-panel.ts`、`src/renderer/styles.css`、`tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败的测试覆盖：选中任务才显示操作栏；「重命名」→ 输入框/保存/取消，Enter 保存、Esc 取消，保存成功立即更新列表项、`task-detail-name`、当前详情摘要与 tooltip，清空恢复默认，非法返回显示错误且不退出/不破坏原状态；「删除任务」→ 不可恢复提示与确认/取消，确认前不调用 `deleteTask`，取消不删除，成功移除本地任务、记录 `deletedTaskIds`、递增 epoch、清空详情并通知 `onActiveTaskChange(null, null)`，`STAGE_BUSY`/`DELETE_TASK_FAILED` 显示错误保留任务，`DELETE_TASK_FAILED` 对账先把 id 加入 `deletedTaskIds` 再移除；列表请求 token + epoch 丢弃重命名/删除前的在飞响应，响应分支与保留旧任务分支均过滤 `deletedTaskIds`；详情请求 token/`activeTaskId`/epoch/删除状态丢弃晚到的 `getTask` 响应（重命名后不回退旧名、删除后不重绘详情、切换任务后丢弃旧任务响应）→ 用延迟 Promise 桩写并发竞态测试并实现操作栏与响应保护 → 回归现有删除视频/结果/阶段交互测试 → 运行测试、typecheck 与全量验证
  - Verify: `npx vitest run tests/unit/renderer-task-panel.test.ts` 通过，`npm test -- --maxWorkers=1 --testTimeout=30000` 全量通过，`npm run lint` 与 `npm run typecheck` 退出码 0
  - Depends on: 3.2

## 4. 文档回写

- [ ] 4.1 同步架构文档、项目规则与 PRD 中的外部接口范围和任务能力说明
  - Files: `.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/rules/project.md`、`.viberigor/artifacts/project/product/prd.md`
  - Steps: 更新模块职责与外部调用范围，写明新增匿名只读接口 `api.bilibili.com/x/web-interface/view` 与 `x/tag/archive/tags`（只经 worker/external 不发送 Cookie），记录新增固定 IPC 通道与 `TaskSummary`/`TaskRecord` 可选字段，补充 PRD 中任务删除/重命名/元数据/分组筛选与详情信息卡说明；核对与 `design.md`/规格变更一致，不改正式规格（阶段 6 同步）
  - Verify: 人工核对三份文档与 `design.md` 契约及规格一致；`git diff --check` 无输出；`npm run lint` 与 `npm run typecheck` 退出码 0
  - No test needed: 只改说明文档，不改变运行行为
  - Depends on: 3.3

## 5. 端到端验证

- [ ] 5.1 跨层任务管理端到端流程测试
  - Files: `tests/integration/task-management-flow.test.ts`（新增）
  - Steps: 用真实 `TaskStore`、`TaskOrchestration`、`registerLocalIpc` 与可控假 runner/延迟桩串起：创建任务 fake link 成功后触发元数据抓取并落盘 → 列表立即返回并由后台按顺序补齐旧任务 → 元数据写回后摘要可供搜索/分组/筛选字段使用 → 重命名立即持久化且清空恢复默认 → 运行中删除返回 `STAGE_BUSY` → 完成后删除返回成功且目录移除、后台队列/在飞写回不重建 → 手动刷新失败保留缓存且阶段状态不变；运行该测试与 typecheck
  - Verify: `npx vitest run tests/integration/task-management-flow.test.ts` 通过，`npm run typecheck` 通过
  - Depends on: 4.1
