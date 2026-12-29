# 验证记录：任务详情分 P 列表与批量创建

任务起点（阶段 4 开始前 HEAD）：`24c29c7`（阶段 1–3 提案、设计、规格与任务清单）。

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- --run tests/unit/bili-link-client.test.ts tests/unit/bili-metadata-client.test.ts tests/unit/stage-worker.test.ts tests/unit/download-contracts.test.ts tests/unit/task-schema.test.ts`；`npm run typecheck` | 5 文件 133 passed（133）；typecheck exit 0 | 实现前运行：`bili-metadata-client.test.ts` 新增的非法 view 载荷用例与 `task-schema.test.ts` 深拷贝 `pages` 用例共 15 项失败（`ok:true` 于非法载荷、`pages` 共享引用）。实现：新增 `src/external/bilibili-view-parts.ts` 供 `parseVideoPayloadParts` 与元数据客户端共用（`code===0`、`bvid` 一致、非空 `title`、非空对象数组 `pages`、唯一正整数 `page`、正安全整数 `cid`、正有限时长含 `data.duration` 回退、`part` 空白回退 `data.title`、按 `page` 升序、忽略 `ugc_season`）；`BiliMetadataPayload.pages` 必填、`TaskVideoMetadata.pages?` 可选、`cloneMetadata` 深拷贝 `pages`、新增 `BatchCreatePartResult`/`BatchCreatePartsResult`；元数据客户端在请求 tags 前校验 `bvid`/`pages`，保留 `tid_v2`/统计/owner/desc/pubdate/`duration:0` 宽容降级；worker `fetch-metadata` 原样透传 `pages`；同步元数据/worker/契约/集成夹具（`task-orchestration.test.ts`、`task-management-flow.test.ts` 的 `metadataPayload` 默认单页）。新增用例覆盖多 P 排序与标题回退、`ugc_season` 忽略、无 Cookie、11 种非法 view 载荷映射 `METADATA_FETCH_FAILED` 且不请求 tags |
| 2.1 | `npm test -- --run tests/integration/task-store.test.ts`；`npm run typecheck` | 24 passed（24）；typecheck exit 0 | 实现前新增并发同 URL 5 请求与写 `task.json` 失败清理 2 项用例均失败（并发创建出 5 个任务；写失败抛异常且留目录）。实现 `TaskStore.createTask` 实例级 `createQueue` 串行查重→建目录→写盘，写失败尽力 `fs.rm` 本次新建目录并返回 `TASK_DIRECTORY_FAILED`（`ENOENT` 归 `ROOT_UNAVAILABLE`）；新增同 URL 并发只创建一个其余 `created:false`、不同 URL 并发均成功、写失败无 `skipped corrupt` 且重试成功用例；顺序行为不变 |
| 2.2 | `npm test -- --run tests/integration/task-orchestration.test.ts`；`npm run typecheck` | 87 passed（87）；typecheck exit 0 | 实现前运行：非法 `pages` 用例、单 P/多 P 标题规则、在途刷新合并与后台提前返回等新增用例失败（多 P 元数据会先写回父标题、第二次手动刷新会再发一次请求、加入等待的后台项返回了重新抓取结果）。实现：`isMetadataPayload` 严格校验非空严格升序、唯一正整数 `episodeNumber`、非空标题、正有限时长；`buildSuccessMetadata`/`buildFailedMetadata` 克隆 `pages`，首次失败省略、后续失败保留旧 `pages`；仅 `pages.length===1` 且 `source.title` 空白才回填标题；`refreshMetadata` 按「移除待执行后台项 → 复用同任务在途请求结果 → 挂接到同任务已排队手动项 → 手动项插队首」合并，`metadataInFlight` 改存 in-flight Promise；更新既有等待用例为复用语义并新增重复手动、排队合并、失败重试新请求、后台提前返回最新任务、补取先于/晚于 `link` 的标题竞争用例 |
| 2.3 | `npm test -- --run tests/integration/task-orchestration.test.ts tests/integration/local-scaffold-flow.test.ts`；`npm run typecheck` | 2 文件 92 passed（92）；typecheck exit 0 | 实现前新增复用用例失败（`createLocalTaskPart`、显式 `p` 表单目标创建在 `created:false` 时仍调度处理链；短链显式 `p` 复用改写了已有 `source.input` 并写盘）。实现：`createTaskFromTarget` 与 `createLocalTask` 两个显式 `p` 分支仅在 `created:true` 调用 `startChainWhenIdle`；短链显式 `p` 改用 `createTaskFromTarget(trimmed, normalized.value)`，新建保存原始短链输入、复用直接返回已有任务且不 `updateTask`；新增 4 项复用不排队/不改写用例（含 `updateTask` 未调用与 `task.json` 字节不变）并补 `local-scaffold-flow` 重复创建不增加 job 断言；新建任务仍启动链的既有用例保持通过 |

## 规格一致性

## 阶段 5 验证
