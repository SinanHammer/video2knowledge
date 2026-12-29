# 验证记录：任务详情合集列表与批量创建

任务起点（阶段 4 开始前 HEAD）：`b394011`（阶段 1–3 提案、设计、规格与任务清单）。

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- --run tests/unit/bilibili-view-collection.test.ts tests/unit/bili-metadata-client.test.ts tests/unit/bili-link-client.test.ts tests/unit/stage-worker.test.ts tests/unit/download-contracts.test.ts tests/unit/task-schema.test.ts`；`npm run typecheck` | 6 文件 155 passed（155）；typecheck exit 0 | 新增 `VideoCollectionEpisode`/`VideoCollectionSection`/`VideoCollection`/`CollectionEpisodeTarget` 类型、`TaskVideoMetadata.collection?`、`BiliMetadataPayload.collection` 必填、`BatchCreateCollectionEpisodeResult(s)`、`cloneMetadata` 深拷贝合集（含 `null` 与省略态）；新增 `src/external/bilibili-view-collection.ts`：校验 `code===0`/`data.bvid` 一致，无 `ugc_season` 或 `null` 返回 `null`，`id` 正安全整数、标题/分区标题去空白非空、`sections` 非空数组，按接口顺序保留分区与条目，`page`/`page.page` 缺失或 `null` 缺省 1、存在但非法跳过、`page.duration` 回退 `arc.duration`、空白标题回退 `arc.title`、非法 `bvid`/时长跳过，空集合返回 `null`；`bili-metadata-client.parseView` 纳入 `collection` 且结构异常降级 `null` 不影响抓取成功；worker 原样透传 `collection`；同步全部元数据/worker/契约/集成夹具（无合集补 `collection: null`，`task-detail-parts-flow` 保留 `ugc_season` 夹具验证分 P 忽略它）。新增解析用例覆盖多分区顺序/字段/回退、缺失/null/非法结构、损坏分区与条目跳过、非法 page 不伪造 P1、缺省 P1 与无有效分区返回 `null`；元数据客户端新增合集归一与降级用例并保留无 Cookie/硬校验/宽容降级回归 |
| 2.1 | `npm test -- --run tests/integration/task-orchestration.test.ts tests/unit/task-schema.test.ts`；`npm run typecheck` | 2 文件 120 passed（120）；typecheck exit 0 | `isMetadataPayload` 新增要求 `collection` 为 `null` 或合法合集（`id` 正安全整数、合集/分区标题去空白非空、`sections`/`episodes` 非空、条目 `bvid` 合法、`page` 正安全整数、标题非空、时长正有限）；`buildSuccessMetadata` 写入深拷贝合集或 `null`；`buildFailedMetadata` 保留旧合集（含 `null`）并深拷贝，首次失败省略该字段；新增合集成功克隆/失败保留/无合集写 `null`/首次失败省略与 13 种非法合集载荷映射 `METADATA_FETCH_FAILED` 用例；旧任务读取与并发 `patchTask` 保留字段由既有回归覆盖 |
| 2.2 | `npm test -- --run tests/integration/task-orchestration.test.ts tests/integration/ipc-security.test.ts tests/integration/task-management-flow.test.ts tests/integration/local-scaffold-flow.test.ts tests/integration/task-detail-parts-flow.test.ts`；`npm run lint`；`npm run typecheck` | 5 文件 148 passed（148）；lint/typecheck exit 0 | 实现前新增用例确认失败（`createLocalTaskCollectionEpisodes` 不存在、IPC 通道未注册）。提取私有 `createBatchTaskTargets` 供分 P 批量与合集批量共用（保持逐项 `createTask`、单项失败继续、异常归一 `ROOT_UNAVAILABLE`/`TASK_DIRECTORY_FAILED`、仅新建 `startChainWhenIdle` 入单通道队列、复用不改写不入队）；新增 `createLocalTaskCollectionEpisodes`：校验数组非空/对象/BVID/正安全整数 page（`INVALID_BVID`/`INVALID_EPISODE`）、开始前根目录不可用直接失败不建任务、按规范 URL 首次出现去重并保持输入顺序、返回逐项 `bvid`/`page`/`created`/`reused`/`failed`；IPC 新增固定通道 `tasks:createCollectionEpisodes`（origin 校验、参数校验、`settingsStore.load`、摘要转换、顶层与逐项根目录失败归一）；preload 新增窄方法 `createCollectionEpisodes` 并同步通道白名单/API 键列表/调用次数 33。新增编排用例覆盖参数校验、根目录不可用、去重顺序/复用/仅新建入队/单通道、单项失败与中途根目录丢失后重试、重复与并发幂等、单条与批量并发幂等；IPC 用例覆盖 origin/参数/去重/摘要/归一/settings 缺失/根目录移除，无通用 invoke |
| 3.1 | `npm test -- --run tests/unit/renderer-task-panel.test.ts`；`npm run lint`；`npm run typecheck` | 1 文件 117 passed（117）；lint/typecheck exit 0 | 先写合集列表/自动补取/失败重试用例确认 12 项失败后实现。默认 `taskMetadata()` 夹具补 `collection: null`；`partFetchByTaskId` 扩展为共用 `detailFetchByTaskId`，新增 `resolveDetailAreas` 统一计算分 P/合集区域与自动补取一次、成功缺数据或异常落 `failed` 不自动重试、`metadata.status:'failed'` 缺合集直接失败+重试、切任务/轮询重建不重复请求；`extractCollectionState` 防御校验合集（缺失/非法形状未知，`null` 无合集，合法对象保留分区顺序/标题/条目，损坏 `page` 保留展示但不可创建）；合集区位于分 P 后，纯文本渲染标题/分区/条目并带 `title` 与时长，标记当前（`bvid`+`episodeNumber` 规范 URL 精确匹配）、已有任务（`canonicalUrl` 精确匹配）并可打开，其余支持单建（`createPart(canonicalUrl,page)`，含 `created:false` 打开、失败 `errorRegion`/根目录恢复）与无合集/单集隐藏、无合集未知加载/失败重试；新增 `.detail-collection-*` 样式（限高滚动、标题省略、操作区换行） |
| 3.2 | `npm test -- --run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts`；`npm run lint`；`npm run typecheck` | 2 文件 163 passed（163）；lint/typecheck exit 0 | `TaskApi.createCollectionEpisodes` 与测试 mock 对齐；合集可创建行复选框/已选数量/批量按钮禁用规则（未选/无可用/提交中），提交显示「提交中…」并禁用复选框、单建、打开已有、重试；渲染层按展示顺序过滤已选规范 URL 去重后调用 `createCollectionEpisodes`；逐项结果「已创建/已复用已有任务/创建失败: code message」纯文本展示，`created`/`reused` 移出选择、`failed` 保留供重试，成功后无条件 `refreshList()` 对账并重渲染使新条目变已有任务，顶层失败/异常在 `errorRegion` 显示并保留选择、`ROOT_UNAVAILABLE` 显示根目录恢复入口；提交期间轮询重建保留选择不裁剪、非提交时变已有则移出；切换任务清空选择/结果，迟到批量成功仍刷新全局列表但不覆盖当前任务，迟到单建失败不影响新任务；合集/分区/条目标题与结果含 HTML 按纯文本渲染（无注入元素） |
| 4.1 | `npm test -- --run tests/integration/task-detail-collection-flow.test.ts tests/integration/task-orchestration.test.ts tests/unit/renderer-task-panel.test.ts`；临时回退核心实现后运行同一集成测试；`git diff --check` | 3 文件 237 passed（237）；回退后集成测试失败；diff 检查无输出 | 新增 `tests/integration/task-detail-collection-flow.test.ts`：真实 `SettingsStore`/`TaskStore`/`TaskOrchestration`/`registerLocalIpc` + 假 worker（`fetch-metadata` 返回带 `pages` 与 `ugc_season`、并带恶意 `cookie` 字段的元数据；stage 事件带 5ms 延迟观测并发）。用例走通旧任务缺 `collection` → `tasks:refreshMetadata` 统一缓存 `pages` 与 `collection`（落盘无 `ugc_season`/`SESSDATA`/`cookie`，保留 `schemaVersion:1`，不访问合集其他 BV、不覆盖已填 `source.title`/`videoTitle`）→ `tasks:createCollectionEpisodes` 批量含复用 A、创建 C/E、模拟单项失败 D、重复 C 去重保持输入顺序，逐项结果与失败归一 `ROOT_UNAVAILABLE`，复用任务 `task.json` 与当前任务文件字节不变 → 新任务仅按创建顺序进入单通道队列（`maxActiveStageJobs===1`）→ 重试仅创建 D 且 C 复用不重复建目录/不改写 → `tasks:get`/`tasks:list` 显示缓存合集、`source` 标题语义（`title` 为分集标题、`videoTitle` 为视频标题而非合集标题）与 5 个任务目录。临时回退验证：将 `bilibili-view-collection.ts` 移走并把 `bili-metadata-client.ts`、`task-orchestration.ts`、`ipc.ts`、`task-panel.ts` 恢复到任务起点 `b394011` 后运行集成测试，`AssertionError: expected undefined to deeply equal ...`（`refreshed.task.metadata?.collection` 为 `undefined`）失败 1/1；随后从备份与 `HEAD` 恢复文件，复跑 1 passed。 |

## 规格一致性

检查时间：2026-12-29　轮次：第 1 轮
改动范围：`b394011..37760cd`，共 24 个文件
检查方式：按规格一致性检查逐条对照（阅读 `change.yaml`、`proposal.md`、`design.md`、两份规格变更、`tasks.md`、`verification.md` 与改动范围全部源码/测试 diff）

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 6 | 6 | 0 | 0 | 0 |
| 需求（新增） | 2 | 2 | 0 | 0 | 0 |
| 需求（修改） | 6 | 6 | 0 | 0 | 0 |
| 需求（删除） | — | — | — | 规格变更无删除小节 | — |
| 需求（改名） | — | — | — | 规格变更无改名小节 | — |
| 场景 | 46 | 46 | 0 | 0 | 0 |
| 设计决定 | 5 | 5 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

逐项要点：

- 任务 1.1–4.1 全部打勾，`## 任务验证` 每行均有通过的定向命令记录；4.1 另含临时回退核心实现后的失败与恢复证据。
- 新增需求 2 条（`local-task-workspace` 的详情合集列表与单建/打开、合集多选批量创建）与修改需求 6 条（`bilibili-video-metadata` 3 条、`local-task-workspace` 3 条）均能在改动范围内定位到实现：`src/external/bilibili-view-collection.ts`（匿名 `ugc_season` 解析/降级）、`src/external/bili-metadata-client.ts`（纳入 `collection`）、`src/main/task-orchestration.ts`（合集校验/克隆/失败保留、`createLocalTaskCollectionEpisodes`、共享批量辅助）、`src/main/ipc.ts` 与 `src/preload/index.ts`（固定 `tasks:createCollectionEpisodes` 与窄方法）、`src/renderer/task-panel.ts`（`extractCollectionState`、`resolveDetailAreas`、`buildDetailCollection`、单建/批量/选择裁剪/迟到隔离）、`src/renderer/styles.css`（`.detail-collection-*` 样式）。
- 场景 46 条（`bilibili-video-metadata` 11 条、`local-task-workspace` 35 条）均有对应条件分支与测试：`tests/unit/bilibili-view-collection.test.ts`（分区/顺序/缺省/非法跳过/降级）、`tests/unit/bili-metadata-client.test.ts`（合集归一、无 Cookie、malformed 降级、其他字段宽容）、`tests/integration/task-orchestration.test.ts`（合集校验/克隆/失败保留、批量校验/去重/幂等/部分失败/重试/单通道/单条与批量并发）、`tests/integration/ipc-security.test.ts`（origin/参数/白名单/preload 方法表）、`tests/unit/renderer-task-panel.test.ts`（合集展示/隐藏/自动补取一次/失败重试/failed 旧任务/损坏 page/打开已有/单建/批量顺序去重/部分失败只重试失败/整批失败/提交中轮询不裁剪/非提交裁剪/切换隔离/迟到成功与失败/纯文本）、`tests/integration/task-detail-collection-flow.test.ts`（旧任务补取缓存、批量创建/复用/单项失败重试、单通道、标题语义、文件与 Cookie 边界）；既有分 P 列表/批量创建、元数据与任务管理用例全部保留通过。
- 设计决定 D1–D5 逐条与代码一致：D1（`VideoCollection*`/`CollectionEpisodeTarget`、`BiliMetadataPayload.collection` 必填、`TaskVideoMetadata.collection?` 可空、`page` 缺失/null 缺省 1 而存在非法跳过、`parseView` 异常降级 `null`、深拷贝与失败保留）、D2（共用匿名 `view` 与元数据刷新队列、`resolveDetailAreas` 统一分 P/合集状态机、未知合集不隐藏而显示加载/失败+重试、`metadata.status:'failed'` 旧任务直接失败不自动请求、`collection:null` 不发自动请求）、D3（单条复用 `tasks:createPart`、固定 `tasks:createCollectionEpisodes` 校验/去重/逐项结果/仅新建入队、共享批量辅助、不开放通用 invoke）、D4（合集区域位于分 P 后、testid、当前/已有/可创建标记、选择与结果按规范 URL 键保存并恢复、提交中禁用与不裁剪、切换清空、迟到仅刷新全局列表、整批失败保留选择、样式）、D5（`schemaVersion:1` 与旧任务不迁移、未知字段透传、PRD/架构/规则/领域模型/roadmap/README 文档边界留阶段 6 同步；`bili23-download` 的 `link` 标题语义不变）。
- 规格外行为：改动范围内新增对外行为（`metadata.collection`、`tasks:createCollectionEpisodes`、preload `createCollectionEpisodes`、合集解析降级、合集区域 testid/文案、`ROOT_UNAVAILABLE` 归一）均能对应到规格变更或 `design.md` D1–D5，未发现未入规格的对外行为；`stage-worker.ts` 原样透传元数据载荷，无需代码改动且与规格一致。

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

审查修复后复核：新增变更均对应 D1/D4（合集在途状态按任务隔离、迟到单建成功仍对账列表、全损坏缓存按未知自动补取一次），未新增规格外行为；需求/场景/设计决定覆盖结论不变。

## 审查

检查时间：2026-12-29　审查范围：`b394011..37760cd`（阶段 5 独立只读子 agent，按 `vr-code-review`）

### 修复前结论

- CRITICAL：0 项。
- WARNING：2 项。
  1. `src/renderer/task-panel.ts`：切换任务后原任务的合集创建仍在途会通过全局 `collectionOperationInFlight()` 锁住新任务合集区控件，且新任务不显示「提交中…」原因。
  2. `src/renderer/task-panel.ts`：单行合集创建在来源任务被删除后迟到成功时，因 token 已失效直接返回，不执行列表对账，新任务不能立即出现在列表。
- SUGGESTION：2 项。
  1. `src/renderer/task-panel.ts`：缓存合集顶层合法但全部有效分区/条目被防御校验丢弃时，被判为已确认 `ready`（总集数 0）并隐藏，不触发自动补取。
  2. `tests/unit/renderer-task-panel.test.ts`：缺少「来源任务删除期间单行创建迟到成功需刷新列表」用例。
- 总体结论：需修复后合并（无 CRITICAL；WARNING 1、2 均为边界交互问题）。

### 处理与复核

- WARNING 1：将 `singleCollectionAction`/`collectionSubmission` 改为按 `taskId` 索引的 `Map`，`collectionOperationInFlight(taskId)` 及控件禁用/「提交中…」均按当前任务判断；切换任务不再锁住新任务，原任务在途状态保留且迟到响应只对账全局列表。
- WARNING 2：`startSingleCollectionCreate` 成功分支在 token 失效（来源任务删除/清理）时仍执行 `upsertTaskSummary`、`renderTasks()` 与 `refreshList()`，仅跳过当前任务 UI 更新；失败/异常在 token 失效时丢弃。
- SUGGESTION 1：`extractCollectionState` 在防御校验后 `sections.length === 0` 时返回 `{ kind: 'unknown' }`，触发一次自动补取；补取后仍无有效分区按失败 + 重试显示，不循环。
- SUGGESTION 2：新增 3 个 jsdom 用例覆盖另一任务合集控件在旧任务批次在途时可用、来源任务删除后单建迟到成功刷新列表、损坏合集自动补取一次。
- 复核证据：`npm test -- --run tests/unit/renderer-task-panel.test.ts` 1 文件 120 passed；全量 52 文件 878 通过/3 跳过/0 失败；`npm run lint`、`npm run typecheck` 退出 0；`npm run make` 成功。无遗留 CRITICAL/WARNING/SUGGESTION。

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`；`npm run typecheck`；`node .agents/skills/vr-onboard/scripts/manifest.mjs verify`（阶段 6 文档更新后重跑） | 审查修复后：lint 退出 0；typecheck 退出 0；阶段 5 检查时 manifest 13 项全部 `ok` | 0 | 无 |
| 单元 | `npm test -- --maxWorkers=1 --testTimeout=30000` | 审查修复后：52 文件全部通过；881 项中 878 通过、3 跳过、0 失败（103.72s）；3 项跳过为既有标跳过用例 | 0 | 无 |
| 集成 | `npm test -- --run tests/integration/task-detail-collection-flow.test.ts tests/integration/task-orchestration.test.ts tests/unit/renderer-task-panel.test.ts`；`npm test -- --run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts` | 审查修复后：`renderer-task-panel.test.ts` 1 文件 120 通过、0 失败；前组 3 文件 240 通过、0 失败；后组 2 文件 166 通过、0 失败 | 0 | 无 |
| 兼容性回归 | 全量包含 `task-recovery-flow.test.ts`、`task-management-flow.test.ts`、`local-scaffold-flow.test.ts`、`task-detail-parts-flow.test.ts`、`task-schema.test.ts`、`renderer-browser-panel.test.ts`；`task-detail-collection-flow.test.ts` 断言旧任务补取、`schemaVersion:1`、未知字段与标题语义 | 全量全部通过；旧任务无合集可读取/补取，不迁移 | 0 | 无 |
| 端到端 | `npm test -- --run tests/integration/task-detail-collection-flow.test.ts`；`npm run make` | `37760cd` 集成测试 1 passed；审查修复后 `npm run make` 退出 0，生成 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.1.zip`（158,803,434 字节，2026-12-29 23:41:27） | 0 | 无 |
| 性能与安全 | `npm test -- --run tests/integration/ipc-security.test.ts tests/integration/external-boundary.test.ts tests/unit/bili-metadata-client.test.ts tests/unit/bilibili-view-collection.test.ts`（含于全量）；构建产物 `out/video2knowledge-win32-x64/resources/app.asar` 扫描 | 全量通过；`app.asar` 扫描测试用 Cookie 值 `secret-cookie` 0 匹配（`SESSDATA` 仅既有登录模块字段名常量，无实际值）；匿名元数据/合集请求头无 Cookie 断言通过 | 0 | 无 |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range b394011..HEAD` | 于 `37760cd`：退出码 0，范围 `b394011..37760cd` 全部提交信息通过（后续文档提交后再次运行） | 0 | 无 |

没有运行的类别：无（真实浏览器/桌面 GUI 人工 QA 不在自动化类别内，见「QA」与「未覆盖的范围」）。

## QA

未做真实浏览器验证：当前环境没有真实浏览器自动化或桌面 GUI 操作工具，未在打包后的 Electron 窗口内对真实 B 站合集逐项点按。以以下自动化证据替代：

- jsdom 渲染测试 `tests/unit/renderer-task-panel.test.ts`（`task panel detail collection` 24 项：合集列表/分区顺序/当前/已有/可创建、无合集或单集隐藏、旧任务与全损坏缓存自动补取一次、轮询不重复补取、失败提示与重试、异常与不完整补取、手动刷新失败保留列表、打开已有、单建成功/`created:false`/失败与根目录恢复、损坏 page、批量选择与展示顺序去重、逐项结果与部分失败重试、整批失败与异常保留选择、提交期间轮询保留选择且控件禁用、非提交列表刷新裁剪、切换任务迟到批量/单建隔离与另一任务控件不受旧任务在途锁定、来源任务删除后单建迟到成功列表对账、纯文本防注入）。
- 真实 `TaskStore`/`TaskOrchestration`/`registerLocalIpc` 集成测试 `tests/integration/task-detail-collection-flow.test.ts`（旧任务补取缓存 → 合集列表批量创建/复用/去重/单项失败重试 → 单通道队列 → `source.title`/`videoTitle` 语义 → 文件/目录/Cookie 边界）与 `task-orchestration.test.ts`、`ipc-security.test.ts`。
- `npm run make` 退出 0，生产包与 zip 生成成功。

人工复核步骤（待用户本地执行）：1）对 B 站合集内一集创建任务并打开详情；2）确认「视频信息」卡分 P 区域之后显示合集标题、各分区标题与全部集数（含合集内多 P 集只按 `page` 列一条），当前集/已有任务/可创建标记与时长正确、文本按纯文本显示；3）对缺少 `collection` 的旧任务打开详情，观察自动补取一次、加载/失败提示与重试；元数据为 `failed` 的旧任务首次直接显示失败与重试、不自动请求；4）点击已有条目「打开任务」，确认不新建/不改写当前任务文件；5）单建一个缺失条目，确认生成独立 `?p=<page>` 任务并进入单通道队列，标题为分集标题且不写合集名；6）勾选多个缺失条目批量创建，确认按展示顺序处理、逐项结果、已有条目复用、单通道串行、部分失败只重试失败项与列表刷新；7）在窄侧栏确认合集标题省略/悬浮、限高滚动与操作区换行无横向溢出；8）模拟根目录不可用或元数据失败，确认错误区域/重试入口与根目录恢复入口可用。

无障碍：jsdom 测试覆盖原生复选框与关联 label/`aria-label`、按钮 `disabled` 状态、纯文本输出与操作区换行样式；未做真实浏览器读屏/键盘专项扫描。

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| 1. 合集列表展示 | `renderer-task-panel.test.ts`：`lists the whole collection with sections, states and text-only titles in display order`、`hides the collection area for null or single-episode collections`、`shows root recovery when batch...` 等合集用例；`task-detail-collection-flow.test.ts` 断言缓存 `collection`；全量 878 通过 | 通过（jsdom/集成）；真实界面人工复核待用户 |
| 2. 合集数据获取与失败状态 | `renderer-task-panel.test.ts`：自动补取/双缺失一次补取/全损坏缓存一次补取/轮询不重复/失败重试/异常与不完整补取/手动刷新失败保留列表/`failed` 旧任务不自动请求/`collection:null` 不重复请求；`task-detail-collection-flow.test.ts` 旧任务刷新缓存 `collection`；`task-orchestration.test.ts` 失败保留合集与阶段不变 | 通过 |
| 3. 打开已有合集任务 | `renderer-task-panel.test.ts`：`opens an existing collection task without calling creation`；`task-orchestration.test.ts` 复用不写盘/不入队；`task-detail-collection-flow.test.ts` 断言 A 任务 `task.json` 字节不变、不访问 A 的元数据 | 通过 |
| 4. 创建单个合集任务 | `renderer-task-panel.test.ts`：单建成功打开、`created:false` 打开已有、失败错误区域/根目录恢复、损坏 page 禁用；`task-orchestration.test.ts` 单条与批量并发幂等、`link` 标题语义；`task-detail-collection-flow.test.ts` 断言 D 创建独立 `?p=3` 目录、`source.title`/`videoTitle` 语义且无合集名 | 通过 |
| 5. 批量创建 | `renderer-task-panel.test.ts`：`batch creates selected episodes in display order with dedupe, results, and partial-failure retry`；`task-orchestration.test.ts` 批量校验/去重/顺序/复用/仅新建入队/单通道/并发幂等；`task-detail-collection-flow.test.ts` 断言 `maxActiveStageJobs===1` 与创建顺序 | 通过 |
| 6. 批量结果与部分失败 | `renderer-task-panel.test.ts` 逐项结果「已创建/已复用已有任务/创建失败: code message」纯文本、失败保留选择、重试只提交失败项、刷新后变已有任务；`task-orchestration.test.ts` 单项失败继续与重试；`task-detail-collection-flow.test.ts` D 失败后重试创建、C 复用 | 通过 |
| 7. 交互状态 | `renderer-task-panel.test.ts`：无可创建禁用、提交中禁用复选框/单建/打开/重试且显示「提交中…」、另一任务合集控件不受旧任务在途锁定、整批失败与异常保留选择、提交期间轮询保留选择、非提交裁剪已有、切换清空与迟到批量/单建隔离、来源任务删除后单建迟到成功列表对账；`ipc-security.test.ts` origin/参数/白名单 | 通过 |
| 8. 边界与安全 | `bilibili-view-collection.test.ts` 合集解析/降级/缺失 page 缺省与损坏跳过；`bili-metadata-client.test.ts` 无 Cookie 断言与源码不含 cookie 访问；`task-detail-collection-flow.test.ts` 请求仅 `bvid/jobId/kind`、落盘无 `ugc_season`/`SESSDATA`/`cookie`；`ipc-security.test.ts` 固定通道与 preload 精确方法表；渲染测试 HTML 纯文本结果；`app.asar` 扫描 `secret-cookie` 0 匹配；未新增批量重试/取消/删除 | 通过 |
| 9. 兼容与旧数据 | `task-schema.test.ts` `schemaVersion:1`/深拷贝/可空合集；`task-orchestration.test.ts` 旧形状与失败保留；`task-detail-collection-flow.test.ts` 旧任务缺合集可读取并刷新补取；全量既有分 P/元数据/恢复/管理/脚手架流程全部通过；旧任务不迁移 | 通过 |
| 10. 规格与文档一致 | 阶段 6 同步正式规格、PRD、架构、规则、领域模型、roadmap、README 与 manifest（见「阶段 6 验证」） | 通过 |
| 11. 质量与回归 | 任务 1.1–4.1 均有实现前失败、实现后通过记录；审查修复后 lint/typecheck/全量 878 通过 3 跳过 0 失败/`npm run make` 退出 0；独立审查 2 WARNING + 2 SUGGESTION 已全部修复复核，见「审查」；提交信息检查退出 0 | 通过 |

## 阶段 6 验证

### 正式规格同步

- `.viberigor/specs/bilibili-video-metadata/spec.md`：合并 3 条 MODIFIED 需求（`Public metadata is fetched anonymously`、`Metadata is cached in task.json and failures preserve cache`、`Legacy task records remain readable without metadata`），4 需求 / 13 场景；保留原格式，未触碰无关需求。
- `.viberigor/specs/local-task-workspace/spec.md`：新增 2 条需求（`Task detail lists collection episodes and opens or creates collection tasks`、`Batch creation from task detail creates missing collection tasks`），修改 3 条需求（`Task metadata backfill runs without blocking the list`、`Task detail shows task name and metadata card`、`Batch creation from task detail creates missing part tasks`），18 需求 / 93 场景；合并脚本保留原格式与未触碰需求原文，并保留 delta 修改块未重复列出的 2 个既有分 P 场景（`Switching tasks isolates results and late responses`、`Part titles and batch results are rendered as text`）。
- 自检：正式规格无 `## ADDED/MODIFIED/REMOVED/RENAMED Requirements` 标题、无重复需求、未触碰需求原文与顺序一致，场景计数与 delta 一致；归档前 `vr-spec-archive` 报告已同步。

### 文档同步（D5）

- `.viberigor/artifacts/project/product/prd.md`：MVP「做什么」补合集条目与详情合集区域、元数据补合集缓存；「不做什么」改为新建任务表单不展开/不选择合集、不展开合集内某集自身其他分 P、不做跨任务批量阶段操作；R2 明确分 P 列表只含目标视频 `pages[]` 且不含合集、合集在独立区域（来源补 `task-detail-collection-batch`）；R14 补 `metadata.collection`、详情合集列表展示/标记/打开/单建/批量创建、隐藏与加载/失败/重试、`failed` 旧任务不自动请求（来源补变更名与正式规格链接）；关键界面与流程补合集区域与「详情合集列表」状态、核心流程补合集操作；约束与依赖补 `ugc_season` 解析/降级规则。
- `.viberigor/artifacts/project/architecture/architecture.md`：模块表补合集列表/操作、`createLocalTaskCollectionEpisodes`、`fetch-metadata` 含 `collection`、`bilibili-view-collection.ts` 与客户端降级；数据流新增「详情合集列表与批量创建」，视频元数据补 `collection` 克隆/失败保留/自动补取与 `failed` 旧任务语义，任务列表与信息卡补合集区域前缀与加载/失败状态；`task.json` 契约补 `collection?: VideoCollection | null` 与 `null`/缺失语义、重复更新行为；IPC 表新增 `tasks:createCollectionEpisodes`，创建/幂等与 preload 白名单补 `createCollectionEpisodes`；匿名 B 站元数据 API 补 `ugc_season` 解析/降级规则、缓存写回与自动补取；测试策略补合集流程用例；兼容约束更新 `canonicalUrl`/合集边界与兼容字段。
- `.viberigor/artifacts/project/architecture/domain-model.md`：新增 **合集**、**合集条目**、**详情合集列表**、**批量创建合集任务** 术语并区分 **详情分 P 列表**/**批量创建分 P 任务** 与合集；更新 **目标分 P**、**待选择分 P**、**元数据**。
- `.viberigor/artifacts/project/product/roadmap.md`：「未纳入首版」改为新建任务表单合集展开/选择、自动选择、合集内某集自身其他分 P 展开、并行批量队列及跨任务批量阶段操作；注明任务详情内缺失分 P/合集条目批量创建并进入现有单通道队列已支持。
- `.viberigor/rules/project.md`：全局约束补合集批量创建例外与新建任务表单不展开合集；匿名元数据规则补 `ugc_season` 解析/降级、`collection` 克隆/失败保留/自动补取；IPC 规则补 `tasks:createCollectionEpisodes`、preload `createCollectionEpisodes`、单条复用 `tasks:createPart` 与每集只按 `page.page` 生成一个任务；`task.json`/`TaskSummary` 兼容字段补 `collection`。
- `README.md`：任务管理补合集列表/打开/单建/批量创建与新建任务表单边界，元数据信息卡补合集列表，恢复与稳定性补合集缓存/降级与自动补取语义，链接解析补预查不展开合集。
- manifest：`node .agents/skills/vr-onboard/scripts/manifest.mjs record .viberigor/rules/project.md .viberigor/artifacts/project/architecture/architecture.md` 后 `verify` 退出 0（13 项全部 `ok`，`All managed files match the manifest.`）。

## 未覆盖的范围

- 真实浏览器/桌面 GUI 与真实 B 站账号联调：当前环境无浏览器自动化或桌面 GUI 工具，且不应访问真实 Cookie/账号；由用户在本地按「QA」人工复核步骤补测（可观察合集列表、失败重试、打开/单建/批量、单通道队列、标题语义与纯文本渲染）。
- 合集接口真实结构变化：解析规则由夹具单测覆盖合法/缺失/`null`/非法结构与损坏条目，未对真实 B 站线上 `ugc_season` 字段改动做持续探测；结构异常按设计降级 `collection:null` 不阻塞元数据与阶段。
- 真实浏览器读屏/键盘专项与窄侧栏视觉走查：由 jsdom 控件/样式断言与人工复核步骤覆盖，未做真实桌面窗口自动化。
- 阶段 1 遗留待用户决定事项不在本变更范围：范围外问题 `I-003` 是否提交、存量审查 #3（`TaskStore.createTask` `EEXIST` 分支二次 `mkdir` 无 try/catch）是否记录或另开任务、真实桌面窗口人工 QA 仍待用户本地执行。

## 交付

变更说明：任务详情「视频信息」卡在分 P 区域之后展示当前视频所属整个 B 站合集（保留所有分区标题与接口顺序，每集按该集 `page.page` 列一条、不展开该集自身其他分 P），标记当前集、已有任务集与可创建集；可打开已有合集任务、创建单个缺失集，或勾选多个缺失集批量创建独立任务并自动进入现有单通道队列，逐项显示创建/复用/失败结果且部分失败只重试失败项；合集数据复用匿名 `view` 接口并缓存为 `metadata.collection`，无合集或仅 1 集隐藏区域，未知时显示加载/失败与重试，失败不阻塞七阶段流程；新增固定 IPC `tasks:createCollectionEpisodes` 与 preload 窄方法 `createCollectionEpisodes`；保持新建任务表单单选分 P 不展开合集、`schemaVersion: 1`、旧任务不迁移与匿名请求无 Cookie。

- 实现提交：`8402969`（1.1）、`f5165fc`（2.1）、`6e785a5`（2.2）、`a42a310`（3.1+3.2）、`37760cd`（4.1）。
- 阶段 5 审查修复：`946b8db`（按任务隔离合集在途状态、迟到单建成功列表对账、全损坏缓存按未知补取，新增 3 个渲染测试）。
- 阶段 5 自动化检查：全量 52 文件 878 通过/3 跳过/0 失败、lint 0、typecheck 0、`npm run make` 成功生成 `video2knowledge-win32-x64-0.1.1.zip`（158,803,434 字节）。
- 阶段 6 文档同步：`17f9db1`（正式规格 `bilibili-video-metadata`、`local-task-workspace`，PRD、架构、领域模型、roadmap、项目规则、README 与 manifest，见「阶段 6 验证」）。
- 阶段 7：写 `knowledge.md`，需求目录归档至 `.viberigor/changes/archive/2026-12-29-task-detail-collection-batch/`，基于 `17f9db1` 刷新 `baseline.md`，关闭执行段 36（本文件所在提交）。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已完成（阶段 6） | `.viberigor/specs/bilibili-video-metadata/spec.md`（4 需求/13 场景）、`.viberigor/specs/local-task-workspace/spec.md`（18 需求/93 场景）；PRD/架构/领域模型/roadmap/项目规则/README 同步见「阶段 6 验证」 |
| PR | 未创建 | 需用户明确同意；当前在 `main` 分支 |
| 合并 | 未执行 | 未推送 |
| 发布 | 未执行 | — |
| 发布后验证 | 未执行 | — |

本任务记下的范围外问题：无新增（`I-003` 为既有待用户决定条目；审查 #3 存量待用户决定是否记为范围外问题）。

## 阶段 7 验证

1. **经验记录**：`knowledge.md` 已写（共用匿名 `view` 合集解析与降级、`metadata.collection` 可选可空缓存与失败保留、共用抓取与自动补取状态机、`tasks:createCollectionEpisodes` 固定批量与单通道队列复用、渲染层按任务隔离在途状态与迟到对账、全损坏缓存按未知补取）。
2. **归档**：需求目录已 `git mv` 至 `.viberigor/changes/archive/2026-12-29-task-detail-collection-batch/`（含 `knowledge.md`）；正式规格与文档同步在 `17f9db1` 已完成，无未合并规格差异。
3. **基线刷新**：`.viberigor/artifacts/project/context/baseline.md` 基于 `17f9db1`（业务代码与 `946b8db` 一致）刷新：`npm test -- --maxWorkers=1 --testTimeout=30000` 52 文件全部通过，881 项中 878 通过、3 跳过、0 失败（84.36s）；`npm run lint`、`npm run typecheck`、`npm run make` 均退出 0；已知失败、安全边界、性能与覆盖缺口已更新。
4. **校验与提交**：`node .agents/skills/vr-onboard/scripts/manifest.mjs verify` 13/13 `ok`；`D:\Git\bin\sh.exe tools/check-commit-msg.sh --range b394011..HEAD` 退出 0；阶段 7 提交由本地 hook 检查。
