# 验证记录：任务详情分 P 列表与批量创建

任务起点（阶段 4 开始前 HEAD）：`24c29c7`（阶段 1–3 提案、设计、规格与任务清单）。

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- --run tests/unit/bili-link-client.test.ts tests/unit/bili-metadata-client.test.ts tests/unit/stage-worker.test.ts tests/unit/download-contracts.test.ts tests/unit/task-schema.test.ts`；`npm run typecheck` | 5 文件 133 passed（133）；typecheck exit 0 | 实现前运行：`bili-metadata-client.test.ts` 新增的非法 view 载荷用例与 `task-schema.test.ts` 深拷贝 `pages` 用例共 15 项失败（`ok:true` 于非法载荷、`pages` 共享引用）。实现：新增 `src/external/bilibili-view-parts.ts` 供 `parseVideoPayloadParts` 与元数据客户端共用（`code===0`、`bvid` 一致、非空 `title`、非空对象数组 `pages`、唯一正整数 `page`、正安全整数 `cid`、正有限时长含 `data.duration` 回退、`part` 空白回退 `data.title`、按 `page` 升序、忽略 `ugc_season`）；`BiliMetadataPayload.pages` 必填、`TaskVideoMetadata.pages?` 可选、`cloneMetadata` 深拷贝 `pages`、新增 `BatchCreatePartResult`/`BatchCreatePartsResult`；元数据客户端在请求 tags 前校验 `bvid`/`pages`，保留 `tid_v2`/统计/owner/desc/pubdate/`duration:0` 宽容降级；worker `fetch-metadata` 原样透传 `pages`；同步元数据/worker/契约/集成夹具（`task-orchestration.test.ts`、`task-management-flow.test.ts` 的 `metadataPayload` 默认单页）。新增用例覆盖多 P 排序与标题回退、`ugc_season` 忽略、无 Cookie、11 种非法 view 载荷映射 `METADATA_FETCH_FAILED` 且不请求 tags |

## 规格一致性

## 阶段 5 验证
