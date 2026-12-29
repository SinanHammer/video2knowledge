# Tasks

任务起点（阶段 4 开始前 HEAD）：阶段 1–3 提案、设计、规格与任务清单提交（`4b0d87d` 及阶段 2、阶段 3 提交）。

## 1. shared / external / worker 数据契约（检查点 1）

- [x] 1.1 新增匿名 view 合集解析并让元数据抓取输出 `collection`
  - Files: `src/external/bilibili-view-collection.ts`（新增）、`src/external/bili-metadata-client.ts`、`src/shared/task-contracts.ts`、`src/shared/download-contracts.ts`、`src/shared/task-schema.ts`、`src/worker/stage-worker.ts`、`tests/unit/bilibili-view-collection.test.ts`（新增）、`tests/unit/bili-metadata-client.test.ts`、`tests/unit/bili-link-client.test.ts`、`tests/unit/stage-worker.test.ts`、`tests/unit/download-contracts.test.ts`、`tests/unit/task-schema.test.ts`、`tests/integration/task-orchestration.test.ts`（`metadataPayload`/`metadataDone` 夹具）、`tests/integration/task-management-flow.test.ts`（元数据夹具）、`.viberigor/changes/task-detail-collection-batch/verification.md`
  - Steps: 先写失败测试：`VideoCollectionEpisode`/`VideoCollectionSection`/`VideoCollection`/`CollectionEpisodeTarget` 类型与 `BiliMetadataPayload.collection` 必填、`TaskVideoMetadata.collection?` 可空、`BatchCreateCollectionEpisodeResult`/`BatchCreateCollectionEpisodesResult` 定义；`parseBilibiliViewCollection` 覆盖合法多分区合集保留顺序/分区标题/条目字段、缺 `ugc_season` 或 `null` 返回 `null`、非法 `id`/标题/`sections` 返回 `null`、非法分区或条目跳过、空集合返回 `null`、`page.page` 缺省 1、`page.duration` 回退 `arc.duration`、空白条目标题回退 `arc.title`、非法 `bvid`/非正时长跳过、不读取合集内其他 BV；`bili-metadata-client` 成功含 `collection`、无合集为 `null`、合集异常降级不失败、`pages` 硬校验/无 Cookie/其他字段宽容降级用例保持并补 `collection` 断言；worker `fetch-metadata` 透传 `collection`；`cloneMetadata` 深拷贝合集（含 `null`）。实现类型、解析模块、元数据客户端 `parseView`、worker 输出与 `cloneMetadata`；同步全部元数据/worker/集成夹具（无合集补 `collection: null`）。记录定向测试与 `npm run typecheck` 结果到 `verification.md`。
  - Verify: `npm test -- --run tests/unit/bilibili-view-collection.test.ts tests/unit/bili-metadata-client.test.ts tests/unit/bili-link-client.test.ts tests/unit/stage-worker.test.ts tests/unit/download-contracts.test.ts tests/unit/task-schema.test.ts` 通过；`npm run typecheck` 通过；`git status` 仅包含本任务预期改动并提交（检查点 1 恢复点）。

## 2. main / IPC / preload（检查点 2）

- [x] 2.1 元数据 `collection` 校验/构建/保留与深拷贝
  - Files: `src/main/task-orchestration.ts`、`tests/integration/task-orchestration.test.ts`、`.viberigor/changes/task-detail-collection-batch/verification.md`
  - Steps: 先写失败测试：`isMetadataPayload` 要求 `collection` 存在且为 `null` 或合法合集（`id` 正安全整数、`title` 非空、`sections` 与分区/`episodes` 非空、每项 `bvid` 合法、`page` 正安全整数、标题非空、时长正有限），非法/缺失拒绝；`buildSuccessMetadata` 写入深拷贝合集或 `null`；`buildFailedMetadata` 保留旧合集（含 `null`）并深拷贝，首次失败省略；并发 `patchTask`/`updateTask` 保留 `collection`；旧任务无 `collection` 读取与刷新写回保留未知字段。实现 `isValidVideoCollection`/克隆辅助、`isMetadataPayload`、`buildSuccessMetadata`、`buildFailedMetadata`。记录定向测试与 `npm run typecheck` 结果并提交（检查点 2 子恢复点）。
  - Verify: `npm test -- --run tests/integration/task-orchestration.test.ts tests/unit/task-schema.test.ts` 通过；`npm run typecheck` 通过。
  - Depends on: 1.1

- [x] 2.2 合集批量创建编排与固定 `tasks:createCollectionEpisodes` IPC/preload
  - Files: `src/main/task-orchestration.ts`、`src/main/ipc.ts`、`src/preload/index.ts`、`tests/integration/task-orchestration.test.ts`、`tests/integration/ipc-security.test.ts`、`.viberigor/changes/task-detail-collection-batch/verification.md`
  - Steps: 先写失败测试：`createLocalTaskCollectionEpisodes(targets)` 校验目标数组非空、每项 `bvid`/`page` 合法，开始前根目录不可用不创建任何任务；按输入顺序去重规范 URL 后逐项以 `https://www.bilibili.com/video/<BVID>?p=<page>` 调用 `createTask`，返回逐项 `created`/`reused`/`failed`（含 `bvid`/`page`）、单项失败继续其余、仅新建调用 `startChainWhenIdle` 入单通道队列、复用不改写文件/`source.input`/不入队；重复/并发提交幂等、已有任务文件不变；中途根目录不可用后续项返回 `ROOT_UNAVAILABLE` 且保留已成功任务；提取内部批量创建辅助逻辑并保持 `createLocalTaskParts` 既有行为与错误码回归。IPC 新增固定 `tasks:createCollectionEpisodes`：受信 origin、参数校验（非数组/空数组/非对象项/非法 BVID/非法 page）、`settingsStore.load`、`ROOT_UNAVAILABLE`/`TASK_DIRECTORY_FAILED` 归一与逐项摘要转换；preload 新增窄方法 `createCollectionEpisodes(episodes)`；更新 `ipc-security.test.ts` 通道白名单与 preload 固定键列表，不暴露通用 invoke。记录定向测试与 `npm run typecheck` 结果并提交（检查点 2 完成恢复点）。
  - Verify: `npm test -- --run tests/integration/task-orchestration.test.ts tests/integration/ipc-security.test.ts tests/integration/task-management-flow.test.ts tests/integration/local-scaffold-flow.test.ts` 通过；`npm run typecheck` 通过。
  - Depends on: 2.1

## 3. renderer 合集区域与样式（检查点 3）

- [x] 3.1 合集自动补取状态机、列表展示与单建/打开已有
  - Files: `src/renderer/task-panel.ts`、`src/renderer/styles.css`、`tests/unit/renderer-task-panel.test.ts`、`.viberigor/changes/task-detail-collection-batch/verification.md`
  - Steps: 先写失败测试：默认 `taskMetadata()` 夹具补 `collection: null` 以保持既有打开详情用例不触发自动补取；无有效 `pages` 或旧任务有 `pages` 但缺 `collection` 且元数据非 `failed` 时打开详情只发一次刷新并显示对应加载文案（「正在获取分 P…」/「正在获取合集信息…」），轮询重建不重复请求；成功写回后渲染列表或隐藏，`collection: null`/单集隐藏且不重复自动请求；失败（落盘 `failed`、IPC/根目录错误、成功仍缺数据）显示固定失败提示与「重试」，切任务/重建不自动重试，用户点重试/刷新信息回到 loading；已有 `pages`/`collection` 在刷新失败时保留显示；合集区域在分 P 区域之后，显示合集标题、分区标题、BV/标题/时长、当前/已有/可创建状态，标题纯文本+`title`，单 P/无合集/单集隐藏；打开已有合集任务直接打开不调用创建；单行创建调用 `createPart(canonicalUrl, page)`，成功（含 `created:false`）打开任务，失败留在当前并在 `errorRegion` 显示错误、恢复控件，`ROOT_UNAVAILABLE` 使用根目录恢复入口，非法条目禁用。实现统一 `resolveDetailAreas`、合集读取校验、状态机、列表与操作、样式。记录定向测试、lint/typecheck 结果并提交（检查点 3 子恢复点）。
  - Verify: `npm test -- --run tests/unit/renderer-task-panel.test.ts` 通过；`npm run lint`、`npm run typecheck` 通过。
  - Depends on: 2.1

- [x] 3.2 合集多选批量创建、逐项结果与轮询/切换隔离
  - Files: `src/renderer/task-panel.ts`、`src/renderer/styles.css`、`tests/unit/renderer-task-panel.test.ts`、`tests/unit/renderer-browser-panel.test.ts`（`createCollectionEpisodes` 夹具）、`.viberigor/changes/task-detail-collection-batch/verification.md`
  - Steps: 先写失败测试：`TaskApi.createCollectionEpisodes` 类型与 mock；可创建合集行复选框、已选数量、批量按钮禁用规则（未选/无可用/提交中），提交显示「提交中…」并禁用合集复选框、单建、打开已有、重试与批量按钮；调用 `createCollectionEpisodes(selectedTargets)`，按规范 URL 键去重，逐项展示「<BVID> P<page> 已创建/已复用已有任务/创建失败: code message」，从选择移除 `created`/`reused`、保留 `failed` 供重试，成功后无条件 `refreshList()` 对账并刷新当前详情（新条目变已有任务），整批失败在 `errorRegion` 显示并保留选择/结果；提交期间轮询重建保留选择且不裁剪，非提交时变已有/当前则移出；切换任务清空选择/结果，迟到成功仍刷新全局列表但不覆盖当前任务详情，迟到失败不影响当前；`ROOT_UNAVAILABLE` 使用根目录恢复入口；合集/分区/条目标题/结果含 HTML 时按纯文本渲染；完成窄侧栏限高滚动、标题省略/悬浮与操作区换行样式。记录定向测试、lint/typecheck 并提交（检查点 3 完成恢复点）。
  - Verify: `npm test -- --run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts` 通过；`npm run lint`、`npm run typecheck` 通过。
  - Depends on: 2.2, 3.1

## 4. 端到端集成检查

- [x] 4.1 详情合集获取与单建/批量创建端到端检查
  - Files: `tests/integration/task-detail-collection-flow.test.ts`（新增，按现有 IPC/编排测试夹具接线）、`.viberigor/changes/task-detail-collection-batch/verification.md`
  - Steps: 编写端到端集成测试：通过真实 `TaskStore`、`TaskOrchestration` 与 `registerLocalIpc`（假 worker 返回带 `pages` 与 `ugc_season` 合集元数据与 stage 事件）走通「打开旧任务缺 `collection` → `tasks:refreshMetadata` 统一缓存 `pages` 与 `collection` → `tasks:createCollectionEpisodes` 批量创建两个分区中的缺失集（含已有集复用/单项失败后重试/重复目标去重）→ 新任务进入现有单通道队列 → `tasks:get`/`listTasks` 显示已缓存合集与 `source` 标题语义」，并断言复用任务 `task.json` 不变、无重复目录、部分失败保留成功、当前任务不被修改、无 Cookie、不访问合集内其他 BV。按任务检查参考临时把核心实现文件（`bilibili-view-collection.ts`、`bili-metadata-client.ts`、`task-orchestration.ts`、`ipc.ts`、`task-panel.ts`）恢复到任务起点提交版本，运行本测试确认至少关键断言失败后恢复文件；记录测试输出与失败证据到 `verification.md`。提交只含测试与记录。
  - Verify: `npm test -- --run tests/integration/task-detail-collection-flow.test.ts tests/integration/task-orchestration.test.ts tests/unit/renderer-task-panel.test.ts` 通过；临时回退核心实现后同一测试失败并已恢复；`git diff --check` 无问题。
  - Depends on: 1.1, 2.1, 2.2, 3.1, 3.2
