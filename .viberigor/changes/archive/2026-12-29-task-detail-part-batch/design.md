# Design

## Context

- 任务按「BVID + 分 P」独立建目录和记录，`dedupeKey` 与任务摘要的 `canonicalUrl` 固定为 `https://www.bilibili.com/video/<BVID>?p=<N>`；已有任务复用由 `TaskStore.createTask` 按该 URL 精确去重，返回 `created:false`。处理链由 `TaskOrchestration` 的全局单通道队列（`busy` / `pendingChains`）串行执行，每个任务另有每任务写锁。
- 任务详情顶部「视频信息」卡目前只渲染 `TaskVideoMetadata` 的字段、失败提示和「刷新信息」按钮；元数据由 `fetch-metadata` 作业经匿名 `GET x/web-interface/view` 与 `GET x/tag/archive/tags` 拉取，`executeMetadataItem` 用 `patchTask` 写入 `task.metadata`，失败由 `buildFailedMetadata` 保留旧字段并标 `status:'failed'`。元数据成功路径在 `source.title` 为空时用 `payload.title` 回填；`link` 阶段随后用分 P 元数据写 `source.title`/`source.videoTitle`，而 `updateTask` 合并时磁盘非空 `source.title` 优先，因此必须先保证分 P 标题只由 `link` 阶段写入（见 D1）。
- `TaskStore.createTask` 当前按 `listTasks()` → 查找 → `mkdir` → 写 `task.json` 执行，创建过程未按跨请求串行；若写 `task.json` 抛异常，新目录会留下并被后续列表记为 `skipped reason:'corrupt'`。本次批量/详情创建要求重复提交幂等、无半成品记录（见 D3）。
- 新建任务表单的分 P 预查走 `probe-parts` 和 `parseVideoPayloadParts`，校验规则为：`code === 0`、`data.bvid` 与请求一致、非空 `data.title`、非空对象数组 `data.pages`、`page` 唯一正整数、`cid` 正安全整数、`duration` 正有限数（页值优先、缺省回退 `data.duration`）、`part` 去空白为空时回退 `data.title`，按 `page` 升序且不读取 `ugc_season`。元数据客户端目前不解析 `pages`，也不校验 `data.bvid`，但对分区/统计/UP 主/简介/发布时间等元数据字段有既定的宽容降级语义（缺失 `tid_v2` 归 `未分类`、非法统计归 `null` 等）。
- `createLocalTaskPart(source, episodeNumber)` 已能按显式目标分 P 创建独立任务，但创建任务时仍会把 `created:false` 的复用结果也交给 `startChainWhenIdle`；`createLocalTask` 的短链显式 `p` 分支在复用时还会把已有任务的 `source.input` 改成新短链并写盘（`task-orchestration.ts:1280-1288`）。
- 归档经验：`bilibili-part-selection` 要求分 P 标题回退规则、已有任务精确 URL 匹配、`source.title`/`source.videoTitle` 合并保护与 `schemaVersion:1` 不迁移；`task-management-metadata` 要求对服务端已生效的结果无条件对账列表，只有当前详情渲染受 `activeTaskId`/请求 token/`stateEpoch` 保护，且测试清理前要等后台写盘结束；`bili-link-view-parse` 要求继续走匿名 `view`。本设计沿用同一套分 P 校验、放进既有 `metadata` 缓存、不引入通用 IPC，并处理标题写回、并发创建和失败清理。

## Goals / Non-Goals

**Goals:**

- 在任务详情「视频信息」卡内稳定显示该视频自身的分 P 列表，支持打开已有分 P 任务、创建单个缺失分 P、勾选多个缺失分 P 批量创建并进入现有单通道队列。
- 分 P 数据与元数据共用匿名 `view` 抓取、同一任务记录缓存、同一失败保留语义和同一刷新队列；旧任务按需补取，不批量迁移、不阻塞七阶段处理。
- 分 P 标题始终以 `link` 阶段写入的分 P 标题为准，不被元数据回填或并发合并覆盖；已有任务不被重建、改写或重复排队。
- 批量创建保持逐项独立、部分失败可恢复、重复及并发提交幂等；创建写入失败不留下损坏目录。
- 交互在列表轮询、切换任务、删除任务和旧响应迟到时保持确定状态，不丢选择、不重复提交、不显示错任务的结果。

**Non-Goals:**

- 不改变新建任务表单的单选分 P 流程，不在表单中提供多选或批量创建。
- 不新增跨任务的批量重试、批量取消、批量删除、删除视频、批量粘贴/校验结果或批量阶段控制。
- 不展开 `ugc_season` 合集，不访问合集内其他视频；不新增 B 站接口、Cookie/登录依赖或第三方依赖。
- 不为分 P 单独引入全局缓存、独立队列或独立 IPC 通道；不为旧任务做 schema 迁移、批量回填或改写未知字段。
- 不改变任务包、提示词、浏览器工作区、字幕和结果校验等无关流程。

## Impact Analysis

- **Direct changes**:
  - `src/shared/download-contracts.ts`：`BiliMetadataPayload` 增加必填 `pages: VideoPartOption[]`，`fetch-metadata` 作业输出随之携带分 P 列表；错误码和请求头不变。
  - `src/shared/task-schema.ts`：`TaskVideoMetadata` 增加可选 `pages?: VideoPartOption[]`；新增 `BatchCreatePartResult` / `BatchCreatePartsResult` 固定 IPC 返回类型；`cloneMetadata` 深拷贝 `pages`，`toTaskSummary` 继续经 `metadata` 透传。
  - `src/external/bilibili-view-parts.ts`（新增纯解析模块）、`src/external/bili-link-client.ts`、`src/external/bili-metadata-client.ts`：抽取并复用匿名 `view` 的 `pages[]` 校验；元数据客户端新增 `data.bvid` 与 `pages` 硬校验，保留其他元数据字段既有宽容降级；`parseVideoPayloadParts` 行为保持不变。
  - `src/worker/stage-worker.ts`：`fetch-metadata` 把客户端返回的 `pages` 原样放入作业结果；失败仍统一映射 `METADATA_FETCH_FAILED`，不改变阶段状态。
  - `src/pipeline/task-store.ts`：`createTask` 的规范 URL 检查到写入阶段改为实例内串行（独立创建队列），写 `task.json` 失败时尽力清理本次新建目录并返回失败，避免留下 `corrupt` 目录；其余读写/合并逻辑保持。
  - `src/main/task-orchestration.ts`：`isMetadataPayload` 校验 `pages`，`buildSuccessMetadata` 写入 `pages`，`buildFailedMetadata` 保留旧 `pages`；元数据成功路径只在 `pages.length === 1` 且 `source.title` 空白时回填标题；合并同任务正在执行的元数据请求；新增 `createLocalTaskParts(bvid, episodeNumbers)`；所有创建入口只在 `created === true` 时启动处理链，短链显式 `p` 复用时不再改写 `source.input`/写盘。
  - `src/main/ipc.ts`、`src/preload/index.ts`：新增固定通道 `tasks:createParts` 与窄 preload 方法 `createParts(bvid, episodeNumbers)`，沿用 origin 校验、参数校验、`settingsStore.load` 与 `ROOT_UNAVAILABLE`/`TASK_DIRECTORY_FAILED` 归一；`tasks:createPart`、`tasks:refreshMetadata` 签名不变，`refreshMetadata` 对同任务在途请求改为等待复用（见 D2）。
  - `src/renderer/task-panel.ts`、`src/renderer/styles.css`：信息卡内新增分 P 列表、加载/失败/重试、当前/已有/可创建状态、单建/打开/多选批量操作与逐项结果；新增按任务的自动补取状态机；新增 `TaskApi.createParts`；样式沿用现有变量并适配窄侧栏。
  - 测试：`tests/unit/bili-metadata-client.test.ts`、`tests/unit/bili-link-client.test.ts`（及新增分 P 解析用例）、`tests/unit/stage-worker.test.ts`、`tests/unit/download-contracts.test.ts`、`tests/integration/task-store.test.ts`、`tests/integration/task-orchestration.test.ts`、`task-management-flow.test.ts`、`local-scaffold-flow.test.ts`（创建流程回归）、`ipc-security.test.ts`、`tests/unit/renderer-task-panel.test.ts` 及旧任务兼容夹具。
  - 阶段 6 文档：`.viberigor/specs/local-task-workspace/spec.md`（含 `Task metadata backfill runs without blocking the list` 的手动刷新语义）、`bilibili-video-metadata/spec.md`，PRD 的 MVP 范围、R2 与「不做什么」，`architecture.md`（`task.json` 元数据字段、任务创建并发语义、IPC 表、数据流），`rules/project.md`，`domain-model.md`（区分创建前「待选择分 P」与任务详情中可操作的分 P 列表），以及 `roadmap.md` 中批量处理边界说明。
- **Upstream / downstream and interfaces**:
  - `TaskStore` 的 `task.json` 结构：`TaskVideoMetadata.pages` 为可选新增字段，继续使用 `schemaVersion:1`；`TaskSummary.metadata` 自动携带该字段，列表搜索、筛选、分类折叠不依赖它。`createTask` 并发调用从「可能重复创建」变为「一次创建、其余复用」，顺序调用的返回形状不变。
  - Worker `fetch-metadata` 输出契约：`Bili23JobOutcome` 的 metadata 多出 `pages`；主进程 `isMetadataPayload` 强制校验，旧 worker 载荷或非法 `pages` 会被当作抓取失败并保留旧缓存。Worker 与主进程同构建发布，无跨版本兼容窗口。
  - IPC/preload：新增固定通道 `tasks:createParts` 与 preload `createParts(bvid, episodeNumbers)`；`tasks:refreshMetadata` 签名不变，返回完整任务记录中 `metadata.pages` 可用；行为上同任务已有在途请求时等待并复用其结果，不再并发发起第二次请求。安全白名单、preload API 键列表测试必须同步更新；不新增通用 `invoke`。
  - 外部接口：继续只用匿名 `GET /x/web-interface/view` 和 `/x/tag/archive/tags`，请求头与主机白名单不变，不读取 `cookie.json`。
- **Existing data and state**:
  - 旧 `task.json` 可能完全无 `metadata`、`metadata` 成功但无 `pages`、或 `metadata` 失败且无 `pages`。加载/列表/打开任务不迁移记录；缺 `pages` 的旧任务在打开详情或手动刷新时按正常缓存路径补取，写入只更新 `metadata`（含可选 `pages`）并保留未知顶层字段。
  - 打开详情自动补取沿用现有元数据失败语义：失败时 `status:'failed'`、更新 `lastAttemptAt`/`errorCode`，但保留原有缓存字段和 `fetchedAt`；已有 `pages` 时失败不清空列表；IPC/根目录错误未写入 `failed` 时由渲染层按任务记录失败状态展示重试入口。
  - 批量创建产生的任务仍是普通独立 `?p=N` 任务记录和目录；回退应用后这些任务可照常读取处理，不会留下专用批量状态或临时目录。

## Decisions

### D1. 分 P 缓存放入既有 `metadata.pages`，解析与校验复用一套实现

- `TaskVideoMetadata` 新增 `pages?: VideoPartOption[]`，复用 `task-contracts.ts` 已有的 `{ episodeNumber, title, durationSeconds }` 结构；`BiliMetadataPayload.pages` 为必填。
- 在 `src/external/bilibili-view-parts.ts` 抽取 `view` 响应分 P 解析：校验规则与现有 `parseVideoPayloadParts` 完全一致，同时要求 `data.bvid` 等于请求 BVID；返回按 `page` 升序的 `pages` 和 `videoTitle`。`parseVideoPayloadParts` 继续在其上套单 P/多 P 模式判断。
- 元数据客户端先校验 `viewResponse` 的 `data.bvid` 与 `pages`（新增硬校验），再请求 tags；tags 失败或分 P 字段非法都返回 `METADATA_FETCH_FAILED`。**其余元数据字段保持现有宽容降级**：缺失/未知 `tid_v2` 归 `未分类`，`stat`、`owner`、`desc`、`pubdate`、`duration` 缺失或为 0 仍按现有规则降级为 `null`/默认值（`duration:0` 仅在页时长缺失回退时导致分 P 校验失败，夹具补齐分 P 页时长即可），不把「完整字段」误当作全部强制。成功载荷包含 `pages`。
- 主进程 `isMetadataPayload` 校验 `pages` 为非空、严格升序、唯一正整数分 P 序号，标题非空字符串，时长为正有限数；`buildSuccessMetadata` 写入克隆后的 `pages`；`buildFailedMetadata` 用展开保留旧 `pages` 并克隆，首次失败则省略 `pages`。`cloneMetadata` / `toTaskSummary` 深拷贝 `pages`，避免摘要和磁盘缓存共享数组引用。
- **标题写回规则**：元数据成功路径只在 `pages.length === 1` 且 `source.title` 空白时用 `payload.title` 回填 `source.title`；多 P 视频不回填，`source.title` 由 `link` 阶段写入分 P 标题（空回退 `videoTitle`）、`source.videoTitle` 由 `link` 阶段写入视频父标题。这样处理链运行中或之后打开新任务触发补取不会先把父标题写进 `source.title` 而挡住后续 `link` 写回；旧任务/现有单 P 刷新用例的标题回填行为保留。
- 放弃：顶层新增 `parts` 字段或独立 `partsStatus`。那会新增一套合并、失败保留、克隆和未知字段语义，并与现有元数据刷新/失败状态重复；放进 `metadata` 可自动复用 `mergeConcurrentTaskFields` 中磁盘 `metadata` 优先的保护。

### D2. 分 P 共用现有元数据抓取、队列与刷新通道，不新增分 P IPC

- `fetch-metadata` 一次匿名 `view` + `tag` 同时拿到元数据和分 P；`tasks:refreshMetadata` 通道和 preload `refreshTaskMetadata(taskId)` 保持不变，返回更新后的完整任务（其 `metadata.pages` 供详情使用）。
- `scheduleMetadataBackfill` 保持原规则：只调度 `metadata === undefined`、无活跃处理链且本次会话未尝试过的任务，不因旧任务有 metadata 但缺 pages 就在列表加载时批量请求。`link` 阶段成功后仍按现有逻辑入队后台元数据。
- 渲染层在详情渲染后判断：若没有有效 `pages` 且 `metadata?.status !== 'failed'`，自动调用一次 `refreshTaskMetadata(taskId)`，按任务记录内存自动尝试标记和 `partFetch` 状态（`idle/loading/failed`）；状态机规则：
  - 无有效 `pages` 且自动请求或手动刷新在途时显示「正在获取分 P…」；
  - 自动请求成功并写回有效 `pages` 后显示列表；
  - 自动请求因 IPC 异常、成功响应仍无有效 `pages` 或 `metadata.status === 'failed'` 结束时，均落到「失败 + 重试」状态；不依赖 `metadata.status` 一定被写入 `failed`；
  - `metadata.status === 'failed'` 且无 `pages` 首次渲染直接为失败状态，不自动重试；用户点击「刷新信息」或分 P 区域「重试」才发起新请求，并把该任务状态置回 loading；
  - 自动尝试标记只在用户显式重试时重新允许新一轮自动/手动请求，轮询重建详情 DOM 不重复触发。
- **同任务在途请求合并**：`TaskOrchestration.refreshMetadata` 的处理顺序固定为：① 先移除该任务尚未执行的后台项（保留手动刷新替换待执行后台项并插到队首的既有行为）；② 若该任务已有一个元数据请求在执行，则加入并等待该次尝试，复用其 `OrchestrationResult`（成功返回更新后任务、失败返回相同错误），不再排入第二个请求；③ 否则若该任务仍有尚未执行的手动/自动排队项（后台项已在①移除），将等待者挂到该排队项，不重复入队；④ 否则以手动项插到队首。等待者拿到的是被合并项的真实结果；后台项因 `task.metadata` 已写入而提前返回 `{ok:true, task}` 时，等待者得到该最新任务记录且不再额外抓取。失败后再次点击「刷新信息」因无在途请求会发起新尝试。
- 这改变了现有正式规格中「Manual refresh MUST start a new fetch」的字面语义（同任务在途时改为等待复用），属于本次对 `Task metadata backfill runs without blocking the list` 的修改；阶段 3/6 规格同步必须更新该句与相关场景，回归用例 `waits for an in-flight fetch ...` 按复用语义更新。用户显式点击且在途请求已结束时仍启动新抓取。
- 失败状态由现有 `buildFailedMetadata` 表达：保留旧字段和旧 `pages`，设置 `status:'failed'`、新的 `lastAttemptAt` 和 `errorCode:'METADATA_FETCH_FAILED'`，不触碰任何任务阶段。重试只由用户点击「刷新信息」或分 P 区域的「重试」触发。
- 放弃：新增 `tasks:fetchParts` 或只抓 `view` 的独立分 P 作业。那会多出第二套匿名客户端入口、队列、并发控制和失败状态；代价是 tags 接口失败时本次 `pages` 也不会更新，这与现有「元数据一次原子成功/失败」语义一致，通过重试解决。

### D3. 批量创建使用固定 `tasks:createParts` 契约，逐项独立、顺序执行，并补齐存储层幂等与清理

- 新 IPC 通道名称固定为 `tasks:createParts`，preload 窄方法为 `createParts(bvid: string, episodeNumbers: number[]): Promise<BatchCreatePartsResult>`。渲染层始终传当前任务的 BVID 和选中的分 P 序号。
- 共享返回契约：
  - `{ ok: true; results: BatchCreatePartResult[] }`，每个结果按分 P 序号升序，互不重复；
  - 单条成功：`{ episodeNumber, status: 'created' | 'reused', task: TaskSummary }`；单条失败：`{ episodeNumber, status: 'failed', code, message }`；
  - 参数/前置校验失败或开始前任务根目录不可用：`{ ok: false, code, message }`，沿用现有稳定错误码（BVID 非法为 `INVALID_BVID`，空数组、非法或重复序号为 `INVALID_EPISODE`，根目录问题归一 `ROOT_UNAVAILABLE`）。
- IPC 处理器在 `trusted` origin 校验后验证 `bvid` 字符串符合 `BV[0-9A-Za-z]+`、`episodeNumbers` 为非空数组且每项为正安全整数、无重复（顺序可乱序，服务端按升序处理），再 `settingsStore.load` 并调用 `taskOrchestration.createLocalTaskParts`。成功条目用 `toTaskSummary` 转换；任一条目返回 `ROOT_UNAVAILABLE` 或 `TASK_DIRECTORY_FAILED` 时，该条目归一为共享 `ROOT_UNAVAILABLE` 文本。顶层根目录失败沿用 `rootUnavailable()`。数组长度未设额外上限（本地单窗口、受信 origin、输入仅来自当前分 P 勾选）。
- `TaskOrchestration.createLocalTaskParts(bvid, episodes)`：先校验参数和根目录（开始前不可用直接返回失败，不产生任何任务），然后按升序逐项用该分 P 的规范 URL `https://www.bilibili.com/video/<BVID>?p=<N>` 作为 `source.input`，调用 `TaskStore.createTask(canonicalUrl, new Date(), target)`。已存在则结果为 `reused`，新建则结果为 `created` 并交给 `startChainWhenIdle` 排队。单项异常或存储失败只把该项记为 `failed`，继续处理其余分 P，不回滚已成功任务；不产生半成品目录（见下条）。若中途根目录不可用，后续项各自快速失败为 `ROOT_UNAVAILABLE`，已成功任务保留。
- **存储层幂等与清理**：`TaskStore.createTask` 增加实例级创建队列，把「`listTasks` 查重 → 选 id/创建目录 → 写 `task.json`」串行化，与按 `taskId` 的写队列分开；同一 Electron 单实例内并发的 `tasks:create` / `tasks:createPart` / `tasks:createParts` 因而严格至多创建一个同规范 URL 任务，其余返回 `created:false` 与已存任务。任务文件写入失败时尽力 `rm` 本次新建目录并返回 `{ok:false, code:'TASK_DIRECTORY_FAILED'/'ROOT_UNAVAILABLE', message}`（不再让异常逃逸留下 `corrupt` 空目录）；清理失败属极端磁盘错误，仍返回失败并记录原始消息。新增并发创建与写入失败清理测试。
- 单项创建沿用现有构造：`source.input` 为能直接定位该分 P 的规范 URL；创建返回时 `source.title` 仍按现有创建语义为空、阶段 `pending`，随后的 `link` 阶段写入分 P 标题（空回退视频标题）与 `source.videoTitle` 父标题（与现有显式 `p` 创建一致，不额外探测）。回归在 `link` 完成后断言 AC4 的标题语义，且验证多 P 元数据补取不会覆盖分 P 标题。
- 幂等性由串行化后的规范 URL 去重保证：相同分 P 第二次或并发提交返回 `reused`，不新建目录、不改写已有记录、不入队；全新建的 N 个任务按请求顺序进入现有单通道队列，同一时刻仍只有一条处理链。部分失败后再次提交，已成功分 P 由服务端复用，只有未成功的分 P 真正创建。
- 放弃：渲染层循环调用现有 `tasks:createPart` 并自行拼结果。虽然能完成创建，但会把批量校验、逐项状态和并发顺序留在 UI 层，无法形成固定的批量契约和边界测试；保留 `tasks:createPart` 给新建任务表单和详情单行创建，新增 `tasks:createParts` 专用于详情批量提交，仍然不引入通用 invoke。

### D4. 只有新建任务才启动处理链，复用任务不重复排队也不改写文件

- 将 `createTaskFromTarget` 以及 `createLocalTask` 的两个显式 `p`/短链创建分支改为：仅当 `TaskStore.createTask` 返回 `created:true` 时调用 `startChainWhenIdle`；`created:false` 只返回已存在的任务。`createLocalTaskParts` 与详情单行创建均遵循该规则。
- `createLocalTask` 的短链显式 `p` 分支改用 `createTaskFromTarget(trimmed, normalized.value)`（或等价地仅在 `created:true` 时写入 `source.input`）：新建任务保存原始短链输入，复用 `created:false` 时直接返回已有任务，不调用 `updateTask`、不改写 `source.input`、不入队。非短链显式 `p` 分支复用同样只返回已有任务。
- 这保证「打开已有分 P」和「批量中状态变为复用」都不会启动已有任务的处理链、改写已有任务文件或重复占用单通道；需要继续已有失败/待执行任务时仍由详情现有「开始处理/重试」显式触发。新建任务表单选中已有任务时仍打开它，只是不再因复用隐式重启/排队（行为变化记入 Compatibility）。
- 放弃：保留复用也入队的现状。那会使批量提交中的 `reused` 项重新进入队列，破坏幂等性与单写者约束，并与「复用不修改已有任务」冲突。

### D5. 详情分 P 区域的界面结构与状态机

- **位置**：在 `task-metadata-card` 内、现有元数据字段之后增加分 P 区域（统一 testid 前缀 `detail-part` / `detail-parts`），不改 header「视频信息」与「刷新信息」按钮；即使 `metadata` 缺失或失败，信息卡仍在原字段/提示之后渲染分 P 的加载或失败状态。
- **列表内容**：取 `metadata.pages`（渲染前按分 P 序号升序并做结构防御；缺失或非法视为未缓存）。有效且 `pages.length === 1` 时完全隐藏操作区；`pages.length > 1` 时每行显示 `P{n}`、分 P 标题（纯文本 + `title` 悬浮完整标题）和 `formatDuration` 时长，并附加状态：
  - 当前任务分 P（按当前 `episodeNumber` 匹配）：显示「当前」标记，无复选框、无操作按钮；
  - 已有任务分 P（用 `https://www.bilibili.com/video/<BVID>?p=<n>` 精确匹配当前完整 `tasks` 列表，与创建前表单同一规则）：显示「已有任务」标记和「打开任务」按钮，点击直接 `openTask(已有任务 id)`，不调用创建接口；
  - 其余分 P：显示复选框和单行「创建任务」按钮；不存在可创建分 P 时批量按钮保持禁用。
- **批量操作栏**：显示已选数量与「批量创建（N）」按钮；未选中、提交中或没有可创建分 P 时禁用。提交时按钮显示「提交中…」，所有分 P 复选框、单行创建、打开已有任务和重试按钮禁用，防止重复请求；按钮与复选框使用原生控件和关联 label，保持键盘可用。
- **状态归属**：选择集合、批次提交中状态、请求 token/来源 `taskId` 和逐项结果保存在渲染闭包内而非 DOM 中，`renderDetail` 因列表/阶段轮询重建 DOM 后按内存状态恢复勾选。非提交期间列表刷新若某已选分 P 变成已有任务则移出选择；提交期间不因轮询裁剪选择。切换任务时清空选择与结果展示，不把旧任务结果渲染到新任务；按任务保存自动补取尝试标记和 `partFetch` 状态，切回失败任务直接显示失败/重试而不自动重试。
- **加载/失败/重试**：按 D2 的 `partFetch` 状态渲染；无有效 `pages` 且刷新中显示「正在获取分 P…」；失败（元数据 `failed` 或自动/手动请求失败未落盘）显示固定提示「分 P 信息获取失败，可点击重试」和「重试」按钮，点击走同一 `callRefreshMetadata`；已有 `pages` 时保留列表，即使元数据刷新失败也只沿用现有信息卡失败提示与「刷新信息」重试。所有外部文本（分 P 标题、结果消息）只用 `textContent` 渲染。
- **单行创建**：调用现有 `createPart(规范 URL, n)`；成功（无论 `created` 真假）打开对应任务详情（新建任务会开始处理，已有任务只打开），当前任务记录不被修改；失败留在当前任务，在 `errorRegion` 显示错误码/消息，恢复控件。当前任务的 BVID 缺失/非法时禁用创建并显示明确错误，不发送伪造输入。
- **批量提交**：调用 `createParts(bvid, 选中序号数组)`；成功响应后保存逐项结果并展示「P{n} 已创建 / P{n} 已复用已有任务 / P{n} 创建失败: code message」，把 `created`/`reused` 从选择中移除、把 `failed` 保留为勾选以便只重试失败项，然后无条件 `refreshList()` 对账服务端已创建任务并重渲染当前详情，使新分 P 变为「已有任务」。若响应到达时用户已切到别的任务，仍刷新全局任务列表，但不覆盖新任务详情和状态。任一失败项为 `ROOT_UNAVAILABLE` 时显示根目录恢复入口，其余失败项仍按项展示。整批接口失败时在 `errorRegion` 显示错误并保留当前选择与结果区域可重试。
- **防迟到响应**：批量/单行的详情侧更新继续用请求 token、`activeTaskId`、`stateEpoch`、`deletedTaskIds` 校验；已生效的任务创建只丢弃当前任务 UI 更新，不丢弃列表对账。渲染层同一时刻只允许一个分 P 创建操作（单行或批量）在途，避免重复点击和并发创建。
- **样式**：新增 `.detail-parts-*` 类放在 `styles.css` 的详情信息卡区域，使用现有 `--color-*`、`--spacing-unit`、`--radius-*` 变量；列表设最大高度并纵向滚动，行内标题省略但保留 `title`，操作区可换行，避免窄侧栏横向溢出。

### D6. 列表、阶段与状态缓存保持既有兼容语义，文档在阶段 6 对齐

- 不修改 `schemaVersion`，不新增迁移或重写未知字段的逻辑；`TaskStore` 现有串行写队列、`patchTask`、`createTask` 规范 URL 去重和 `mergeConcurrentTaskFields` 保留，仅按 D3 补齐 `createTask` 的跨请求串行与写失败清理。元数据抓取仍在 `patchTask` 内基于磁盘最新任务修改 `metadata`，因此并发的 `link`、重命名或重试写回不会丢掉新写入的 `pages`（`updateTask` 合并时磁盘 `metadata` 优先）；`source.title` 由 D1 规则避免父标题抢占分 P 标题。
- 旧任务的标题、列表、搜索、分类、阶段详情和既有 `data-testid` 不变；新增字段只在元数据卡片内追加分 P 区域。旧任务加载本身不改写文件，补取/刷新仍按原有元数据缓存路径写回并保留未知字段。
- 阶段 6 更新 PRD、正式规格、架构、项目规则、领域模型和 roadmap：明确「创建前表单仍单选；任务详情可按视频自身分 P 列表打开已有任务、单建或批量创建缺失分 P 并进入单通道队列；不展开合集、不做跨任务批量阶段操作」，并记录 `tasks:createParts`、`metadata.pages`、匿名分 P 解析规则、同任务元数据在途请求合并（含更新 `Manual refresh` 规格句）及创建复用不入队语义。

## Compatibility

- **持久化数据**：`schemaVersion` 保持 `1`；`TaskVideoMetadata.pages` 是可选字段。无 `metadata`、`metadata` 缺 `pages`、`metadata.status:'failed'` 无 `pages` 的旧记录均可读取；不要求迁移，不批量改写。列表/详情读取旧记录时未知顶层字段保持原样；补取/刷新写回保留已有字段，失败保留既有缓存字段与 `fetchedAt`。
- **Worker/主进程接口**：`fetch-metadata` 结果新增必填 `pages`，主进程校验失败时按现有失败路径处理；worker 与主进程同一构建，不存在需要兼容的旧载荷运行时。更新全部既有 `Bili23JobOutcome`/元数据/worker 测试夹具，使旧测试覆盖新必填字段。
- **IPC/preload**：`tasks:create`、`tasks:createPart`、`tasks:refreshMetadata` 的参数、返回形状与错误码保持；`tasks:refreshMetadata` 返回的完整记录中 `metadata` 可能多出 `pages`，且同任务在途请求从「排队后再抓一次」变为「等待并复用当前尝试结果」（需同步修改正式规格及既有集成测试）。新增固定通道 `tasks:createParts` 与 preload `createParts`，同步更新 `tests/integration/ipc-security.test.ts` 的通道白名单和 preload 键数组，不开放通用 invoke。
- **TaskStore 行为**：`createTask` 现在并发安全且写文件失败不遗留损坏目录；顺序调用返回值与 `task.json` 内容不变。复用（任意创建入口 `created:false`）不再隐式调用 `startChainWhenIdle`，且短链显式 `p` 复用不改写 `source.input`/任务文件；已有任务继续处理通过显式重试。详情新增分 P 操作与批量创建；新建任务表单的分 P 单选、取消、加载、失败及已有任务打开行为不变。
- **回退兼容**：旧版本应用按 `schemaVersion:1` 读取新记录时会读取并透传未知的 `metadata.pages`，不影响现有七阶段流程；但旧版本元数据刷新会按自身字段重建 `metadata` 而不保留 `pages`（失败时保留无 `pages` 的旧 metadata 并标 `failed`），回退期间再刷新会丢失分 P 缓存。重新升级后，`metadata.status:'ok'` 缺 `pages` 时打开详情自动补取；若已落成 `failed` 无 `pages`，首次显示失败态，用户点击「重试」即可补取（不损坏任务和阶段）。批量创建出的任务没有特殊类型，回退后仍是普通任务。

## Regression Scope

- **External/worker**：匿名 `view` 分 P 解析（顺序、空白 `part` 回退、`ugc_season` 忽略、`bvid` 不一致/重复 `page`/非法 `cid`/缺页时长/`code!==0` 失败）、元数据客户端无 Cookie、tags/view 失败、非法 `bvid`/`pages` 映射 `METADATA_FETCH_FAILED`、其他字段宽容降级用例保留；`tests/unit/bili-metadata-client.test.ts` 默认与降级 view 夹具补齐 `bvid` 与含有效页时长的 `pages`（不改降级断言）；`tests/unit/stage-worker.test.ts` `FakeClient`/`fetch-metadata` 输出含 `pages`；`tests/unit/download-contracts.test.ts` `fetch-metadata` 形状夹具同步；`task-orchestration.test.ts` 的 `metadataDone` 及 `task-management-flow.test.ts` 元数据夹具补充 `pages`（`local-scaffold-flow.test.ts` 无元数据夹具，仅作创建流程回归）。
- **Store**：`TaskStore.createTask` 并发同一规范 URL 只创建一个任务、其余 `created:false`；模拟写 `task.json` 失败时清理新建目录、不出现 `skipped corrupt`、重试可成功；`patchTask` 与并发 `updateTask` 保留 `pages`；合并时磁盘 `source.title`/`metadata` 优先语义保持。
- **Main/orchestration**：`isMetadataPayload` / `buildSuccessMetadata` / `buildFailedMetadata` 的 `pages` 写入、保留、非法拒绝；元数据成功仅在单 P 且标题空白时回填 `source.title`，多 P 补取不填父标题、`link` 完成后分 P 标题与父标题正确（含补取先于/晚于 `link` 的竞争用例）；`createLocalTaskParts` 校验、顺序、部分失败、复用幂等、并发创建幂等、单通道排队、复用不入队；单行 `createLocalTaskPart` 复用不排队；`createLocalTask` 短链显式 `p` 复用不改写 `source.input`、不写盘、不入队；旧任务无 metadata/缺 pages 的读取与补取；元数据后台队列与手动/自动刷新合并（更新既有 `waits for an in-flight fetch...` 用例为等待复用、后台项提前返回最新任务、失败后再次点击发新请求）、`metadataAttemptedIds` 不自动重试、测试清理等待写盘结束。
- **IPC/preload/安全**：`tasks:createParts` origin 拒绝、非字符串 BVID/非数组/空数组/非法项/重复项/越界整数/超大值拒绝、根目录异常归一、成功条目转换为摘要；preload 固定 API 键和通道白名单同步；`tasks:refreshMetadata` 复用行为回归；匿名请求与日志/产物无 Cookie 值回归。
- **Renderer**：单 P 隐藏；多 P 排序/当前/已有/可创建状态；打开已有任务不调用创建；单行创建成功打开与失败保留；勾选、取消、批量禁用/提交中、轮询重建保留选择、切换任务隔离、逐项结果与部分失败只重试失败项；加载/失败/重试/自动补取不循环，含自动请求 IPC 异常/根目录错误后显示失败而非永久加载；XSS 纯文本；旧元数据卡字段与简介展开等现有用例；窄侧栏样式。`tests/unit/renderer-task-panel.test.ts` 默认 `taskMetadata()` 夹具增加单 P `pages` 以保持既有用例不触发自动补取，缺 `pages`/自动补取/异常用例显式配置 `refreshTaskMetadata` mock 并隔离断言。
- **集成/文档**：任务列表与详情流程、任务管理/本地脚手架流程、旧任务夹具回归；阶段 5 运行 `npm run lint`、`npm run typecheck`、全量 `npm test -- --maxWorkers=1 --testTimeout=30000`、`npm run make` 并记录结果；阶段 6 检查 PRD/规格/架构/规则/领域模型/roadmap 与新边界一致。

## Rollback

- 代码按阶段 4 各检查点提交分段回退（`git revert` 对应提交或整体撤销本变更提交），重新构建即可；不涉及数据库、外部服务或生产数据迁移。
- 存量数据无需备份恢复：新增的 `metadata.pages` 是可忽略的可选字段；回退版本按 `schemaVersion:1` 仍能读取旧任务和新创建任务，未知字段透传（旧版本刷新元数据会短暂丢掉 `pages`；重新升级后若 metadata 为 `ok` 缺 `pages` 则打开详情自动补取，若为 `failed` 缺 `pages` 则点击「重试」补取，不影响任务与阶段）。回退应用后已有的独立分 P 任务继续按普通任务处理。
- 回退验证由兼容用例覆盖（旧形状记录可读、写入保留未知字段、新记录去掉/忽略 `pages` 后列表/详情仍正常）；若已创建批量任务后需要撤销应用版本，不需要删除或重写任务目录，用户可在回退版本中按现有删除任务操作处理。

## Checkpoints

- L3 阶段 4 按以下检查点分段实施，每个检查点结束先跑所列定向验证并留下独立提交作为恢复点，然后停下请用户确认；若用户在阶段 2/3 门禁当次明确授权连续推进，则记录验证证据后继续下一段。每个任务仍先写会失败的测试再实现。
  1. **检查点 1（shared/external/worker 数据契约）**：完成 `TaskVideoMetadata.pages`、`BiliMetadataPayload.pages`、匿名 `view` 分 P 解析抽取与 `bvid`/`pages` 硬校验（保留其他宽容降级）、元数据客户端/worker 输出、批量创建结果类型定义；同步 `bili-metadata-client.test.ts`、`stage-worker.test.ts`、`download-contracts.test.ts` 及相关夹具。验证：`tests/unit/bili-metadata-client.test.ts`、`tests/unit/bili-link-client.test.ts`、`tests/unit/stage-worker.test.ts`、`tests/unit/download-contracts.test.ts` 通过，`npm run typecheck` 通过。
  2. **检查点 2（store/main/IPC/preload）**：完成 `TaskStore.createTask` 并发串行与写失败清理、元数据校验/构建/克隆与单 P 标题回填规则、元数据在途请求合并、`createLocalTaskParts`、所有创建入口仅新建入队、短链显式 `p` 复用不写 `source.input`、`tasks:createParts` 通道与 preload `createParts` 及安全/集成测试；同步元数据夹具。验证：`tests/integration/task-store.test.ts`（含并发与清理）、`tests/integration/task-orchestration.test.ts`、`task-management-flow.test.ts`、`local-scaffold-flow.test.ts`、`ipc-security.test.ts` 定向通过，`npm run typecheck` 通过。
  3. **检查点 3（renderer/样式）**：完成详情信息卡分 P 区域、选择/批量/结果状态机、按任务自动补取 `partFetch` 状态机、单行/批量操作、样式和 renderer 测试；迁移默认夹具并新增自动补取/异常用例。验证：`tests/unit/renderer-task-panel.test.ts` 及相关 renderer 测试通过，`npm run lint`、`npm run typecheck` 通过，随后进入阶段 5 全量回归、规格一致性检查与独立审查。

## Risks / Trade-offs

- 元数据与分 P 共用 `view + tag` 抓取，tags 接口失败会导致本次分 P 也不能更新 → 与现有元数据原子成功/失败语义一致；界面保留旧 `pages` 并提供「刷新信息/重试」，不阻塞阶段流程。
- 严格校验 `pages` 和 `data.bvid` 会让既有元数据/worker/集成夹具需要同步更新 → 同一构建同步更新全部夹具并新增非法载荷测试；明确保留其他字段宽容降级，避免误杀合法降级响应。
- 自动补取与后台/手动元数据并发造成重复请求或自动重试 → 主进程合并同任务在途/排队请求并移除待执行后台项；渲染层按任务状态机与自动尝试标记阻止循环，IPC 错误也落到失败重试态；规格同步记录手动刷新复用语义。
- 并发写回（`link`、重命名、元数据刷新）丢失新增 `pages` 或覆盖分 P 标题 → 继续在 `TaskStore.patchTask` 内基于磁盘最新记录更新 `metadata`，复用 `mergeConcurrentTaskFields` 的磁盘元数据优先；元数据成功仅单 P 回填标题，多 P 由 `link` 独占 `source.title`；补竞争回归。
- 并发创建（批量 + 表单或其他 IPC）产生重复任务或半成品目录 → `TaskStore.createTask` 实例内创建串行化并在写失败时清理新建目录；回归并发和写入失败用例。
- 批量创建与轮询/切换任务竞态导致重复提交、选择丢失或结果写错任务 → 渲染层单飞创建状态 + 请求 token/`activeTaskId`/`stateEpoch` 校验，服务端规范 URL 去重且复用不入队；服务端成功结果始终触发列表对账。
- 严格「不迁移旧任务」与打开补取写缓存看似冲突 → 不批量迁移、不在加载/列表时改写；只有打开详情或用户刷新按既有元数据缓存路径补取并保留未知字段、保留旧字段。失败时沿用既有 `status:'failed'` + 保留缓存字段语义。
- 既有 renderer 用例默认元数据夹具缺 `pages`，自动补取会改变调用次数/错误区 → 默认夹具补单 P `pages` 保持旧用例稳定，缺 `pages` 用例显式配置 mock，检查点 3 集中处理。
- 长分 P 列表在窄侧栏影响布局或渲染量 → 全部条目以简单文本节点显示在限高滚动容器内，标题省略带 `title`，不引入额外请求或复杂虚拟列表。

## Open Questions

- 无。D1–D6 已确定契约、缓存位置、标题归属、补取/重试与在途合并规则、批量接口、并发创建串行化和渲染状态机；其中「手动刷新在同任务在途时等待复用」需在阶段 3/6 更新正式规格，阶段 2 门禁由用户确认这些决定。
