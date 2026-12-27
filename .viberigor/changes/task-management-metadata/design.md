# Design

## Context

当前任务面板只有创建、打开、重试/取消阶段和「删除视频」，任务记录 `task.json` 只保存流程所需的 `source.title`、`source.uploader` 等字段，没有自定义显示名、B 站分区层级、标签或统计信息。任务多了以后无法删除整条任务、重命名，也无法按分区整理或搜索。

方案必须基于以下已核对事实：

- `src/shared/task-schema.ts` 的 `TaskRecord.schemaVersion` 为 `1`，`TaskSummary` 当前只有 `id`、`canonicalUrl`、`bvid`、`episodeNumber`、`title`、`createdAt`、`updatedAt`、`currentStage`。`src/pipeline/task-store.ts` 读取时拒绝 `schemaVersion > 1` 的记录，未知顶层字段随对象透传；写入采用临时文件加 rename 的原子写。
- `src/main/task-orchestration.ts` 是唯一编排任务状态与写 `task.json` 的模块，阶段链使用全局单通道 `acquireLane()`，`deleteVideo`、`retryStage`、`continueTask` 等都先取得通道；同一任务的阶段结果另有 `applyOutcomeChains` 串行化。`TaskOrchestrationDeps.runJob` 可通过测试桩注入，主进程本身不导入 `src/external/*`，也不直接访问网络。
- `tests/integration/external-boundary.test.ts` 断言 `src/main/**` 不得 `from '../external/'`、不得含 `src/external` 或 `node:child_process`，`src/pipeline/**` 与 `src/shared/**` 也不得访问网络或凭据；`src/worker/stage-worker.ts` 是导入 `src/external/*` 执行外部作业的入口，`src/main/stage-job-runner.ts` 为每个作业 fork 一个 utilityProcess，作业完成即退出。
- `tests/integration/ipc-security.test.ts` 精确断言注册的 IPC 通道列表和 preload 暴露的方法列表；`src/main/ipc.ts` 所有通道都经过 `trusted` origin 校验，任务相关通道再经过 `withRootGuard` 和 `TASK_ID_PATTERN` 校验。
- 实测匿名 B 站接口（不发送 Cookie）：`GET https://api.bilibili.com/x/web-interface/view?bvid=<BVID>` 返回 `code: 0`，含 `tid`、`tid_v2`、`title`、`desc`、`pubdate`、`duration`、`owner.name`、`stat.view/like/danmaku`，但 `tname` 与 `tname_v2` 为空串；`GET https://api.bilibili.com/x/tag/archive/tags?bvid=<BVID>` 返回 `code: 0, data: [{ tag_name, ... }]`。样本 `BV1KSKwzJEEV` 为 `tid=230`、`tid_v2=2096`、标签 `科技猎手/人工智能/小白/...`。
- 内置 `tid_v2` 映射来源为 `SocialSisterYi/bilibili-API-collect` 的 `docs/video/video_zone_v2.md` 可访问镜像页面，2026-12-27 抓取到 236 条分区记录（主分区与子分区），样本 `2094=科学科普`、`2096=AI学习`、`2024=电台·歌单`、`2017=MV` 均在其中。
- 渲染层 `src/renderer/task-panel.ts` 现有列表直接渲染 `button[data-testid="task-item"]`，其 `textContent` 必须保持为 `taskLabel(task)`（60 字符截断、默认 `BV号 · P<n>`）及原生 `title` tooltip；任务详情保留七阶段列表。渲染层轮询只在当前详情存在运行中阶段时每 1 秒刷新。

阶段 1 已确认：复用 stage-worker 执行元数据作业；`task.json` 与 `TaskSummary` 顶层新增字段；新增 3 个 IPC 通道和错误码；后台补齐并发 1、失败不自动重试；仅删除任务在阶段运行或锁占用时拒绝，重命名与刷新信息允许；任务状态按阶段汇总五态。本设计只细化这些决定，不扩大提案范围。

## Goals / Non-Goals

**Goals:**

- 以最小改动补齐删除任务、重命名任务、匿名元数据抓取与缓存、列表分组/筛选/搜索和详情信息卡。
- 保持 `task.json` schemaVersion 1 兼容与现有任务创建、阶段流、根目录恢复、删除视频、`data-testid` 和列表标签行为不变。
- 所有新增外部网络访问留在 `src/worker` → `src/external`，不改变 Forge 构建入口和打包白名单。
- 并发与失败路径可验证：阶段运行期间重命名/刷新不丢阶段结果，元数据失败不改任务阶段状态，删除任务不可恢复前有明确二次确认。

**Non-Goals:**

- 不修复本地 `bili23 3.0.0` 单 P `parse` 报错（范围外问题 `I-002`）。
- 不新增登录、Cookie 使用、绕过风控或重试策略；元数据接口只做匿名公开读取。
- 不引入数据库、迁移脚本、独立元数据文件、独立 worker 构建入口或持久化 UI 筛选状态。
- 不做跨任务批量删除/批量重命名、在线分区映射更新、服务端搜索或全文索引。
- 不改变现有 `Tasks:*` IPC 通道的参数、返回语义，也不改变七阶段规程。

## Impact Analysis

- **Direct changes**:
  - `src/shared/task-schema.ts`：新增 `TaskVideoMetadata`、`TaskAggregateStatus`，`TaskRecord` 新增可选 `displayName?: string`、`metadata?: TaskVideoMetadata`，`TaskSummary` 新增 `displayName?`、`status`、`metadata?`，`toTaskSummary` 增加状态汇总与字段复制。
  - `src/shared/task-id.ts`（新增）：共享 `TASK_ID_PATTERN` 与 `isValidTaskId(taskId)`，供 `src/main/ipc.ts` 和 `src/pipeline/task-store.ts` 共用，避免 pipeline 反向依赖 main 或复制正则导致规则漂移。
  - `src/shared/bilibili-zones.ts`（新增）：内置 `tid_v2` 分区映射快照与 `resolveBilibiliZone(tidV2)` 纯函数。
  - `src/shared/download-contracts.ts`：`Bili23JobRequest`/`Bili23JobOutcome` 增加 `fetch-metadata` 作业；错误表增加 `INVALID_DISPLAY_NAME`、`DELETE_TASK_FAILED`、`METADATA_FETCH_FAILED`。
  - `src/external/bili-metadata-client.ts`（新增）：匿名调用 `view` 和 `tag/archive/tags`，返回归一化的元数据载荷；不读 `cookie.json`、不发送 Cookie。
  - `src/worker/stage-worker.ts`：`StageWorkerClient` 增加 `fetchVideoMetadata(bvid)`，处理 `fetch-metadata` 作业并在成功/失败后按现有协议 `exit(0)`。
  - `src/pipeline/task-store.ts`：增加按任务串行的写队列、`patchTask`、`deleteTaskDirectory`；`updateTask` 写回时保留独立字段 `displayName`/`metadata`，避免阶段结果覆盖并发重命名/元数据。
  - `src/main/task-orchestration.ts`：新增 `deleteTask`、`renameTask`、`refreshMetadata`、`scheduleMetadataBackfill`，以及元数据串行队列和 link 成功后入队；复用现有锁/通道检查；所有任务快照写回保持串行。
  - `src/main/ipc.ts`、`src/preload/index.ts`：注册 3 个新任务通道并暴露 `deleteTask`、`renameTask`、`refreshTaskMetadata`。
  - `src/renderer/task-panel.ts`、`src/renderer/styles.css`：渲染层任务类型引用/对齐共享 `TaskSummary`/`TaskVideoMetadata`/`TaskAggregateStatus` 定义；新增详情任务名称、任务操作栏、行内重命名、删除二次确认、搜索/筛选/分组折叠、任务项副信息、详情信息卡、简介展开、独立元数据轮询。
  - 测试与文档：新增/更新 `task-schema`、`bilibili-zones`、`bili-metadata-client`、`stage-worker-pipeline`、`task-orchestration`、`task-store`、`ipc-security`、`renderer-task-panel` 测试；同步 `architecture.md`、`rules/project.md`、`prd.md`、`.viberigor/specs/local-task-workspace/spec.md`，新建 `.viberigor/specs/bilibili-video-metadata/spec.md`。
- **Upstream / downstream and interfaces**:
  - 上游：`TaskStore` 写队列被 `TaskOrchestration` 的阶段结果写回、重命名、元数据写回和删除共同使用；`TaskSummary` 被 `tasks:create`/`tasks:list`/`tasks:rename` 返回并被渲染层使用；`TaskRecord` 被 `tasks:get`/`tasks:refreshMetadata` 返回并被详情信息卡使用。
  - 下游/外呼：worker 通过新外部客户端调用 `api.bilibili.com` 两个匿名 GET 接口，不改变现有 `bili23` CLI、登录接口、素材下载接口；主进程通过既有 `runJob` 派发 `fetch-metadata` 作业。
  - 公共契约：新增 IPC、`TaskSummary`/`TaskRecord` 新字段、错误码、`fetch-metadata` 作业、`task.json` 新增可选字段、新增 `data-testid`。逐项见 `## Decisions` 的契约清单。
- **Existing data and state**:
  - 现有 `<taskRoot>/<taskId>/task.json` 没有 `displayName` 和 `metadata`：读取时视为无自定义名、未抓取元数据；列表首屏仍可显示，后台补齐后写入。`source` 字段语义不变。
  - 现有任务目录可能含视频、字幕、任务包、结果、最终笔记、`task.lock`：删除任务会整体移除，且不可恢复；阶段运行中或有效锁占用时拒绝，孤儿/损坏锁按现有恢复规则先规范化。
  - 现有 `task.lock`、阶段执行队列、`settings.json`、根目录恢复与跳过损坏/未来版本任务的行为不变；元数据后台抓取不占用阶段锁，但与阶段结果写回共用每任务写队列。
  - UI 内存状态：搜索词、筛选条件、折叠状态、行内重命名/删除确认、简介展开只在当前渲染器会话内；折叠默认展开，不写本地存储。

## Decisions

### D1 数据模型与状态口径

采用用户确认的顶层结构：

- `TaskRecord` 新增可选 `displayName?: string`、`metadata?: TaskVideoMetadata`；`source` 不改语义，`schemaVersion` 保持 `1`。
- `TaskVideoMetadata`：
  - `status: 'ok' | 'failed'`
  - `fetchedAt: string | null`（最近一次成功抓取的 ISO 时间）
  - `lastAttemptAt: string`（最近一次尝试完成时间）
  - `errorCode: string | null`（失败时为 `METADATA_FETCH_FAILED`）
  - `tid: number | null`、`tidV2: number | null`
  - `mainCategory: string`、`subCategory: string | null`（未知/未映射固定 `mainCategory: '未分类'`、`subCategory: null`）
  - `tags: string[]`（去重、去首尾空白的标签名，顺序保持接口返回顺序）
  - `uploader: string | null`、`publishedAt: string | null`（由 `pubdate` 秒转 ISO）、`durationSeconds: number | null`
  - `stats: { views: number; likes: number; danmaku: number } | null`
  - `description: string | null`
- 成功抓取覆盖全部内容字段并写 `status: 'ok'`、`fetchedAt = lastAttemptAt = now`、`errorCode: null`；若当前 `task.source.title` 为空且接口返回非空标题，则在同一次原子写回中补写 `source.title`（不覆盖已有标题；此后其他流程的整对象写回也采用“磁盘非空优先于旧快照空值”的合并规则，避免把已补写标题清空）。
- 失败抓取不修改阶段状态，保留已有成功内容字段与 `fetchedAt`，只把 `status` 置 `'failed'`、写 `lastAttemptAt` 和 `errorCode`；首次失败则内容字段为空值、`mainCategory: '未分类'`。因此手动刷新失败不会丢失缓存。元数据成功/失败都不修改其余阶段字段、`source.input`、`source.uploader`、`source.durationSeconds`。
- `TaskSummary` 新增：
  - `displayName?: string`（仅非空时出现，等于 `task.displayName`）
  - `status: 'pending' | 'running' | 'failed' | 'needs_user' | 'completed'`（按阶段汇总：任一步 `running` → `running`；否则任一步 `failed` → `failed`；否则任一步 `needs_user` → `needs_user`；否则所有阶段 `succeeded` → `completed`；否则 `pending`）
  - `metadata?: TaskVideoMetadata`（存在时随摘要返回，供列表搜索/分组/筛选与轮询判断）
- `toTaskSummary` 不修改原记录，返回浅拷贝的新字段；旧记录缺 `metadata` 时不伪造未抓取标记。渲染层的 `TaskSummary` 直接复用共享的 `TaskVideoMetadata`/`TaskAggregateStatus` 类型，字段与共享契约一致（测试旧 fixture 可省略的 `status`/`metadata`/`displayName` 在渲染层接口中按可选读取，真实 IPC 始终返回 `status`）；`TaskDetail` 同样补齐 `displayName?`、`metadata?: TaskVideoMetadata`，避免两份结构漂移。

### D2 元数据接口与内置分区映射

- 新客户端 `src/external/bili-metadata-client.ts` 复用现有 HTTPS 请求/代理能力，仅发送 `User-Agent`、`Referer: https://www.bilibili.com/`、`Accept: application/json` 等白名单头，绝不读取或发送 `Cookie`/`cookie.json`。每次抓取按顺序调用：
  1. `GET https://api.bilibili.com/x/web-interface/view?bvid=<encodeURIComponent(bvid)>`
  2. `GET https://api.bilibili.com/x/tag/archive/tags?bvid=<encodeURIComponent(bvid)>`
- 两次都需 HTTP 成功且响应 JSON `code === 0` 才视为成功；任一失败（网络、超时、非 JSON、非 0 code、字段异常）整次抓取失败并返回统一 `METADATA_FETCH_FAILED`。不使用 `view/detail`，因为一次返回 `View/Card/Tags/Reply/Related` 等更重内容；不依赖 `tname`/`tname_v2`（实测为空）。
- 归一化只接受类型正确的字段并转成普通字符串/数字：`tags` 取 `data[].tag_name` 的非空字符串，`stat` 缺省为 `null`，数值取有限非负整数，其余不受信字符串由渲染层以 `textContent` 展示，不执行 HTML。
- 新纯数据模块 `src/shared/bilibili-zones.ts` 内置抓取自 BAC `video_zone_v2.md` 的 236 条 `tid_v2` 快照（注释标明来源 URL、抓取日期与样本核对记录），提供 `resolveBilibiliZone(tidV2: number | null)` 返回主分区名与子分区名；未知 `tid_v2`、缺失或非数字映射为 `未分类`/`null`。映射只在 worker 归一化时查询，主进程和渲染层只接收中文名，不重复内置映射表。
- 推荐（用户已确认）复用 `src/worker/stage-worker.ts` 增加 `fetch-metadata` 作业，而不是新增 worker 入口或让 main 直接网络访问：`Bili23JobRequest` 增 `{ jobId, kind: 'fetch-metadata', bvid }`，成功 outcome 为 `{ kind: 'fetch-metadata', metadata: {...} }`（含 `title` 供补写空标题）；`StageWorkerClient.fetchVideoMetadata` 注入实现，测试桩可替换。`stage-job-runner.ts` 现有默认 60 秒超时和单作业退出协议可直接复用，不改 Forge 入口或 `portable-package` 白名单。
- 元数据失败码统一归一化：worker 的 `fetch-metadata` 分支对客户端失败、异常、字段畸形全部发送 `METADATA_FETCH_FAILED`，其外层兜底 catch 也按 `raw.kind === 'fetch-metadata'` 选择该码，不落入现有 `SUBTITLE_UNREADABLE` 兜底；编排层再把 runner 的 `WORKER_TIMEOUT`/`WORKER_CRASHED`/任意非 `fetch-metadata` outcome 或错误事件统一映射为 `METADATA_FETCH_FAILED` 后才写盘和返回 IPC。测试覆盖客户端失败、worker 抛异常、runner 超时/崩溃和非预期 outcome。

### D3 新增 IPC、preload 与错误契约

新增固定通道及 preload 方法（沿用 `trusted` origin 校验与 `withRootGuard`）：

- `tasks:delete(taskId)` → `{ ok: true }`；preload `deleteTask(taskId)`。错误码：`UNTRUSTED_SENDER`、`INVALID_TASK_ID`、`TASK_NOT_FOUND`、`STAGE_BUSY`、`DELETE_TASK_FAILED`、`ROOT_UNAVAILABLE`。
- `tasks:rename(taskId, displayName)` → `{ ok: true, task: TaskSummary }`；preload `renameTask(taskId, displayName)`。错误码：`UNTRUSTED_SENDER`、`INVALID_TASK_ID`、`INVALID_DISPLAY_NAME`、`TASK_NOT_FOUND`、`ROOT_UNAVAILABLE`。`displayName` 必须是字符串；首尾空白去除、内部连续空白（含换行/制表）折叠为单个半角空格，按 Unicode 码点最多 200 个；空串表示清除 `displayName` 字段恢复默认显示。不合法返回 `INVALID_DISPLAY_NAME`（含明确中文提示）。重命名不改目录名、`taskId`、`source.title`。
- `tasks:refreshMetadata(taskId)` → `{ ok: true, task: TaskRecord }`；preload `refreshTaskMetadata(taskId)`。错误码：`UNTRUSTED_SENDER`、`INVALID_TASK_ID`、`TASK_NOT_FOUND`、`METADATA_FETCH_FAILED`、`ROOT_UNAVAILABLE`。失败时仍把 `metadata.status='failed'`、`lastAttemptAt`、`errorCode` 写盘（保留缓存），IPC 返回 `METADATA_FETCH_FAILED` 供界面提示；不修改任何阶段状态。若任务在手动刷新排队或抓取期间被删除，写回时 `patchTask` 返回 `undefined`，IPC 返回 `TASK_NOT_FOUND` 且不重建目录。
- 三个新通道都同步加入 `ipc-security.test.ts` 通道精确列表与 preload 方法精确列表；无通用 invoke 通道。`taskId` 统一用共享 `isValidTaskId` 校验，且 `getTask(taskId)` 返回记录的 `record.id` 必须等于路径中的请求 `taskId`，不一致按 `TASK_NOT_FOUND` 处理。

### D4 任务写入串行化与并发边界

- 在 `TaskStore` 内部增加按 `taskId` 串行的写队列，所有 `task.json` 读改写和删除都经该队列。新增 `patchTask(taskId, mutator)`：队列内重新读取当前 `task.json`，任务不存在返回 `undefined`（不重建目录），否则应用 mutator 后原子写回；重命名、元数据写回和删除后的任务存在性确认使用它。`patchTask` 以磁盘当前记录为权威，清空 `displayName` 时直接删除该属性，不会被旧值补回。
- 现有阶段编排的 `updateTask(task)` 仍保留整对象输入，但入队写回时重新读取磁盘当前记录并先合并并发字段：`displayName` 与 `metadata` 以磁盘最新状态为准（磁盘缺失属性则从传入记录删除，失败/成功状态也以磁盘为准）；`source.title` 采用“磁盘非空优先于传入空值”，磁盘为空时允许 `link` 结果或元数据补写新标题，避免任何一侧用旧快照清空已写标题。合并规则集中写在一个函数并用并发清空/失败状态/补标题测试覆盖；不重写所有既有阶段写回路径，避免扩大阶段链回归面。
- 阶段执行仍由现有全局编排通道 `acquireLane()` 串行；元数据抓取队列独立于阶段通道，后台并发固定 1（FIFO），手动刷新进入同一串行队列（规则见 D5）。这样阶段运行期间允许重命名与刷新信息且不覆盖阶段结果，同时元数据请求不会并发打满外部接口。
- 删除任务复用现有编排通道与 `taskOrRootUnavailable`、`normalizeOrphanLock` 模式：取得通道后读取最新任务、规范化孤儿/损坏锁；若目标仍在运行（含队列中阶段）或 `normalizeOrphanLock` 报 `occupied`，返回 `STAGE_BUSY` 不删除；存在有效 `task.lock` 占用同样返回 `STAGE_BUSY`。目录定位只使用调用方请求的 `taskId`：先经共享 `isValidTaskId` 校验，再确认解析后的路径严格位于任务根目录下且 basename 等于该 `taskId`，并拒绝 `record.id !== taskId` 的记录（不存在或目录/记录不一致按 `TASK_NOT_FOUND`）。因为全局编排通道同时只允许一个阶段链运行，任意其他任务阶段占用通道时删除也会得到 `STAGE_BUSY`，需等待该阶段结束；这是沿用现有单通道的保守取舍。
- 删除目录由 `TaskStore.deleteTaskDirectory(taskId)` 在每任务写队列内执行自底向上删除：先递归删除所有子目录/文件，`task.json` 最后删除，最后移除任务目录。这样任何中途卸载/句柄失败发生在 `task.json` 删除之前时，任务记录仍可读且会如实返回 `DELETE_TASK_FAILED`，界面保留任务可重试，不会出现“列表里消失但缓存还保留”的不可见半删除；只有全部内容删除且 `task.json` 移除成功后才返回 `{ok:true}`。`task.json` 删除成功即视为任务已删除：若最后只剩空目录、`rmdir` 失败，仍返回 `{ok:true}`（空目录不含 `task.json`，列表和后续读取都不会视为任务，残留空目录不影响正确性，也不触发 D6 的失败对账路径）。根目录不可用经 `withRootGuard` 报 `ROOT_UNAVAILABLE`。
- 重命名/刷新/删除竞态：删除后，排队或正在进行的元数据抓取写回时 `patchTask` 发现任务缺失直接放弃，不会重建目录；后台队列启动每一项前重新确认任务仍存在。阶段结果写回发生在删除前或删除被拒，不会在目录删除后写回。

### D5 抓取时机、后台补齐与轮询

- 新建任务：`link` 阶段成功写回 `task.json` 后，编排层立即把该任务入队抓取元数据（不阻塞阶段链推进，也不阻塞 IPC 返回）。列表后台补齐只由 IPC `tasks:list` 成功取到摘要后非阻塞调用 `TaskOrchestration.scheduleMetadataBackfill(summaries)` 触发，不放进 `TaskStore.listTasks()`（避免 `createTask`/去重、`tasks:get`、`isRootUnavailable`、重启初始化等内部列表读取产生副作用或形成 `TaskStore → Orchestration` 反向依赖）。只入队 `metadata === undefined`（从未尝试）且当前不在阶段活跃/排队链条中的任务；因此刚创建、`link` 尚未结束的新任务不会被列表提前抓取，已有旧任务（无活跃链条）会被补抓。后台队列与 in-flight 集合按 `taskId` 去重，重复 `tasks:list` 不会重复请求；`link` 失败的任务在下次列表加载时会按“缺少 metadata”规则进入后台补齐，成功或失败后不再自动重试。
- 后台抓取失败写 `metadata.status='failed'`、`lastAttemptAt`、`errorCode='METADATA_FETCH_FAILED'`，不改变阶段状态，不删除已有成功数据；之后因 `metadata` 已存在，列表刷新不会再次请求，只有详情「刷新信息」手动重抓。worker/runner 的崩溃、超时、非预期 outcome 和异常响应按 D2 统一归为 `METADATA_FETCH_FAILED`，后台异常全部捕获，不影响 `tasks:list` 返回。极端的磁盘写入失败（`patchTask` 抛错，`metadata` 仍为 `undefined`）按“本次进程已尝试”记入编排层内存 `metadataAttemptedIds`：`scheduleMetadataBackfill` 与 `link` 入队都跳过该集合，后台任务启动时也记录，因此同一进程会话内不会反复自动请求；下一次应用重启后因磁盘仍无 `metadata` 可再尝试一次。写失败错误只记入主进程日志/状态，不影响阶段流程。
- 手动刷新：`refreshMetadata` 总是发起一次新的抓取，不复用同任务已完成的旧结果。若同任务有尚未开始的后台排队项，则移除后台项并以手动请求替代（插到队列最前）；若同任务当前已有在飞抓取，则等待该同时在飞作业结束后再执行本次手动请求（并发仍为 1，不撤销在飞请求），最终返回手动请求的结果。成功写盘返回 `TaskRecord`，失败写失败标记保留缓存并返回 `METADATA_FETCH_FAILED`，任务在排队/抓取期间被删除返回 `TASK_NOT_FOUND`。
- 渲染层使用独立于现有阶段轮询 `pollTimer` 的 `metadataPollTimer`，在列表存在 `metadata === undefined` 的任务时以 1 秒间隔调用 `refreshList()`，直到所有摘要都有 `metadata`（成功或失败落盘）、根目录不可用或面板清理；它不会因打开无运行阶段的任务而被现有 `stopPolling()` 停止，阶段轮询也不会因元数据轮询而延长。为防磁盘写失败导致无限轮询，若连续 120 秒（按注入计时器/当前时间计算）都没有任何任务获得 `metadata`，自动停止 `metadataPollTimer`，用户手动刷新、新建任务或重新打开面板后重新满足条件时再次启动。`refreshList()` 发现列表更新后，若当前选中任务的最新摘要与上次渲染的 `metadata`（比较 `lastAttemptAt` + `status`）或显示名不同，则额外调用 `loadDetail(activeTaskId)` 刷新详情信息卡与任务名称；轮询不阻塞首屏渲染，不显示加载遮罩。

### D6 列表组织与交互状态

- 搜索与筛选为本地过滤，不调用任何 IPC 或外部接口：
  - 搜索框匹配不区分大小写，覆盖 `title`、`displayName`、`bvid`、`metadata.uploader`、`metadata.tags`、`metadata.mainCategory`、`metadata.subCategory`；空白查询不过滤。
  - 主分区下拉选项来自当前已加载任务的主分区名（去重，含 `未分类`）；子分区选项随主分区联动（未选主分区时显示全部子分区，选定后只显示该主分区下子分区，当前子分区失效时重置为全部）；任务状态下拉为 `全部` + 五态（待执行/执行中/失败/需处理/已完成），按 `TaskSummary.status` 过滤；三个条件与搜索用 AND 组合，清空按钮一次恢复全部条件。
  - 所有筛选/搜索状态只存在当前 `renderTaskPanel` 闭包，不写 `localStorage`。
- 列表按主分区折叠分组：先按搜索/筛选得到结果，再按 `mainCategory`（无 `metadata` 或未知时 `未分类`）分组；已知分区按名称本地化排序（`localeCompare('zh-Hans-CN')`），`未分类` 固定最后；**组内任务保持 `listTasks()` 返回的 `createdAt` 倒序原顺序**，不因分组重排。组头显示主分区名与当前过滤后的任务数，`button[data-testid="task-group-header"]` 带 `aria-expanded`；组内是任务项列表。组默认展开，折叠状态按分区名只存在当前面板内存，切换筛选/搜索保留，面板重建重置。
- 任务项保持 `button[data-testid="task-item"]` 的 `textContent` 精确等于 `taskLabel(task)`、点击行为不变。`taskLabel` 的有效标题优先取 `displayName`，其次 `source.title`，仍按 60 个 Unicode 码点截断后加 `…`；`title` tooltip 显示完整有效名称（有自定义名时显示完整自定义名，否则显示完整 `source.title`，再否则 `taskLabel`）；清空自定义名称后回落到现有默认标签规则。副信息放在按钮同级的 `<span data-testid="task-item-meta">`（子分区/前几个标签小字，无信息不渲染），不进入按钮 `textContent`，避免破坏已有文本与 tooltip 断言。
- `refreshList` 维护递增请求 token 与本地状态 epoch：每次 `refreshList` 发出前递增 token，本地重命名/删除成功时递增 epoch；响应返回时若 token 不是最新或 epoch 已变化则丢弃，避免删除/重命名前的在飞列表响应把旧名称或已删任务写回。应用响应时对 `result.tasks` 和“保留旧本地任务”两个分支都过滤 `deletedTaskIds` 集合，删除过的任务任何后续列表响应都不能重新加入；根目录不可用时仍按现有行为保留已加载任务但同样过滤已删除 id。
- 详情请求同样受保护：`loadDetail` 维护递增详情请求 token（或等价的 `activeTaskId` + 状态 epoch 校验）。发起时记录当前 `activeTaskId` 与 epoch，响应返回时若 token 不是最新、`activeTaskId` 已变化、epoch 已变化或任务已被删除则丢弃，不调用 `renderDetail`；删除/切换任务时立即让在飞详情请求失效，重命名成功时递增 epoch 或在返回后重新确认当前详情对象。这样晚到的旧 `getTask` 响应不会把刚重命名的详情名称回退旧名，也不会在删除后重新渲染已删除任务的详情。
- 操作栏位于任务列表与「任务阶段」详情之间，仅 `activeTaskId` 非空时显示：
  - 「重命名」(`task-rename`) 切换为行内输入框 (`task-rename-input`，初值 `displayName ?? ''`，placeholder 为当前默认标签)、保存 (`task-rename-save`) 和取消 (`task-rename-cancel`)；Enter 保存、Esc 取消；保存成功用返回的 `TaskSummary` 立即更新列表项、详情顶部任务名称 (`task-detail-name`) 和当前详情摘要，并退出编辑（随后可再刷新列表/详情以对账），失败在错误区显示 `code: message`。
  - 「删除任务」(`task-delete`) 切换为不可恢复提示和「确认删除」(`task-delete-confirm`) /「取消」(`task-delete-cancel`)；确认前不调用 IPC。成功后从本地 `tasks` 移除、记录已删除 id、递增列表 epoch，清空当前选中/详情并通知 `onActiveTaskChange(null, null)`；`STAGE_BUSY` 等失败显示错误并保留任务与确认态，取消不改变数据。若收到 `DELETE_TASK_FAILED` 但随后刷新列表发现任务已不可读（极端半删除后的对账），先把该 id 加入 `deletedTaskIds` 再按已删除从本地移除；正常失败路径任务仍保留列表。
  - 切换选中任务、打开其他任务或面板清理时重置编辑/确认态。

### D7 详情信息卡

- 详情区域顶部先显示任务名称 `h2[data-testid="task-detail-name"]`（内容为当前完整有效名称：`displayName` 优先，其次 `source.title`，再其次默认标签；不截断，换行由 CSS 处理；原「任务阶段」标题保留给阶段列表），再显示 `section[data-testid="task-metadata-card"]`，保留原阶段列表、阶段按钮、字幕/任务包/结果详情与删除视频行为。重命名成功时直接更新该节点文本并同步当前详情对象，无需等待重新拉取；后台元数据轮询导致 `loadDetail` 重绘时也按最新摘要显示新名称。
- 信息卡展示主分区/子分区（未知为 `未分类`/不显示子分区）、标签、UP 主、发布时间、时长、播放/点赞/弹幕统计和简介；各字段有独立 `data-testid`（`metadata-main-category`、`metadata-sub-category`、`metadata-tags`、`metadata-uploader`、`metadata-published-at`、`metadata-duration`、`metadata-stats-views`/`likes`/`danmaku`、`metadata-description`）。确定占位规则：缺失数值/时间/UP 主显示 `—`，无标签显示 `无标签`，无简介显示 `无简介`，子分区缺失不渲染该字段行。
- 简介默认按 160 个 Unicode 码点截断并显示「展开」按钮 (`metadata-description-toggle`)，点击后显示完整简介并可「收起」；状态保存在当前面板内存，按任务切换重置。所有文本用 `textContent` 写入。
- 信息卡标题/操作区包含「刷新信息」按钮 (`metadata-refresh`)：点击后按钮进入禁用/`刷新中…` 状态，调用 `refreshTaskMetadata`；成功刷新详情和列表，失败在错误区显示 `METADATA_FETCH_FAILED`，随后仍重新调用 `loadDetail(taskId)` 和 `refreshList()` 拉取已落盘的失败状态（任务已在抓取期间被删除则按删除态清理 UI），保留已有缓存显示；`metadata.status === 'failed'` 时在信息卡内显示固定提示 `信息获取失败，可点击「刷新信息」重试` (`data-testid="metadata-status"`)，既有缓存字段继续显示。无 `metadata` 时信息卡显示固定文本 `暂无视频信息` 和刷新按钮，不阻塞阶段列表展示。

### D8 公共契约清单

| 契约 | 提供方 / 依赖方 | 形状 | 不保证 | 重复调用 | 改动与类别 | 处理方式 |
|---|---|---|---|---|---|---|
| IPC `tasks:delete(taskId)` | `src/main/ipc.ts` / preload、`task-panel.ts` | 入参合法任务 id；成功 `{ok:true}`；错误含 `STAGE_BUSY`/`DELETE_TASK_FAILED`/`TASK_NOT_FOUND` 等 | 删除后无法恢复；不对其他任务目录做清理 | 安全：任务不存在返回 `TASK_NOT_FOUND` | 新增兼容契约 | 不改现有契约；加入固定通道/测试清单 |
| IPC `tasks:rename(taskId, displayName)` | `src/main/ipc.ts` / preload、renderer | 成功 `{ok:true, task: TaskSummary}`；空白规范化、码点 ≤200、空串清除；错误 `INVALID_DISPLAY_NAME` 等 | 不改目录名/id/`source.title`；不保证并发下保留输入框草稿 | 安全：幂等覆盖目标显示名 | 新增兼容契约 | 加入固定通道/测试清单 |
| IPC `tasks:refreshMetadata(taskId)` | `src/main/ipc.ts` / preload、renderer | 成功 `{ok:true, task: TaskRecord}`；失败 `METADATA_FETCH_FAILED`，仍写失败标记保留缓存 | 不保证接口一定可达；不改变阶段状态 | 安全但会重新请求 B 站；成功覆盖元数据 | 新增兼容契约 | 加入固定通道/测试清单 |
| 作业 `fetch-metadata` / `Bili23JobOutcome` | `src/worker/stage-worker.ts` / `stage-job-runner.ts`、`TaskOrchestration` | `{jobId, kind:'fetch-metadata', bvid}`；成功含归一化 metadata + title；失败 error code `METADATA_FETCH_FAILED` | 不对外暴露 worker 协议给 renderer | 每次请求独立 | 新增兼容作业类型 | 加入 worker/contract 测试 |
| 文件 `task.json` 新增顶层字段 | `TaskStore` / 编排、列表、详情 | 可选 `displayName`、`metadata`；`schemaVersion` 仍 1；未知字段透传 | 旧版本不解释新字段，但可读取/保留 | 写回幂等 | 兼容，缺字段默认无名称/未抓取 | 无需迁移脚本；后台补齐旧任务 |
| `TaskSummary` / `TaskRecord` 摘要字段 | `toTaskSummary` / IPC、renderer | 新增 `displayName?`、`status`、`metadata?`；旧字段不变 | 旧任务无 metadata 时不伪造 | 只读投影 | 兼容，字段可选/新增 | 更新测试 mock 与类型 |
| `data-testid` 新增项 | `task-panel.ts` / 自动化与测试 | `task-search`、`task-filter-*`、`task-group*`、`task-item-meta`、`task-rename*`、`task-delete*`、`task-metadata*` 等 | 不保证视觉样式细节 | — | 新增，不改既有 `data-testid` | 保持现有任务项/阶段/结果测试选择器语义 |
| `tid_v2` 映射 | `bilibili-zones.ts` / worker | 236 条快照；未知返回 `未分类` | 不保证 B 站未来新增分区自动出现 | 纯函数幂等 | 新增内置数据 | 快照注释 + 映射测试；后续更新另走变更 |
| 外部接口范围 | `bili-metadata-client.ts` / B 站公开接口 | 仅匿名 GET `x/web-interface/view` 与 `x/tag/archive/tags`，无 Cookie | 不保证接口字段永不变化 | 只读幂等 | 新增外部读取范围 | 更新 `architecture.md` 与 `rules/project.md` 边界说明 |

### D9 对用户已确认取舍的落实

- 元数据落点：复用 `stage-worker`，不改 Forge/打包入口与 `external-boundary` 主进程禁网约束。
- 存储：顶层 `displayName` + `metadata`，不扩展 `source`、不建独立文件。
- 后台补齐：列表返回后非阻塞、串行 1、失败不自动重试、仅手动刷新重试；link 成功后立即入队。
- 并发：仅 `tasks:delete` 受阶段运行/锁占用限制；重命名与刷新信息允许在阶段运行中进行，通过任务级写队列避免互相覆盖。
- 状态筛选：`TaskSummary.status` 按阶段汇总五态，不改变现有 `currentStage` 含义。

## Compatibility

- `task.json` `schemaVersion` 仍为 `1`：旧任务缺少 `displayName`/`metadata` 时 `readTaskFile` 与 `toTaskSummary` 正常处理；新版本写出的字段对旧的读写逻辑是未知顶层字段，旧逻辑按对象透传，不因新字段拒绝读取。不运行迁移脚本；旧任务首次列表加载后由后台补齐元数据，重命名只在用户操作时写字段。
- 现有 IPC `tasks:create`、`tasks:list`、`tasks:get`、`tasks:retry`、`tasks:cancelStage`、`tasks:deleteVideo`、结果处理、设置、浏览器、登录通道的入参、成功/错误形状和 origin 校验不变；`TaskSummary`/`TaskRecord` 只做可选字段新增，`tasks:list` 在返回前只做非阻塞调度，不等待元数据网络结果。
- `tasks:deleteVideo` 仍只删除视频文件；`deleteTask` 是独立新通道。现有阶段重试、取消、任务锁、孤儿锁规范化、根目录恢复、跳过损坏/未来版本任务行为保持。
- 渲染层保留现有全部 `data-testid`、按钮文案语义与交互、`task-item` 文本/tooltip、阶段七行及详情区；新增分组容器与副信息不放进 `task-item` 按钮，避免既有选择器断言变化。现有测试 mock API 需补新方法，但默认测试数据不要求新字段；渲染层新增字段类型复用共享定义，`TaskDetail` 可选字段结构兼容现有 `TaskRecord` 与测试 fixture。
- 外部边界：`src/main/**` 仍不导入 `src/external/*`、不访问网络/子进程；`src/pipeline/**`、`src/shared/**` 保持无网络/凭据访问；新外部请求只在 `src/external/bili-metadata-client.ts` 经 `src/worker/stage-worker.ts` 执行，不读 Cookie。新增 IPC 全部在固定白名单内，更新 `ipc-security.test.ts` 与架构文档/项目规则。
- 打包：不新增 Forge 入口、不新增 worker 文件路径、不改变 `.vite` 白名单，现有 `make`/portable 结构不受影响。

## Regression Scope

- 任务创建/去重/短链探测/任务列表排序/根目录不可用恢复/损坏与未来版本跳过：现有 `external-boundary.test.ts`、任务存储与 IPC 测试全部回归。
- 阶段链执行、重试/取消/删除视频、任务锁与孤儿锁、结果保存/校验、任务包：现有 `task-orchestration`、`task-lock`、`result`、`package`、renderer 阶段详情测试全部回归。新增历史口径：`link` 成功后元数据入队不能改变阶段状态、阶段详情按钮或执行顺序。
- 渲染层现有 `task-item` 精确文本、长标题 60 字符截断与 tooltip、阶段行文本、错误码提示、根恢复、删除视频、结果编辑器保留、阶段运行时每秒轮询/结束后停止等测试全部回归；新增筛选/分组/操作栏/信息卡测试。必须直接断言的场景：
  - 重命名成功后 `task-item` 与 `task-detail-name` 立即显示新名称，清空后恢复默认；tooltip 显示完整自定义名，详情名称不截断。
  - 阶段轮询与元数据轮询互不干扰：打开无运行阶段任务时元数据轮询持续；阶段结束调用 `stopPolling()` 后仍有 `metadata === undefined` 时元数据轮询继续；面板清理同时清掉两个计时器。
  - 后台元数据写回后，在列表轮询返回新摘要时已打开详情会调用 `loadDetail` 并刷新 `task-metadata-card`；没有重新点选也会从“暂无视频信息”变为完整字段。
  - 删除成功后在飞列表响应（包括响应中仍含被删任务、以及响应缺失该任务触发保留分支）都不会把任务加回；重命名前的旧列表响应也不会回写旧名称。
  - 详情请求竞态：用延迟 `getTask` Promise 覆盖重命名成功后旧详情响应晚到不覆盖 `task-detail-name`，以及删除成功后旧详情响应晚到不重新渲染详情；切换选中任务后旧任务详情响应被丢弃。
  - 手动刷新失败后信息卡通过重新 `loadDetail` 显示 `metadata-status` 失败提示并保留已有缓存字段；无缓存时显示 `暂无视频信息` 与失败提示。
  - 元数据轮询在没有任务获得 `metadata` 连续 120 秒后停止，手动刷新或重新打开面板可恢复；`scheduleMetadataBackfill` 在写盘失败后同一会话不重复入队。
  - `DELETE_TASK_FAILED` 对账路径先把 id 记入 `deletedTaskIds` 再从本地移除，后续列表保留分支不会把它加回；只剩空目录移除失败时 `deleteTaskDirectory` 仍返回成功语义。
  - 删除确认前不调用 `deleteTask`，取消不删除；`STAGE_BUSY`/`DELETE_TASK_FAILED` 显示错误并保留任务，删除成功清空当前详情。
  - 分组内保持原 `createdAt` 倒序；折叠状态、搜索/筛选组合、清空恢复全部任务、子分区联动、简介展开/收起和失败缓存提示均有 DOM 断言。
- 编排/存储并发测试必须覆盖：阶段运行中重命名和清空 `displayName` 后阶段写回不恢复旧名/不丢新名；阶段运行中刷新元数据不覆盖阶段字段；`patchTask` 发现任务缺失不重建目录；`link` 成功触发元数据但 `tasks:list` 在元数据作业未完成时立即返回；后台队列并发为 1 且失败落盘后重复列表不再入队；手动刷新替代未开始的后台项、等待在飞项后发起新请求；阶段结果与并发清空/失败状态/补标题的合并规则；删除中途失败时 `task.json` 仍在且列表保留任务；删除与在飞元数据写回竞态；删除与在飞列表响应竞态；`deleteTaskDirectory` 路径校验拒绝非法 id、目录/记录 id 不一致和越界路径。
- IPC origin 校验、固定通道/preload 方法列表、`external-boundary` 主进程禁网、共享/管线层无网络测试全部回归；新增 metadata 客户端无 Cookie 源码断言、worker 作业测试（成功/失败/异常均使用 `METADATA_FETCH_FAILED`）以及共享 `isValidTaskId` 测试。
- 每条验收条件的观察方式：删除后目录不存在且列表移除/错误码保护（编排+IPC+renderer 测试）；重命名立即更新列表与详情、重启后仍保留/清空恢复默认（store+renderer 测试）；元数据落盘/旧任务读取/未知分区降级（schema+zones+store+client 测试）；新建与后台补齐非阻塞/失败不改阶段/缓存保留/已打开信息卡刷新（orchestration+renderer 定时器测试）；搜索/筛选/折叠（renderer DOM 测试）；信息卡字段与简介展开（renderer 测试）；全量 `npm test -- --maxWorkers=1 --testTimeout=30000`、`npm run lint`、`npm run typecheck`。

## Rollback

- 代码回退：按阶段 4/5 的提交粒度 `git revert` 对应提交即可回到旧行为；不需要数据库迁移。回退前已有任务记录中的 `displayName`、`metadata` 是可选未知字段，旧代码可读取并透传，不需要清理；旧任务回退后仍可正常显示和跑阶段。
- 元数据状态：回退后后台补齐停止，已写入的 `metadata` 留在 `task.json` 中对旧逻辑无害；如需清理只能人工编辑单个任务文件，不做自动迁移/批量改写。旧版本没有该功能时不要求保留新功能缓存语义。
- 删除任务：删除是用户明确确认的不可恢复操作，不提供回收站或备份回滚；实现只在实际删除前做路径/锁校验，界面强制二次确认并提示不可恢复。回滚代码无法恢复已删除目录，这是符合提案的预期，不作为可回退数据。
- 外部系统：仅新增只读 GET 请求，不在 B 站侧创建/修改任何数据；回退不会留下远端状态。
- 验证：在回退前用当前版本跑旧任务 fixture（无新字段）读取测试与新字段任务读取测试，并对新字段 `task.json` 验证未知顶层字段透传；回退后用旧版本手工打开一个含新字段的任务目录确认可正常读取/继续阶段，再用旧任务 fixture 跑全量回归，确认无迁移依赖。未知字段透传测试属于新版本契约测试，回退后的运行时验证由该人工读取步骤覆盖。

## Checkpoints

阶段 4 按以下检查点分段确认后再继续（每个检查点均先跑对应测试、typecheck）：

1. **检查点 1（数据与外部层）**：完成 `task-schema`、`bilibili-zones`、`download-contracts` 新作业类型、`bili-metadata-client`、`stage-worker` 处理与相关单测（含匿名无 Cookie、映射未知降级、失败载荷）。停下请用户核对数据字段与错误码实现是否与设计一致。
2. **检查点 2（主进程与 IPC）**：完成 `TaskStore` 串行写队列/`patchTask`/删除目录、编排层删除/重命名/刷新/后台队列/link 成功入队、3 个 IPC 与 preload、`ipc-security`/`external-boundary` 测试。停下请用户核对并发、错误码和固定通道列表。
3. **检查点 3（渲染层与全量验证）**：完成任务操作栏/行内重命名/删除确认、搜索筛选分组折叠、任务项副信息、详情信息卡与简介展开、后台轮询与 CSS，更新/新增 renderer 测试；跑全量 `npm test`、`npm run lint`、`npm run typecheck`。停下请用户核对交互和测试结果后再进入阶段 5。

## Risks / Trade-offs

- B 站匿名接口变化、返回码异常或风控 → 客户端严格校验字段并统一失败，保留旧缓存；后台不自动重试，用户可手动刷新；测试全部 mock 响应，不依赖真实网络。
- `tid_v2` 映射随时间漂移 → 236 条快照注明来源与日期，未知值稳定降级为 `未分类`；映射更新作为后续独立变更，不在运行时联网获取。
- 阶段结果写回与重命名/元数据并发导致覆盖 → 所有 `task.json` 写入按 `taskId` 串行；`updateTask` 合并磁盘最新的 `displayName`/`metadata`（含属性缺失语义与非空 `source.title` 保护），`patchTask` 重读当前记录且清空属性不会被旧快照补回；专门测试阶段运行中重命名、清空名称、元数据刷新和补标题的保留。
- 元数据后台队列拖慢退出或阻塞列表 → 队列完全 fire-and-forget，单并发，默认 worker 60 秒超时；异常捕获写失败标记；列表返回不等待任何元数据结果。
- 删除与后台元数据/队列竞态 → 删除走编排通道和锁检查，目录删除进入每任务写队列且 `task.json` 最后删除，任务缺失时 `patchTask` 不重建目录；删除前强制 UI 二次确认且说明不可恢复。
- 不可恢复删除误操作 → 确认态与「删除任务」分离，取消不发 IPC；按钮文案明确提示目录/产物全部删除；路径严格限制在 `<taskRoot>/<合法 taskId>`。
- 元数据文本不可信（含 HTML/脚本/超长文本） → 只按字符串类型接收，全部 `textContent` 渲染；不执行外部内容、不写日志打印敏感信息；简介展开只在本地切换显示。
- 渲染层元数据轮询无限持续或与阶段轮询互相覆盖/停止 → 使用独立的 `metadataPollTimer`，仅当存在 `metadata === undefined` 且面板未关闭/根目录可用时轮询，失败也会落 `metadata` 使轮询停止；保留现有 `POLL_INTERVAL_MS` 和清理钩子并分别清理两个计时器。
- 在飞列表/详情响应覆盖本地重命名/删除 → 列表与详情请求各有 token，并以本地状态 epoch、`activeTaskId` 和 `deletedTaskIds` 丢弃过期响应；列表在响应分支和旧任务保留分支都过滤已删除 id；用延迟 Promise 测试并发顺序。
- 删除中途失败留下半删除状态 → 自底向上删除且 `task.json` 最后删除；`task.json` 消失前失败返回 `DELETE_TASK_FAILED` 并保留可读任务，重复删除可清理残留；极端只剩空目录时列表不可见。
- 分组/筛选 UI 改变任务项 DOM 影响既有测试或可访问性 → 保持 `task-item` 按钮纯标题与既有 `data-testid`，副信息作为同级元素；组头用原生 button + `aria-expanded`，筛选控件用 label 关联。

## Open Questions

无。阶段 2 的高风险取舍（架构落点、存储结构、IPC/错误码、后台补齐并发与失败策略、运行中并发策略、状态筛选口径）均已在本设计前由用户确认；接口选型（`view` + `tag/archive/tags`）和映射来源已在提案与实测事实中写明，不阻塞任务清单编写。若实现中发现 B 站接口字段与实测快照不符，按既有失败降级处理并记录范围外问题，不自行扩大契约。
