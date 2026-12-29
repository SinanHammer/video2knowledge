# Design

## Context

- 任务按「BVID + 分 P」独立建目录和记录，`dedupeKey` 与任务摘要的 `canonicalUrl` 固定为 `https://www.bilibili.com/video/<BVID>?p=<N>`；已有任务复用由 `TaskStore.createTask` 按该 URL 精确去重，返回 `created:false`。上一变更已让 `createTask` 实例内串行并做写失败清理，且所有创建入口只在 `created:true` 时调用 `startChainWhenIdle`，复用不写盘、不入队。处理链由 `TaskOrchestration` 的全局单通道队列（`busy` / `pendingChains`）串行执行。
- 任务详情「视频信息」卡目前渲染元数据字段、失败提示、分 P 区域（`buildDetailParts`）和「刷新信息」按钮。元数据由 `fetch-metadata` 作业经匿名 `GET x/web-interface/view` 与 `GET x/tag/archive/tags` 拉取，`executeMetadataItem` 用 `patchTask` 写 `task.metadata`；`buildSuccessMetadata` 写 `pages`，`buildFailedMetadata` 保留旧字段与旧 `pages`。元数据成功路径只在单 P 且 `source.title` 空白时回填标题。
- 匿名 `view` 解析已抽到 `src/external/bilibili-view-parts.ts`，只校验并返回目标视频自身的 `pages[]`，明确忽略 `ugc_season`。`src/external/bili-metadata-client.ts` 的 `parseView` 调用该解析，把 `pages` 放进 `BiliMetadataPayload`；主进程 `isMetadataPayload` 强制校验 `pages`，`buildSuccessMetadata`/`buildFailedMetadata`/`cloneMetadata` 克隆并保留它。其余元数据字段保持宽容降级语义。
- 渲染层当前以 `partFetchByTaskId` 记录按任务的自动补取状态：详情渲染后若没有有效 `pages` 且元数据不是失败态，自动调用一次 `refreshTaskMetadata(taskId)`；`resolvePartArea` 决定分 P 区域隐藏/列表/加载/失败，失败或空结果落失败态且不自动重试；同任务在途/排队元数据请求由 `refreshMetadata` 合并复用。
- `ugc_season` 是 B 站合集：`data.ugc_season = { id, title, sections: [{ title, episodes: [{ bvid, title, page: { page, duration, ... }, arc: { duration, ... }, ... }] }] }`。合集里每一集是独立 BV；`page.page` 是该集指向的分 P（单 P 集通常为 1），缺省按 P1。`view` 响应中 `ugc_season` 可能不存在或为 `null`。上一变更明确不展开合集；本次只读取同一匿名 `view` 响应中的 `ugc_season`，不访问合集内其他视频接口，也不改变 `link` 阶段把其他合集集信息写入 `source` 的禁令。
- 归档经验：`task-detail-part-batch` 记录了分 P 缓存放入 `metadata`、共用匿名抓取、创建串行与瞬态 `rename` 重试、创建仅新建入队、渲染层按任务隔离自动补取与批量结果等做法；`task-management-metadata` 要求服务端已生效结果无条件对账列表、当前详情渲染受 `activeTaskId`/token/`stateEpoch` 保护、测试清理前等后台写盘结束；`bilibili-part-selection` 要求分 P 标题与 `source.title` 语义、`schemaVersion:1` 不迁移；`bili-link-view-parse` 要求继续走匿名 `view`。本设计沿用同一套缓存、抓取、创建与界面状态模式，并把合集作为与分 P 并列的第二个可选缓存字段。

## Goals / Non-Goals

**Goals:**

- 在任务详情「视频信息」卡内展示当前任务视频所属整个合集（所有分区、全部集数、保留分区标题与接口顺序），标记当前集、已有任务集与可创建集。
- 支持从合集列表打开已有任务、创建单个缺失集任务、勾选多个缺失集批量创建独立任务并自动进入现有单通道队列；逐项结果、部分失败可恢复、重复/并发提交幂等。
- 合集数据与元数据、分 P 共用匿名 `view` 抓取、同一任务记录缓存、同一失败保留语义与同一刷新合并机制；旧任务缺合集数据时打开详情自动补取一次，不批量迁移、不阻塞七阶段处理。
- 现有分 P 列表与批量创建、新建任务表单（仍不展开合集、分 P 单选）、任务列表、链接解析、单写者锁和任务包/结果流程不变。
- 交互在列表轮询、切换任务、删除任务和迟到响应时保持确定状态，不丢选择、不重复提交、不把结果显示到错误任务。

**Non-Goals:**

- 不在新建任务表单展示或选择合集，不改变分 P 预查与单选流程。
- 不展开合集内某一集自身的其他分 P；合集列表每集只对应一个条目（按该集 `page.page`，缺省 P1）。
- 不新增跨任务的批量重试、批量取消、批量删除、批量粘贴结果或批量阶段控制。
- 不新增 B 站接口、不读取或发送 Cookie、不引入第三方依赖；不改变 `link` 阶段 `source` 字段与 `bili23-download` 行为。
- 不为合集单独引入全局缓存、独立队列、独立 IPC 通道或独立网络客户端；不为旧任务做 schema 迁移、批量回填或改写未知字段。
- 不改变任务包、提示词、浏览器工作区、字幕和结果校验等无关流程。

## Impact Analysis

- **Direct changes**:
  - `src/shared/task-contracts.ts`：新增 `VideoCollectionEpisode`（`bvid`、`page`、`title`、`durationSeconds`）、`VideoCollectionSection`（`title`、`episodes`）、`VideoCollection`（`id`、`title`、`sections`）与 `CollectionEpisodeTarget`（`bvid`、`page`）。
  - `src/shared/download-contracts.ts`：`BiliMetadataPayload` 增加必填 `collection: VideoCollection | null`；`fetch-metadata` 作业输出随之携带合集。
  - `src/shared/task-schema.ts`：`TaskVideoMetadata` 增加可选 `collection?: VideoCollection | null`；新增 `BatchCreateCollectionEpisodeResult` / `BatchCreateCollectionEpisodesResult`；`cloneMetadata` 深拷贝 `collection`（含 `null`），`toTaskSummary` 继续经 `metadata` 透传。
  - `src/external/bilibili-view-collection.ts`（新增纯解析模块）：解析并校验 `view` 响应 `data.ugc_season`；无合集或结构不可用时返回 `null`，不使元数据抓取失败。`src/external/bili-metadata-client.ts` 的 `parseView` 把解析结果放入 `metadata.collection`。
  - `src/worker/stage-worker.ts`：`fetch-metadata` 把客户端返回的 `collection` 原样放入作业结果；失败仍统一映射 `METADATA_FETCH_FAILED`，不改变阶段状态。
  - `src/main/task-orchestration.ts`：`isMetadataPayload` 校验 `collection` 为 `null` 或合法合集对象；`buildSuccessMetadata` 写入深拷贝合集（无合集写 `null`）；`buildFailedMetadata` 保留旧合集（含 `null`）并深拷贝，首次失败省略；新增 `createLocalTaskCollectionEpisodes(targets)`；提取内部批量创建辅助逻辑复用到分 P 批量创建，保持逐项 `created`/`reused`/`failed`、仅新建入队、单项失败继续。
  - `src/main/ipc.ts`、`src/preload/index.ts`：新增固定通道 `tasks:createCollectionEpisodes` 与窄 preload 方法 `createCollectionEpisodes(episodes)`；沿用 origin 校验、参数校验、`settingsStore.load` 与 `ROOT_UNAVAILABLE` 归一。单条合集创建复用现有 `tasks:createPart`，不新增单条通道；`tasks:refreshMetadata` 签名与在途合并语义不变。
  - `src/renderer/task-panel.ts`、`src/renderer/styles.css`：详情信息卡在分 P 区域之后新增合集区域（testid 前缀 `detail-collection`）；新增合集读取/校验、加载/失败/重试状态、当前/已有/可创建标记、打开已有任务、单行创建、多选批量创建、逐项结果与任务切换隔离；把现有按任务抓取状态扩展为分 P 与合集共用的一次元数据补取状态机；新增 `TaskApi.createCollectionEpisodes`。
  - 测试：`tests/unit/bili-metadata-client.test.ts`、`tests/unit/bili-link-client.test.ts`、`tests/unit/stage-worker.test.ts`、`tests/unit/download-contracts.test.ts`、`tests/integration/task-store.test.ts`、`tests/integration/task-orchestration.test.ts`、`task-management-flow.test.ts`、`local-scaffold-flow.test.ts`、`tests/integration/ipc-security.test.ts`、`tests/unit/renderer-task-panel.test.ts`、`tests/integration/task-detail-parts-flow.test.ts`（及新增合集流程用例）与旧任务兼容夹具。
  - 阶段 6 文档：`.viberigor/specs/local-task-workspace/spec.md`、`.viberigor/specs/bilibili-video-metadata/spec.md`，PRD 的 R2/R14/MVP/「不做什么」/界面与状态，`architecture.md`（`task.json` 元数据字段、IPC 表、数据流）、`rules/project.md`、`domain-model.md`（区分视频自身分 P、合集条目与创建前分 P 选择）、`roadmap.md` 中合集边界说明与 `README.md`。
- **Upstream / downstream and interfaces**:
  - `TaskStore` 的 `task.json`：`TaskVideoMetadata.collection` 为可选可空字段，`schemaVersion` 保持 `1`；`TaskSummary.metadata` 自动携带；列表搜索、筛选、分类折叠不依赖它。`TaskStore.createTask` 不改接口，本次直接复用其串行创建与复用语义。
  - Worker `fetch-metadata` 输出契约：`BiliMetadataPayload` 新增必填 `collection`（`VideoCollection | null`）；主进程强制校验，非法合集载荷按抓取失败处理并保留旧缓存。worker 与主进程同构建发布，无跨版本兼容窗口。
  - IPC/preload：新增固定通道 `tasks:createCollectionEpisodes` 与 `createCollectionEpisodes(episodes)`；参数为 `{ bvid, page }[]`，返回逐项结果；`tasks:createPart` 继续用于单条创建；`tasks:refreshMetadata` 返回的完整任务 `metadata` 可能多出 `collection`。安全白名单与 preload API 键列表测试必须同步更新，不开放通用 invoke。
  - 外部接口：继续只用匿名 `GET /x/web-interface/view` 与 `/x/tag/archive/tags`，请求头、主机白名单与无 Cookie 约束不变；`ugc_season` 与 `pages` 来自同一次 `view` 响应，不额外请求合集内其他 BV。
- **Existing data and state**:
  - 旧 `task.json` 可能无 `metadata`、`metadata` 成功但无 `collection`（上一版本已缓存 `pages` 或更早版本两者都无）、或 `metadata` 失败且无 `collection`。加载/列表/打开任务不迁移记录；缺合集数据时在打开详情或手动刷新时按正常缓存路径补取，写入只更新 `metadata`（含可选 `collection`）并保留未知顶层字段。
  - 成功抓取但视频没有合集时写入 `collection: null`，表示“已确认无合集”，避免反复自动补取；旧记录缺少该属性（`undefined`）表示“未知/未抓取”。
  - 打开详情自动补取沿用现有元数据失败语义：失败时 `status:'failed'`、更新 `lastAttemptAt`/`errorCode`，但保留原有缓存字段、`fetchedAt`、已有 `pages` 与已有 `collection`；IPC/根目录错误未写入 `failed` 时由渲染层按任务记录失败状态展示重试入口。
  - 合集批量创建产生的任务仍是普通独立 `?p=<page>` 任务记录和目录；回退应用后这些任务可照常读取处理，不会留下专用合集状态或临时目录。

## Decisions

### D1. 合集作为元数据的可选可空字段缓存，解析失败降级为无合集

- 在 `src/shared/task-contracts.ts` 定义：
  - `VideoCollectionEpisode { bvid: string; page: number; title: string; durationSeconds: number }`
  - `VideoCollectionSection { title: string; episodes: VideoCollectionEpisode[] }`
  - `VideoCollection { id: number; title: string; sections: VideoCollectionSection[] }`
  - `CollectionEpisodeTarget { bvid: string; page: number }`
- `TaskVideoMetadata` 新增 `collection?: VideoCollection | null`；`BiliMetadataPayload.collection` 为必填 `VideoCollection | null`。`collection: null` 表示已抓取且无合集；`undefined` 只出现在旧记录中表示未知。
- 新增 `src/external/bilibili-view-collection.ts` 导出 `parseBilibiliViewCollection(body, expectedBvid): VideoCollection | null`：
  - 先校验 `code === 0`、`data` 为对象、`data.bvid` 等于请求 BVID；不满足返回 `null`（`parseView` 已先经分 P 解析做同样的硬校验）。
  - `data.ugc_season` 缺失或为 `null` 返回 `null`；不是对象、`id` 非正安全整数、`title` 去空白为空、`sections` 非数组或为空时返回 `null`。
  - 按接口顺序遍历 `sections`：保留合法分区（`title` 去空白非空、`episodes` 为数组）；对每个 `episodes` 条目取 `bvid`（须符合 `^BV[0-9A-Za-z]+$`）、`title`（去空白非空，空时回退 `arc.title` 去空白，仍空则跳过该条）、`page`（`page` 或 `page.page` 缺失或为 `null` 时缺省 `1`；存在但不是正安全整数时视为损坏并跳过该条，绝不把损坏值伪造成 P1）、`durationSeconds`（优先 `page.duration`，否则 `arc.duration`，须正有限数，否则跳过该条）。跳过非法条目和空分区；没有有效分区时返回 `null`。保留接口顺序，不排序、不去重。
  - 该解析**不使元数据抓取失败**：`ugc_season` 缺失或结构异常只降级为 `collection: null`，保留 `pages` 与其他元数据字段；只有网络/HTTP/分 P 硬校验/tags 失败才走 `METADATA_FETCH_FAILED`。这样 B 站合集结构变化不会拖垮已有元数据与分 P 功能；网络失败仍可通过失败态与重试恢复。
- `parseView` 调用 `parseBilibiliViewCollection` 并把结果放入 `collection`。主进程 `isMetadataPayload` 要求 `collection` 属性存在且为 `null` 或合法合集（`id` 正安全整数、`title` 非空、`sections` 非空、分区标题非空、`episodes` 非空、每项 `bvid` 合法、`page` 正安全整数、标题非空、时长正有限）。`buildSuccessMetadata` 写入深拷贝合集或 `null`；`buildFailedMetadata` 在 `previous.collection !== undefined` 时深拷贝保留（含 `null`），首次失败省略该字段；`cloneMetadata`/`toTaskSummary` 深拷贝。
- 放弃：为合集新增顶层 `collection` 或独立缓存状态。那会新增一套合并、失败保留、克隆和未知字段语义；放进 `metadata` 可复用现有 `metadata` 合并保护与刷新队列。

### D2. 合集共用匿名 `view`、元数据队列与详情自动补取状态机

- `fetch-metadata` 一次匿名 `view` + `tag` 同时拿到元数据、分 P 与合集；`tasks:refreshMetadata` 通道、preload 方法、同任务在途/排队请求合并顺序（移除待执行后台项 → 合并到在途项 → 合并到已排队项 → 新手动项插队首）和 `scheduleMetadataBackfill` 规则全部不变。
- 渲染层把现有 `partFetchByTaskId` 扩展为详情元数据抓取状态（按任务保存 `loading` / `failed`，代码可重命名为 `detailFetchByTaskId`），由统一 `resolveDetailAreas(taskId, detail)` 同时计算分 P 区域与合集区域：
  - 分 P 有效数据：`extractValidPages(metadata)`（沿用现有校验与升序）；`pages.length === 1` 隐藏分 P 区域，`> 1` 显示列表，`0` 视为缺失。
  - 合集有效数据：读取 `metadata.collection`；属性缺失或形状非法视为“未知”，`null` 视为“已确认无合集”，合法对象按防御校验取全部有效集数（损坏条目忽略；损坏 `page` 不用于创建）。隐藏合集区域的条件仅为“已确认无合集（`null`）”或“有效总集数 `<= 1`”；“未知”不隐藏区域容器，而是按抓取状态渲染加载或失败 + 重试，抓取成功后得到 `null`/单集再隐藏；有效总集数 `> 1` 时显示列表。
  - 需要补取的条件：分 P 缺失（`pages.length === 0`）或合集未知（`metadata` 缺 `collection` 或形状非法）。两者都满足（数据已知或可展示）时删除该任务抓取状态，不自动请求。
  - 任一区域需要补取且抓取状态为 `loading`：未知/缺失区域显示加载态；已有数据区域照常显示列表/隐藏。抓取状态为 `failed` 或 `metadata.status === 'failed'`：未知/缺失区域显示失败 + 重试；已有数据区域照常显示列表/隐藏，信息卡已有失败提示保留。否则置 `loading` 并自动调用一次 `refreshTaskMetadata(taskId)`。
  - 自动补取成功写回后，`resolveDetailAreas` 看到 `pages` 与 `collection` 均已知即删除状态；若成功响应仍缺数据或 IPC 异常，`callRefreshMetadata` 落 `failed`，之后不自动重试，只能由用户点击「刷新信息」或对应区域「重试」（`beginManualRefresh`）重新发起。用户手动刷新期间，缺失区域显示加载态；失败后保留已有数据并显示失败 + 重试。
  - 旧任务（上一版本缓存了 `pages` 但无 `collection`）打开详情会因合集未知自动补取一次；`metadata.status === 'failed'` 且缺合集的旧任务首次直接显示合集失败 + 重试，不自动重试；`collection: null` 的成功结果不会触发后续自动请求。
- 失败状态仍由现有 `buildFailedMetadata` 表达，保留旧字段与旧合集，不触碰任何任务阶段；重试只由用户点击「刷新信息」或区域「重试」触发。
- 放弃：新增只抓合集的 `tasks:fetchCollection` 或独立 worker 作业。那会多出第二套匿名客户端、队列、并发控制和失败状态，并可能与现有元数据刷新竞争写 `metadata`；共用现有抓取与合并规则更一致。

### D3. 合集创建复用现有创建通道与单通道队列，新增固定批量 IPC

- 单条合集创建复用现有 `tasks:createPart` 与 `createLocalTaskPart(canonicalUrl, page)`：渲染层仅对可创建条目调用 `createPart(https://www.bilibili.com/video/<BVID>?p=<page>, page)`；已有任务条目直接 `openTask(已有任务 id)`，不调用创建接口。新任务仍由 `link` 阶段按现有语义写入 `source.title`（分 P 标题，空回退视频标题）与 `source.videoTitle`（视频级标题），不把合集名或合集条目标题写入 `source`；`source.input` 为能定位该集的规范 URL。
- 新增固定 IPC 通道 `tasks:createCollectionEpisodes`，preload 窄方法 `createCollectionEpisodes(episodes: CollectionEpisodeTarget[]): Promise<BatchCreateCollectionEpisodesResult>`：
  - 输入为按合集展示顺序排列的 `{ bvid, page }[]`；IPC 处理器在 trusted origin 校验后验证数组非空、每项为对象、`bvid` 匹配 `^BV[0-9A-Za-z]+$`、`page` 为正安全整数；非法返回 `{ ok: false, code: 'INVALID_BVID' | 'INVALID_EPISODE', message }`。重复的同一规范 URL 在编排层按首次出现去重后处理，不视为参数错误。
  - 共享返回契约：
    - `{ ok: true; results: BatchCreateCollectionEpisodeResult[] }`，按输入顺序（去重后）返回，每项 `{ bvid, page, status: 'created' | 'reused', task: TaskSummary }` 或 `{ bvid, page, status: 'failed', code, message }`；
    - 参数/前置校验失败或开始前任务根目录不可用：`{ ok: false, code, message }`；根目录问题归一 `ROOT_UNAVAILABLE`。
  - 处理器在 `settingsStore.load` 后调用 `taskOrchestration.createLocalTaskCollectionEpisodes(targets)`；成功条目转 `TaskSummary`；任一条目失败为 `ROOT_UNAVAILABLE` 或 `TASK_DIRECTORY_FAILED` 时该条目归一为共享 `ROOT_UNAVAILABLE` 文本；顶层根目录失败沿用 `rootUnavailable()`。数组长度不设额外上限（本地单窗口、受信 origin、输入来自合集勾选）。
- `TaskOrchestration.createLocalTaskCollectionEpisodes(targets)`：校验参数与根目录（开始前不可用直接失败，不产生任何任务）；按输入顺序去重规范 URL 后逐项调用 `TaskStore.createTask(canonicalUrl, new Date(), { canonicalUrl, bvid, episodeNumber: page })`；单项异常或存储失败只把该项记为 `failed`（异常映射 `ROOT_UNAVAILABLE` 或 `TASK_DIRECTORY_FAILED`），继续其余条目，不回滚已成功任务；仅 `created:true` 调用 `startChainWhenIdle` 进入现有单通道队列，`reused` 不新建、不改写已有文件、不改 `source.input`、不入队。
- 提取内部批量创建辅助逻辑，让 `createLocalTaskParts` 与 `createLocalTaskCollectionEpisodes` 共用「校验根目录 → 逐项 createTask → 单项失败继续 → 仅新建入队 → 逐项结果」流程，但保持各自返回字段与参数错误码不变。
- 放弃：渲染层循环调用 `tasks:createPart` 拼批量结果。会把批量校验、逐项状态和顺序留在 UI 层，无法形成固定批量契约与边界测试；保留 `tasks:createPart` 用于单条创建，新增固定批量通道仍不开放通用 invoke。

### D4. 合集区域界面结构、状态归属与操作语义

- **位置与隐藏**：在 `task-metadata-card` 内、分 P 区域之后增加合集区域（testid 前缀 `detail-collection`），不改 header「视频信息」与「刷新信息」按钮。已确认无合集（`collection: null`）或有效总集数 `<= 1` 时隐藏；合集未知时不隐藏区域容器，按抓取状态显示加载或失败 + 重试，抓取成功后得到 `null`/单集再隐藏。
- **列表内容**：显示合集标题（纯文本，`detail-collection-title`）；按接口顺序渲染每个分区，保留分区标题（`detail-collection-section-title`）；每个集数条目显示 BV、标题（纯文本 + `title` 悬浮完整标题）、`formatDuration` 时长，并附加状态：
  - 当前任务所在集：由当前任务有效 `bvid` + `episodeNumber`（`detail.source` 或 `summary` 回退）构造 `https://www.bilibili.com/video/<BVID>?p=<N>`，与条目规范 URL 精确匹配；不依赖 `TaskDetail.source` 未声明的 `canonicalUrl` 字段。匹配时显示「当前」标记，无复选框、无操作按钮；
  - 已有任务集：用条目 `https://www.bilibili.com/video/<BVID>?p=<page>` 精确匹配当前完整 `tasks` 列表，显示「已有任务」标记和「打开任务」按钮，点击直接 `openTask(已有任务 id)`，不调用创建接口；
  - 其余条目：显示复选框和单行「创建任务」按钮；不存在可创建条目时批量按钮禁用。条目选择与结果以规范 URL 键（`<BVID>?p=<page>`）标识，接口重复条目共享同一状态。
  - 条目 testid 使用 `detail-collection-episode-<BVID>-p<page>`，子控件为 `detail-collection-checkbox-...`、`detail-collection-open-...`、`detail-collection-create-...`、`detail-collection-current-...`、`detail-collection-existing-...`、`detail-collection-result-...`；分区使用 `detail-collection-section-<index>`。
- **批量操作栏**：显示已选数量与「批量创建（N）」按钮（`detail-collection-selected-count`、`detail-collection-batch-submit`）；未选中、提交中或没有可创建条目时禁用；提交时显示「提交中…」，合集区复选框、单行创建、打开已有任务与重试按钮禁用，防止重复请求；使用原生控件和关联 label 保持键盘可用。
- **状态归属**：合集选择集合、批次提交状态、请求 token/来源 `taskId` 和逐项结果保存在渲染闭包内而非 DOM 中，`renderDetail` 因列表/阶段轮询重建 DOM 后按内存状态恢复勾选。非提交期间列表刷新若已选条目变为已有任务或当前集则移出选择；提交期间不因轮询裁剪选择。切换任务清空选择与结果展示；按任务保存的抓取状态让切回失败任务直接显示失败/重试而不自动重试。
- **加载/失败/重试**：合集未知且加载中显示「正在获取合集信息…」（`detail-collection-loading`）；失败（元数据 `failed` 或自动/手动请求失败未落盘）显示固定提示「合集信息获取失败，可点击重试」（`detail-collection-error`）和「重试」按钮（`detail-collection-retry`），点击走 `beginManualRefresh(taskId)`；已有合集数据时保留列表，即使元数据刷新失败也只沿用现有信息卡失败提示与「刷新信息」重试。所有外部文本（合集标题、分区标题、集标题、结果消息）只用 `textContent` 渲染。
- **单行创建**：调用现有 `createPart(规范 URL, page)`；成功（无论 `created` 真假）把返回任务加入/更新列表并打开对应任务详情（新建任务会开始处理，已有任务只打开），当前任务记录不被修改；失败留在当前任务，在 `errorRegion` 显示错误码/消息，恢复控件；`ROOT_UNAVAILABLE` 时显示根目录恢复入口。
- **批量提交**：渲染层从当前合集条目按展示顺序过滤出已选规范 URL（同一规范 URL 只取首次出现）构造目标数组，再调用 `createCollectionEpisodes(选中目标数组)`；成功响应后按同一展示顺序与规范 URL 键保存并展示逐项结果「<BVID> P<page> 已创建 / 已复用已有任务 / 创建失败: code message」，把 `created`/`reused` 从选择中移除、把 `failed` 保留为勾选以便只重试失败项，然后无条件 `refreshList()` 对账服务端已创建任务并重渲染当前详情，使新条目变为「已有任务」。若响应到达时用户已切到别的任务，仍刷新全局任务列表，但不覆盖新任务详情和状态。整批接口失败时在 `errorRegion` 显示错误并保留当前选择与结果区域可重试。
- **防迟到响应**：合集单行/批量更新继续用请求 token、`activeTaskId`、`stateEpoch`、`deletedTaskIds` 校验；已生效的任务创建只丢弃当前任务 UI 更新，不丢弃列表对账。合集区同一时刻只允许一个合集创建操作（单行或批量）在途；与分 P 创建并发时由服务端 `TaskStore.createTask` 串行去重保证幂等。
- **样式**：新增 `.detail-collection-*` 类放在 `styles.css` 的详情信息卡区域，使用现有 `--color-*`、`--spacing-unit`、`--radius-*` 变量；列表设最大高度并纵向滚动，行内标题省略但保留 `title`，操作区可换行，避免窄侧栏横向溢出。

### D5. 兼容、文档与阶段 6 同步边界

- 不修改 `schemaVersion`，不新增迁移或重写未知字段的逻辑；`TaskStore` 串行写队列、`patchTask`、`createTask` 去重与 `mergeConcurrentTaskFields` 保持。元数据抓取仍在 `patchTask` 内基于磁盘最新任务修改 `metadata`，并发 `link`、重命名或重试写回不会丢掉新写入的 `collection`。
- 旧任务的标题、列表、搜索、分类、阶段详情和既有 `data-testid` 不变；新增字段只在元数据卡片内追加合集区域。旧任务加载本身不改写文件，补取/刷新仍按原有元数据缓存路径写回并保留未知字段。
- 阶段 6 更新 PRD、正式规格、架构、项目规则、领域模型、roadmap 与 README：明确「任务详情可按当前视频所属整个合集展示全部集数，打开已有合集任务、单建或批量创建缺失集任务并进入单通道队列；合集内每集只对应一个条目（按该集 page，缺省 P1），不展开该集其他分 P；新建任务表单仍不展开合集且分 P 预查保持单选；不做跨任务批量阶段操作」，并记录 `metadata.collection`、`tasks:createCollectionEpisodes`、匿名合集解析与降级规则、合集失败保留与自动补取语义。`bili23-download` 关于 `link` 阶段不写入其他合集集信息的规格保持不变。

## Compatibility

- **持久化数据**：`schemaVersion` 保持 `1`；`TaskVideoMetadata.collection` 是可选可空字段。无 `metadata`、`metadata` 缺 `collection`、`collection: null`、`metadata.status:'failed'` 无 `collection` 的旧记录均可读取；不要求迁移，不批量改写。列表/详情读取旧记录时未知顶层字段保持原样；补取/刷新写回保留已有字段，失败保留既有缓存字段、`fetchedAt`、`pages` 与 `collection`。
- **Worker/主进程接口**：`fetch-metadata` 结果新增必填 `collection`，主进程校验失败时按现有失败路径处理；worker 与主进程同一构建，不存在需要兼容的旧载荷运行时。更新全部既有 `BiliMetadataPayload`/`fetch-metadata`/元数据/worker 测试夹具，使旧测试覆盖新必填字段（无合集夹具补 `collection: null`）。
- **IPC/preload**：`tasks:create`、`tasks:createPart`、`tasks:createParts`、`tasks:refreshMetadata` 的参数、返回形状与错误码保持；`tasks:refreshMetadata` 返回的完整记录 `metadata` 可能多出 `collection`。新增固定通道 `tasks:createCollectionEpisodes` 与 preload `createCollectionEpisodes`，同步更新 `tests/integration/ipc-security.test.ts` 的通道白名单和 preload 键数组，不开放通用 invoke。
- **TaskStore 行为**：本次不改变 `createTask` 接口与语义；合集批量创建和单条创建沿用现有串行去重、复用不入队、写失败清理与瞬态 `rename` 重试。新建任务表单的分 P 单选、取消、加载、失败及已有任务打开行为不变；详情新增合集操作与批量创建；详情分 P 列表与批量创建行为不变，只是旧任务缺 `collection` 时打开详情会自动补取一次元数据（成功后同时缓存合集）。
- **回退兼容**：旧版本应用按 `schemaVersion:1` 读取新记录时会读取并透传未知的 `metadata.collection`，不影响现有七阶段流程；但旧版本元数据刷新会按自身字段重建 `metadata` 而不保留 `collection`（与 `pages` 一样），回退期间再刷新会丢失合集缓存。重新升级后，`metadata.status:'ok'` 缺 `collection` 时打开详情自动补取；若已落成 `failed` 无 `collection`，首次显示失败态，用户点击「重试」即可补取（不损坏任务和阶段）。合集批量创建出的任务没有特殊类型，回退后仍是普通任务。

## Regression Scope

- **External/worker**：新增 `bilibili-view-collection` 解析用例：合法多分区合集保留顺序/分区标题/条目字段；缺 `ugc_season` 或 `null` 返回 `null`；`id`/标题/`sections`/分区/条目非法时降级跳过或返回 `null`；`page.page` 缺省为 1；`page.duration` 缺省回退 `arc.duration`；空白条目标题回退 `arc.title`；非法 `bvid`/非正时长跳过；不访问合集内其他 BV；`bili-metadata-client.test.ts` 无 Cookie、view/tags 失败、`pages` 硬校验、其他字段宽容降级用例保留并补 `collection` 断言；`stage-worker.test.ts` `FakeClient`/`fetch-metadata` 输出含 `collection`；`download-contracts.test.ts` `fetch-metadata` 形状夹具同步。
- **Store**：`TaskStore.createTask` 既有并发/清理/瞬态 rename 回归不变；`patchTask` 与并发 `updateTask` 保留 `collection`；旧任务无 `collection` 读取与刷新写回保留未知字段。
- **Main/orchestration**：`isMetadataPayload` 校验 `collection`（`null`、合法对象、非法形状拒绝）；`buildSuccessMetadata`/`buildFailedMetadata`/`cloneMetadata` 写入、保留、深拷贝合集（含 `null` 与首次失败省略）；`createLocalTaskCollectionEpisodes` 参数校验、输入顺序、重复目标去重、部分失败继续、复用幂等、并发创建幂等、单通道排队、仅新建入队；单条合集创建经 `createLocalTaskPart` 复用不入队、不改写已有任务；元数据刷新合并与后台队列既有回归；旧任务无 `metadata`/缺 `collection` 的读取与补取；测试清理等待写盘结束。
- **IPC/preload/安全**：`tasks:createCollectionEpisodes` origin 拒绝、非数组/空数组/非对象项/非法 BVID/非法 page/超大值拒绝、重复目标去重、根目录异常归一、成功条目转换为摘要；preload 固定 API 键和通道白名单同步；匿名请求与日志/产物无 Cookie 值回归。
- **Renderer**：合集区域隐藏（`collection:null`、单集）与未知时加载/失败不隐藏、多分区/多集顺序与分区标题、当前/已有/可创建状态、旧缓存中损坏 `page` 禁用创建；打开已有任务不调用创建；单行创建成功打开与失败保留；勾选、取消、批量按展示顺序组装/去重、批量禁用/提交中、轮询重建保留选择、切换任务隔离、逐项结果与部分失败只重试失败项；加载/失败/重试/自动补取不循环，含旧任务只有 `pages` 缺 `collection` 时自动补取一次、`metadata.status:'failed'` 且缺 `collection` 直接显示失败与重试不自动请求、自动请求 IPC 异常/根目录错误后显示失败而非永久加载；XSS 纯文本；旧元数据卡字段、分 P 区域与简介展开等现有用例；窄侧栏样式。`tests/unit/renderer-task-panel.test.ts` 默认 `taskMetadata()` 夹具增加 `collection: null`、`panelApi` 默认 mock 增加 `createCollectionEpisodes` 以保持既有用例不触发自动补取，缺 `collection`/自动补取/异常用例显式配置 `refreshTaskMetadata` mock 并隔离断言。
- **集成/文档**：任务列表与详情流程、任务管理/本地脚手架流程、详情分 P 流程、旧任务夹具回归；阶段 5 运行 `npm run lint`、`npm run typecheck`、全量 `npm test -- --maxWorkers=1 --testTimeout=30000`、`npm run make` 并记录结果；阶段 6 检查 PRD/规格/架构/规则/领域模型/roadmap/README 与新边界一致。

## Rollback

- 代码按阶段 4 各检查点提交分段回退（`git revert` 对应提交或整体撤销本变更提交），重新构建即可；不涉及数据库、外部服务或生产数据迁移。
- 存量数据无需备份恢复：新增的 `metadata.collection` 是可忽略的可选字段；回退版本按 `schemaVersion:1` 仍能读取旧任务和新创建任务，未知字段透传（旧版本刷新元数据会短暂丢掉 `collection`/`pages`；重新升级后若 metadata 为 `ok` 缺字段则打开详情自动补取，若为 `failed` 缺字段则点击「重试」补取，不影响任务与阶段）。回退应用后已有的合集独立任务继续按普通任务处理。
- 回退验证由兼容用例覆盖（旧形状记录可读、写入保留未知字段、新记录去掉/忽略 `collection` 后列表/详情仍正常）；若已创建批量任务后需要撤销应用版本，不需要删除或重写任务目录，用户可在回退版本中按现有删除任务操作处理。

## Checkpoints

- L3 阶段 4 按以下检查点分段实施，每个检查点结束先跑所列定向验证并留下独立提交作为恢复点，然后停下请用户确认；若用户在阶段 2/3 门禁当次明确授权连续推进，则记录验证证据后继续下一段。每个任务仍先写会失败的测试再实现。
  1. **检查点 1（shared/external/worker 数据契约）**：完成 `VideoCollection*`/`CollectionEpisodeTarget` 类型、`TaskVideoMetadata.collection`、`BiliMetadataPayload.collection`、新增 `bilibili-view-collection.ts` 解析与降级规则、元数据客户端/worker 输出、批量创建结果类型定义；同步 `bilibili-view-collection.test.ts`（新增）、`bili-metadata-client.test.ts`、`bili-link-client.test.ts`、`stage-worker.test.ts`、`download-contracts.test.ts`、`task-schema.test.ts` 及相关夹具。验证：`tests/unit/bilibili-view-collection.test.ts`、`tests/unit/bili-metadata-client.test.ts`、`tests/unit/bili-link-client.test.ts`、`tests/unit/stage-worker.test.ts`、`tests/unit/download-contracts.test.ts`、`tests/unit/task-schema.test.ts` 通过，`npm run typecheck` 通过。
  2. **检查点 2（main/IPC/preload）**：完成元数据校验/构建/克隆与合集保留规则、`createLocalTaskCollectionEpisodes` 与批量辅助逻辑、`tasks:createCollectionEpisodes` 通道与 preload `createCollectionEpisodes` 及安全/集成测试；同步元数据夹具。验证：`tests/integration/task-orchestration.test.ts`、`task-management-flow.test.ts`、`local-scaffold-flow.test.ts`、`ipc-security.test.ts`、`tests/integration/task-detail-parts-flow.test.ts` 定向通过，`npm run typecheck` 通过。
  3. **检查点 3（renderer/样式）**：完成详情信息卡合集区域、共享自动补取状态机、选择/批量/结果状态机、单行/批量操作、样式和 renderer 测试；迁移默认夹具并新增合集/自动补取/异常用例。验证：`tests/unit/renderer-task-panel.test.ts` 及相关 renderer 测试通过，`npm run lint`、`npm run typecheck` 通过，随后进入阶段 5 全量回归、规格一致性检查与独立审查。

## Risks / Trade-offs

- 合集解析降级为 `collection: null`，结构异常时界面不显示合集也无从重试 → 避免 B 站合集结构变化拖垮元数据与分 P；网络/接口失败仍走 `METADATA_FETCH_FAILED` 与重试，结构异常属于极端兼容场景，后续可单独排查。
- 旧任务缺 `collection` 时打开详情会自动触发一次元数据刷新（即使 `pages` 已缓存）→ 与现有自动补取同一通道、同一失败态与去重合并，成功后缓存 `collection`（含 `null`）；默认测试夹具补 `collection: null` 防止既有用例意外发请求。
- 合集批量创建与分 P 批量创建并发、或列表轮询/切换任务竞态导致重复提交、选择丢失或结果写错任务 → 服务端 `TaskStore.createTask` 串行去重且仅新建入队；渲染层单飞合集创建状态 + 请求 token/`activeTaskId`/`stateEpoch` 校验，服务端成功结果始终触发列表对账。
- 合集列表可能集数较多影响窄侧栏布局或渲染量 → 全部条目以简单文本节点显示在限高滚动容器内，标题省略带 `title`，不引入额外请求或复杂虚拟列表。
- `isMetadataPayload` 新增必填 `collection` 会让既有元数据/worker/集成夹具需要同步更新 → 同一构建同步更新全部夹具并新增非法载荷测试；明确 `null` 与缺失的语义差异。
- 单条合集创建复用 `tasks:createPart` 依赖渲染层传规范 URL；若传入非法 BVID 会被现有校验拒绝 → 渲染层先校验条目 `bvid`/`page` 并禁用非法条目操作，服务端仍保留校验兜底。

## Open Questions

- 无。D1–D5 已确定合集数据模型与降级解析、共用抓取/自动补取状态机、单条复用与批量固定 IPC、界面状态与兼容/文档边界；阶段 2 门禁由用户确认这些决定。
