---
modules: [local-task-workspace, bilibili-metadata, ipc, renderer, external]
tags: [video-collection, ugc_season, batch-create, metadata-collection, task-queue, late-response]
problem_type: 架构
---

# 经验记录：任务详情合集列表与批量创建

## 现象

任务详情「视频信息」卡只展示目标视频自身分 P 与元数据，看不到当前视频所属 B 站合集（`ugc_season`）的其他集，也不能从详情打开已有合集任务、创建单个缺失集或勾选多个缺失集批量创建；例如 `BV1pb8o6yE8f` 自身只有 1 P，但合集含 19 个独立 BV 集。实现与独立审查中还发现：切换任务后原任务的合集创建在途会锁住新任务的合集控件；单行合集创建在来源任务被删除后迟到成功时未刷新任务列表；缓存合集顶层结构合法但全部分区/条目被防御校验丢弃时被误判为「已确认无合集」而隐藏，未触发自动补取。

## 根因

- 元数据抓取只硬校验并缓存目标视频自身 `pages[]`，`ugc_season` 被忽略，任务记录里没有可渲染的合集数据；也没有合集批量创建的固定 IPC 通道。
- 合集条目可能指向某集自身分 P（`page.page`），直接按 `pages[]` 或 BV 展开会错误混入其他分 P；旧任务无 `collection` 与已确认无合集（`null`）语义不同，统一按空处理会导致反复自动请求或漏掉补取。
- 合集单建/批量在途状态最初放在全局而不是按任务保存，切换任务后新任务被旧任务在途锁住；迟到成功响应因 token 失效直接返回，跳过了对服务端已创建任务的全局列表对账。
- 渲染层防御校验会丢弃损坏条目；若只看顶层结构合法就把结果判为 `ready`，全损坏缓存会被当成「无合集」隐藏，无法通过重试恢复。

## 失败的尝试

无已验证失败的实现尝试；设计阶段否决并记录在 `design.md` 的备选方案：新增只抓合集的 `tasks:fetchCollection` 或独立 worker 作业（多出第二套匿名客户端、队列、并发控制与失败状态，并与元数据刷新竞争写 `metadata`）；为合集新增顶层字段或独立缓存状态（新增一套合并、失败保留、克隆和未知字段语义）；渲染层循环调用 `tasks:createPart` 拼批量结果（批量校验、逐项状态和顺序留在 UI 层，缺少固定批量契约与边界测试）；在新建任务表单展开/选择合集或展开合集内某集自身其他分 P（超出确认范围）；新增并行批量队列或跨任务批量阶段操作。

## 有效的方案

- **共用匿名 `view` 解析与降级**：新增 `src/external/bilibili-view-collection.ts` 解析同一 `view` 响应的 `ugc_season`：缺失或 `null` 归一 `null`；按接口顺序保留合法分区与条目；`page.page` 缺失或 `null` 缺省 `1`，存在但非正安全整数视为损坏跳过该条（绝不伪造 P1）；标题空白回退 `arc.title`，时长取 `page.duration` 否则 `arc.duration`；结构异常或空分区降级 `null`，不使元数据抓取失败。
- **可选可空缓存**：`TaskVideoMetadata.collection?: VideoCollection | null`；`null` 表示已抓取且无合集，`undefined` 仅旧记录表示未知；成功写入深拷贝（无合集写 `null`），失败保留旧合集（含 `null`），首次失败省略；`schemaVersion` 保持 `1`，旧任务不迁移。
- **共用抓取与自动补取**：复用 `fetch-metadata` 与 `tasks:refreshMetadata` 合并顺序；渲染层用统一详情抓取状态同时计算分 P与合集区域：未知合集不隐藏而显示加载/失败+重试，仅 `collection:null` 或有效集数 `<=1` 隐藏；缺分 P 或合集且非 `failed` 自动补取一次，`metadata.status:'failed'` 且缺合集直接显示失败+重试不自动请求；全损坏缓存按「未知」处理触发一次补取，补取仍无效则失败+重试不循环。
- **创建通道与队列复用**：单条复用 `tasks:createPart`；新增固定通道 `tasks:createCollectionEpisodes(targets)` 与 preload `createCollectionEpisodes`，校验非空数组、每项 `{ bvid, page }`，按输入顺序去重规范 URL 后逐项经 `TaskStore.createTask` 创建/复用，返回逐项 `created`/`reused`/`failed`；仅 `created:true` 进入现有单通道队列，复用不写盘、不改 `source.input`、不入队；根目录错误归一 `ROOT_UNAVAILABLE`；每集只生成一个 `?p=<page>` 任务，不写合集名到 `source`。
- **界面状态归属与迟到隔离**：合集选择/提交状态/结果按规范 URL 键保存在渲染闭包，按任务隔离在途状态（`Map<taskId, ...>`）；提交期间禁用合集控件且轮询不裁剪选择，非提交刷新移除已变已有/当前的选中项；切换任务清空选择与结果；迟到成功即使来源任务已删除或已切换，仍刷新全局任务列表对账，但不覆盖当前任务 UI；所有合集文本 `textContent` 渲染。

## 验证证据

- 规格一致性第 1 轮 0 CRITICAL / 0 WARNING（任务 6/6、需求新增 2/2、修改 6/6、场景 46/46、设计决定 5/5）；独立只读审查发现 0 CRITICAL、2 WARNING、2 SUGGESTION，已全部修复并复核，详见 `verification.md` 的「审查」与「规格一致性」。
- 修复后回归：`npm test -- --maxWorkers=1 --testTimeout=30000` → 52 文件全部通过，878 通过、3 跳过、0 失败；`npm run lint`、`npm run typecheck` 退出 0；`npm run make` 退出 0 生成 `video2knowledge-win32-x64-0.1.1.zip`（158,803,434 字节）；`renderer-task-panel.test.ts` 120 通过。
- 关键新增测试：`tests/unit/bilibili-view-collection.test.ts`（分区/顺序/缺省 P1/损坏 page 跳过/降级）、`tests/unit/bili-metadata-client.test.ts`（合集归一、无 Cookie、结构异常降级）、`tests/integration/task-orchestration.test.ts`（合集校验/克隆/失败保留、批量去重/顺序/部分失败/幂等/单通道）、`tests/integration/ipc-security.test.ts`（`tasks:createCollectionEpisodes` 白名单/origin/参数/摘要、preload 方法表）、`tests/unit/renderer-task-panel.test.ts`（24 项合集用例：展示/隐藏/自动补取/失败重试/打开已有/单建/批量顺序去重/部分失败重试/提交中轮询/切换隔离/按任务在途隔离/迟到对账/纯文本）、`tests/integration/task-detail-collection-flow.test.ts`（旧任务补取缓存 → 批量创建/复用/单项失败重试 → 单通道 → 标题语义 → 文件与 Cookie 边界，含临时回退实现后失败证据）。

## 预防

- 共用匿名 `view` 解析时，合集字段保持宽容降级：结构异常降级 `null` 不使元数据与分 P 抓取失败；明确区分「已确认无合集（`null`）」与「未知（缺失）」。
- 元数据中新增缓存字段沿用成功深拷贝、失败保留旧值（含 `null`）、首次失败省略、旧任务不迁移与未知字段透传；自动补取按字段缺失判断，已确认空结果不重复请求。
- 渲染层异步操作的在途状态、选择与结果必须按任务隔离；任何已生效的服务端创建（包括来源任务已删除或已切换后的迟到成功）都要刷新全局任务列表对账，仅丢弃当前任务 UI 更新。
- 防御校验丢弃全部内容时回退为「未知」而不是「无内容」，让自动补取/手动重试有机会恢复且不形成循环请求。
- 合集条目与视频自身分 P 在数据、列表与批量通道上保持独立，不互相混入；合集内某集只按 `page.page` 生成一个任务。
