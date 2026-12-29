# 验证记录：任务详情合集列表与批量创建

任务起点（阶段 4 开始前 HEAD）：`b394011`（阶段 1–3 提案、设计、规格与任务清单）。

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- --run tests/unit/bilibili-view-collection.test.ts tests/unit/bili-metadata-client.test.ts tests/unit/bili-link-client.test.ts tests/unit/stage-worker.test.ts tests/unit/download-contracts.test.ts tests/unit/task-schema.test.ts`；`npm run typecheck` | 6 文件 155 passed（155）；typecheck exit 0 | 新增 `VideoCollectionEpisode`/`VideoCollectionSection`/`VideoCollection`/`CollectionEpisodeTarget` 类型、`TaskVideoMetadata.collection?`、`BiliMetadataPayload.collection` 必填、`BatchCreateCollectionEpisodeResult(s)`、`cloneMetadata` 深拷贝合集（含 `null` 与省略态）；新增 `src/external/bilibili-view-collection.ts`：校验 `code===0`/`data.bvid` 一致，无 `ugc_season` 或 `null` 返回 `null`，`id` 正安全整数、标题/分区标题去空白非空、`sections` 非空数组，按接口顺序保留分区与条目，`page`/`page.page` 缺失或 `null` 缺省 1、存在但非法跳过、`page.duration` 回退 `arc.duration`、空白标题回退 `arc.title`、非法 `bvid`/时长跳过，空集合返回 `null`；`bili-metadata-client.parseView` 纳入 `collection` 且结构异常降级 `null` 不影响抓取成功；worker 原样透传 `collection`；同步全部元数据/worker/契约/集成夹具（无合集补 `collection: null`，`task-detail-parts-flow` 保留 `ugc_season` 夹具验证分 P 忽略它）。新增解析用例覆盖多分区顺序/字段/回退、缺失/null/非法结构、损坏分区与条目跳过、非法 page 不伪造 P1、缺省 P1 与无有效分区返回 `null`；元数据客户端新增合集归一与降级用例并保留无 Cookie/硬校验/宽容降级回归 |
