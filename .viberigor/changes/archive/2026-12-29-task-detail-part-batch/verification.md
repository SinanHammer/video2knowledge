# 验证记录：任务详情分 P 列表与批量创建

任务起点（阶段 4 开始前 HEAD）：`24c29c7`（阶段 1–3 提案、设计、规格与任务清单）。

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- --run tests/unit/bili-link-client.test.ts tests/unit/bili-metadata-client.test.ts tests/unit/stage-worker.test.ts tests/unit/download-contracts.test.ts tests/unit/task-schema.test.ts`；`npm run typecheck` | 5 文件 133 passed（133）；typecheck exit 0 | 实现前运行：`bili-metadata-client.test.ts` 新增的非法 view 载荷用例与 `task-schema.test.ts` 深拷贝 `pages` 用例共 15 项失败（`ok:true` 于非法载荷、`pages` 共享引用）。实现：新增 `src/external/bilibili-view-parts.ts` 供 `parseVideoPayloadParts` 与元数据客户端共用（`code===0`、`bvid` 一致、非空 `title`、非空对象数组 `pages`、唯一正整数 `page`、正安全整数 `cid`、正有限时长含 `data.duration` 回退、`part` 空白回退 `data.title`、按 `page` 升序、忽略 `ugc_season`）；`BiliMetadataPayload.pages` 必填、`TaskVideoMetadata.pages?` 可选、`cloneMetadata` 深拷贝 `pages`、新增 `BatchCreatePartResult`/`BatchCreatePartsResult`；元数据客户端在请求 tags 前校验 `bvid`/`pages`，保留 `tid_v2`/统计/owner/desc/pubdate/`duration:0` 宽容降级；worker `fetch-metadata` 原样透传 `pages`；同步元数据/worker/契约/集成夹具（`task-orchestration.test.ts`、`task-management-flow.test.ts` 的 `metadataPayload` 默认单页）。新增用例覆盖多 P 排序与标题回退、`ugc_season` 忽略、无 Cookie、11 种非法 view 载荷映射 `METADATA_FETCH_FAILED` 且不请求 tags |
| 2.1 | `npm test -- --run tests/integration/task-store.test.ts`；`npm run typecheck` | 24 passed（24）；typecheck exit 0 | 实现前新增并发同 URL 5 请求与写 `task.json` 失败清理 2 项用例均失败（并发创建出 5 个任务；写失败抛异常且留目录）。实现 `TaskStore.createTask` 实例级 `createQueue` 串行查重→建目录→写盘，写失败尽力 `fs.rm` 本次新建目录并返回 `TASK_DIRECTORY_FAILED`（`ENOENT` 归 `ROOT_UNAVAILABLE`）；新增同 URL 并发只创建一个其余 `created:false`、不同 URL 并发均成功、写失败无 `skipped corrupt` 且重试成功用例；顺序行为不变 |
| 2.2 | `npm test -- --run tests/integration/task-orchestration.test.ts`；`npm run typecheck` | 87 passed（87）；typecheck exit 0 | 实现前运行：非法 `pages` 用例、单 P/多 P 标题规则、在途刷新合并与后台提前返回等新增用例失败（多 P 元数据会先写回父标题、第二次手动刷新会再发一次请求、加入等待的后台项返回了重新抓取结果）。实现：`isMetadataPayload` 严格校验非空严格升序、唯一正整数 `episodeNumber`、非空标题、正有限时长；`buildSuccessMetadata`/`buildFailedMetadata` 克隆 `pages`，首次失败省略、后续失败保留旧 `pages`；仅 `pages.length===1` 且 `source.title` 空白才回填标题；`refreshMetadata` 按「移除待执行后台项 → 复用同任务在途请求结果 → 挂接到同任务已排队手动项 → 手动项插队首」合并，`metadataInFlight` 改存 in-flight Promise；更新既有等待用例为复用语义并新增重复手动、排队合并、失败重试新请求、后台提前返回最新任务、补取先于/晚于 `link` 的标题竞争用例 |
| 2.3 | `npm test -- --run tests/integration/task-orchestration.test.ts tests/integration/local-scaffold-flow.test.ts`；`npm run typecheck` | 2 文件 92 passed（92）；typecheck exit 0 | 实现前新增复用用例失败（`createLocalTaskPart`、显式 `p` 表单目标创建在 `created:false` 时仍调度处理链；短链显式 `p` 复用改写了已有 `source.input` 并写盘）。实现：`createTaskFromTarget` 与 `createLocalTask` 两个显式 `p` 分支仅在 `created:true` 调用 `startChainWhenIdle`；短链显式 `p` 改用 `createTaskFromTarget(trimmed, normalized.value)`，新建保存原始短链输入、复用直接返回已有任务且不 `updateTask`；新增 4 项复用不排队/不改写用例（含 `updateTask` 未调用与 `task.json` 字节不变）并补 `local-scaffold-flow` 重复创建不增加 job 断言；新建任务仍启动链的既有用例保持通过。阶段 5 全量回归暴露 `tests/integration/task-recovery-flow.test.ts` 删除视频拒绝用例以 `BV12345678901` 为既有任务基座并依赖复用仍启动链，提交 `075e00e` 改用 `BV12345678902` 适配复用不启动链并定向重跑通过（见「阶段 5 验证」） |
| 2.4 | `npm test -- --run tests/integration/task-store.test.ts tests/integration/task-orchestration.test.ts tests/integration/task-management-flow.test.ts tests/integration/local-scaffold-flow.test.ts tests/integration/ipc-security.test.ts`；`npm run typecheck` | 5 文件 149 passed（149）；typecheck exit 0 | 实现前运行：`batch part creation` 7 项失败（`createLocalTaskParts is not a function`），`ipc-security -t createParts` 失败（`tasks:createParts` 处理器未注册）。实现：`TaskOrchestration.createLocalTaskParts(bvid, episodes)` 校验 `BV[0-9A-Za-z]+` 与非空无重复正安全整数（`INVALID_BVID`/`INVALID_EPISODE`），开始前校验根目录，按升序用规范 `?p=N` URL 调用 `TaskStore.createTask`，逐项返回 `created`/`reused`/`failed`（异常映射 `TASK_DIRECTORY_FAILED`/`ROOT_UNAVAILABLE`），仅 `created` 调用 `startChainWhenIdle`，单项失败继续其余、中途根目录不可用保留已成功项；IPC 新增固定 `tasks:createParts`（`trusted` origin、BVID/数组/重复/安全整数校验、`settingsStore.load`、`toTaskSummary` 转换、顶层与逐项 `ROOT_UNAVAILABLE`/`TASK_DIRECTORY_FAILED` 归一）；preload 新增窄方法 `createParts(bvid, episodeNumbers)`；同步 `ipc-security.test.ts` 通道白名单、preload 键列表与调用数。新增编排 7 项（升序单通道/非法参数零创建/开始前根目录失败/逐项失败隔离与重试/中途根目录失败保留成功/重复提交幂等不改写/并发单建与批量幂等）与 IPC 1 项（origin、参数边界、摘要转换、逐项与顶层错误归一、settings 缺失/根目录不可用） |
| 3.1 | `npm test -- --run tests/unit/renderer-task-panel.test.ts`；`npm run lint`；`npm run typecheck` | 86 passed（86）；lint exit 0；typecheck exit 0 | 实现前运行：`task panel detail parts` 12 项失败（测试夹具补默认单 P `pages` 后新增用例缺少分 P 区域）。实现：`extractValidPages` 防御性校验 `pages` 并按 `episodeNumber` 升序、空白标题回退 `videoTitle`；按任务保存 `partFetchByTaskId`（loading/failed），无有效 `pages` 且非 `failed` 首次渲染自动补取一次并显示「正在获取分 P…」，自动补取不锁 `metadata-refresh` 按钮、失败/异常/空结果落失败+重试态且普通 `errorRegion` 保持为空、`ROOT_UNAVAILABLE` 显示根恢复入口；`metadata.status==='failed'` 直接显示失败+重试不自动请求；手动「刷新信息」与失败态「重试」同步进入 loading 并锁定按钮；轮询重建与切换任务保留失败态不重试；多 P 信息卡显示序号/标题（`title` 属性）/时长、当前/已有任务（「打开任务」直接打开，不调用创建）/可创建状态，单 P 隐藏；单行「创建任务」用规范 `?p=N` URL 调 `createPart`，创建中禁用控件，成功（含 `created:false`）打开任务，失败留在当前并在 `errorRegion` 显示 `code: message` 且恢复控件，BVID 缺失/非法禁用并提示；补充 `.detail-parts-*` 窄侧栏样式。修正自动补取失败时多余 `refreshList` 对既有根目录恢复用例的干扰；对既有改动文件执行 prettier 以恢复 lint 通过 |
| 3.2 | `npm test -- --run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts`；`npm run lint`；`npm run typecheck` | 2 文件 141 passed（141；`renderer-task-panel.test.ts` 95 项）；lint exit 0；typecheck exit 0 | 实现前新增 9 项用例并补齐 `TaskApi.createParts`/`renderer-browser-panel.test.ts` 夹具（首次运行 2 项失败：逐项 `ROOT_UNAVAILABLE` 后 `refreshList` 隐藏根恢复入口、轮询重建时 `loadDetail`/`refreshList` 竞态导致已有任务行未刷新）。实现：`TaskApi.createParts(bvid, episodeNumbers)` 与共享形状兼容的本地结果类型；闭包状态保存选择集合、`batchSubmission`（`taskId`/token/epoch）、逐项结果与归属任务；多 P 可创建行渲染原生复选框（关联 label/`aria-label`、`disabled` 随单行或批量在途/非法 BVID 锁定）、批量操作栏显示「已选 N 项」与「批量创建（N）」（未选/无可用/非法 BVID/在途禁用，提交中显示「提交中…」），提交时复选框、单行创建、打开已有任务、重试按钮均禁用且只发一次请求；提交按升序去重调用 `createParts(bvid, episodes)`，成功响应逐项以 `textContent` 展示「P{n} 已创建 / P{n} 已复用已有任务 / P{n} 创建失败: code message」，移除 `created`/`reused`、保留 `failed` 勾选重试，合并返回任务并重渲染当前详情后无条件 `refreshList()` 对账，任一失败项 `ROOT_UNAVAILABLE` 显示并保留根目录恢复入口；整批失败/异常在 `errorRegion` 显示并保留选择与既有结果，迟到响应不覆盖当前任务；切换/删除任务清空选择与结果，提交期间轮询重建不裁剪选择、非提交期间列表刷新把已选变已有分 P 移出并按任务在多 P 详情重渲染；补充 `.detail-parts-batch`/`.detail-parts-results`/复选框窄侧栏样式。覆盖批量升序成功与复用、部分失败只重试失败项与 HTML 纯文本、整批失败保留选择、逐项根目录恢复、无可创建项禁用、提交期间轮询不裁剪、非提交轮询移出已有分 P、切换任务清空与迟到成功隔离、迟到失败隔离；同步 `tests/unit/renderer-browser-panel.test.ts` 的 `createParts` mock 夹具以保持 `renderApplication` 兼容（已列入任务 Files） |
| 4.1 | `npm test -- --run tests/integration/task-detail-parts-flow.test.ts tests/integration/task-orchestration.test.ts tests/unit/renderer-task-panel.test.ts`；`npm run lint`；`npm run typecheck` | 3 文件 194 passed（194；新增集成用例 1 项）；lint exit 0；typecheck exit 0 | 新增 `tests/integration/task-detail-parts-flow.test.ts`：通过真实 `TaskStore`、`TaskOrchestration`、`registerLocalIpc` 与假 worker 走通旧任务 P1 缺 `pages` → `tasks:refreshMetadata` 匿名 `fetch-metadata` 缓存多 P `pages`（不写 `source.title`/`videoTitle`、不落 `ugc_season`/Cookie）→ `tasks:createParts` 乱序输入 `[3,1,2]` 按升序处理（P1 复用且 `task.json` 字节不变、P2 创建、P3 注入单项失败归一 `ROOT_UNAVAILABLE`）→ 仅 P2 进入单通道阶段队列（同时最多 1 个 stage job，environment→link→material 顺序）→ P2 获得分 P 标题与父标题、`tasks:get`/`tasks:list` 均带缓存 `pages`、仅 P1/P2 目录无重复 → 重试 `[2,3]` 复用 P2、仅创建 P3 入队、最终 3 个任务目录与规范 URL/P 标题/`schemaVersion:1` 正确且元数据请求不含 Cookie/`ugc_season`。实现前按任务检查将核心实现临时回退到起点 `24c29c7`（含删除当时尚不存在的 `src/external/bilibili-view-parts.ts`），本测试在 `expect(refreshed.task.metadata?.pages).toEqual(PAGES)` 失败（收到 `undefined`）；恢复 HEAD 文件后通过。首次组合运行出现既有 `task-orchestration.test.ts` 的 `queues metadata after link succeeds without blocking the material stage` 偶发 `waitFor timed out`，重跑同一命令 3 文件 194 项全通过；阶段 5 全量回归后提交 `075e00e` 适配 `task-recovery-flow.test.ts`、`7c45c55` 修复并发创建/写盘 rename 瞬态锁并在最终 HEAD 重跑全量与端到端定向测试（见「阶段 5 验证」） |

## 规格一致性

检查时间：2026-12-29　轮次：第 1 轮
改动范围：`24c29c7..17536db`，共 26 个文件
检查方式：按规格一致性检查逐条对照（阅读 `change.yaml`、`proposal.md`、`design.md`、两份规格变更、`tasks.md`、`verification.md` 与改动范围全部源码/测试 diff）

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 8 | 8 | 0 | 0 | 0 |
| 需求（新增、修改） | 11 | 11 | 0 | 0 | 0 |
| 需求（删除） | — | — | — | 规格变更无删除小节 | — |
| 需求（改名） | — | — | — | 规格变更无改名小节 | — |
| 场景 | 53 | 53 | 0 | 0 | 0 |
| 设计决定 | 6 | 6 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

逐项要点：

- 任务 1.1–4.1 全部打勾，`## 任务验证` 每行都有通过的定向命令记录；4.1 另含临时回退核心实现后的失败证据。
- 新增需求 2 条（详情分 P 列表/打开/单建、批量创建）与修改需求 9 条（`local-task-workspace` 6 条、`bilibili-video-metadata` 3 条）均能在改动范围内定位到实现：`src/renderer/task-panel.ts:1513-1842`（分 P 区域与状态）、`src/renderer/task-panel.ts:1862-2067`（单建/批量）、`src/main/task-orchestration.ts:1479-1573`（`createLocalTaskParts`）、`src/main/ipc.ts:244-325`（`tasks:createParts`）、`src/external/bilibili-view-parts.ts:20-89` 与 `src/external/bili-metadata-client.ts:117-144`（匿名 `view` 分 P 解析/硬校验）、`src/main/task-orchestration.ts:281-413,956-1192`（`pages` 校验/克隆/失败保留/同任务刷新合并/标题回填规则）、`src/pipeline/task-store.ts:160-180,306-459`（创建串行化与写失败清理）。
- 场景 53 条（`local-task-workspace` 45 条、`bilibili-video-metadata` 8 条）均有对应的条件分支与测试：`tests/unit/renderer-task-panel.test.ts`（分 P 列表/自动补取失败重试/打开已有/单建/批量/轮询与切换隔离/纯文本）、`tests/integration/task-orchestration.test.ts`（复用不排队不改写、批量升序与部分失败、并发幂等、元数据合并与标题竞争）、`tests/integration/task-store.test.ts`（并发创建与写失败清理）、`tests/integration/ipc-security.test.ts`（`tasks:createParts` 校验/归一）、`tests/unit/bili-metadata-client.test.ts` 与 `tests/unit/bili-link-client.test.ts`（分 P 校验/降级/无 Cookie）、`tests/integration/task-detail-parts-flow.test.ts`（端到端）。
- 设计决定 D1–D6 逐条与代码一致：D1（`metadata.pages`、共用解析、宽容降级、严格 `isMetadataPayload`、单 P 标题回填）、D2（共用 `fetch-metadata`/刷新通道、固定合并顺序、渲染层 `partFetch` 状态机与自动补取不锁手动按钮）、D3（`tasks:createParts` 契约、逐项 `created/reused/failed`、先校验参数与根目录、升序逐项创建、存储层创建队列与清理、IPC 摘要转换与错误归一）、D4（仅 `created:true` 入队、短链显式 `p` 复用不改写记录）、D5（详情分 P 结构/状态归属/批量逐项结果/迟到隔离/样式）、D6（`schemaVersion:1`、旧任务按需补取不迁移、文档留阶段 6 同步）。
- 规格外行为：改动范围内新增的对外行为（`tasks:createParts`、`metadata.pages`、`pages` 校验失败映射、同任务刷新等待复用、复用不入队、详情分 P 区域与错误文案）均能对应到规格变更或 `design.md` 的 D1–D6 决定，未发现未入规格的对外行为；`src/worker/stage-worker.ts` 原样透传元数据载荷，无需改动且与规格一致。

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

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`；`npm run typecheck`；`node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 于 `c93c46b`：lint 退出 0；typecheck 退出 0；manifest 13 项全部 `ok`，`All managed files match the manifest.` | 0 | 无 |
| 单元 | `npm test -- --maxWorkers=1 --testTimeout=30000` | 于 `c93c46b`：50 文件全部通过；812 项中 809 通过、3 跳过、0 失败（90.86s）；3 项跳过为既有标跳过用例 | 0 | 无（最终全量通过；此前于 `d9bf8f0` 全量曾出现 1 次 `tests/unit/task-lock.test.ts` · `re-reads a corrupt lock once so a lock completed by a concurrent writer is not deleted (R2)` `expected 'corrupt' to be 'occupied'`，与 `baseline.md` 已知计时敏感条目一致，定向重跑 14 通过；本轮未改 `task-lock` 相关代码） |
| 集成 | `npm test -- --run tests/integration/task-detail-parts-flow.test.ts tests/integration/ipc-security.test.ts tests/integration/external-boundary.test.ts tests/integration/task-recovery-flow.test.ts tests/integration/task-orchestration.test.ts tests/integration/task-store.test.ts` | 于 `c93c46b`：6 文件 179 通过、0 失败 | 0 | 无（阶段 5 首次全量暴露的 `task-recovery-flow` 失败已由 `075e00e` 适配；`task-orchestration` 并发幂等用例偶发失败已由 `7c45c55` 修复，见「阶段 5 验证」） |
| 兼容性回归 | `npm test -- --run tests/integration/task-recovery-flow.test.ts tests/integration/task-management-flow.test.ts tests/integration/local-scaffold-flow.test.ts tests/unit/task-schema.test.ts` | 于 `c93c46b`：4 文件 31 通过、0 失败；覆盖旧任务无 `pages` 加载/补取、`schemaVersion:1` 与未知字段透传、已有任务复用不启动链/不改写记录 | 0 | 无 |
| 端到端 | `npm test -- --run tests/integration/task-detail-parts-flow.test.ts`；`npm run make` | 于 `c93c46b`：端到端流程测试通过（包含在 6 文件 179 通过中）；`npm run make` 退出 0，win32/x64 打包与 zip 产物生成成功（`out/make`） | 0 | 无 |
| 性能与安全 | `npm test -- --run tests/integration/ipc-security.test.ts tests/integration/external-boundary.test.ts tests/unit/task-lock.test.ts`；构建产物 Cookie 扫描 | 于 `c93c46b`：3 文件 48 通过、0 失败；`out/video2knowledge-win32-x64/resources/app.asar` 扫描测试用 Cookie 值 `secret-cookie` 0 匹配；匿名元数据/分 P 请求头无 Cookie 的断言通过；产物仅含既有登录模块的 Cookie 字段名常量，不含实际 Cookie 值 | 0 | 无 |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 24c29c7..HEAD` | 于 `c93c46b`：退出码 0，范围 `24c29c7..c93c46b` 全部提交信息通过（后续文档提交后再次运行） | 0 | 无 |

没有运行的类别：无（真实浏览器/桌面 GUI 人工 QA 不在自动化类别内，见「QA」与「未覆盖的范围」）。

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| [SUGGESTION][引入] `src/renderer/task-panel.ts:84-99` 本地重复定义 `TaskBatchCreatePartResult`/`TaskBatchCreatePartsResult`，且失败项与顶层失败的 `message` 可选，与共享 schema 必填不一致；依据：design D3、spec local-task-workspace / 批量创建场景与共享契约 | 子 agent 第 1 轮 #1 | 成立（引入，只纠正实现）。渲染层移除本地重复定义，`TaskApi.createParts` 直接复用 `src/shared/task-schema.ts` 的 `BatchCreatePartsResult`/`BatchCreatePartResult`（`message` 必填语义一致）；测试夹具改用共享结果类型与完整 `TaskSummary`。已修复并提交（`378d2c4`）；`npm run lint`、`npm run typecheck` 退出码 0，渲染测试 2 文件 142 通过。第 2 轮复查确认关闭。 |
| [SUGGESTION][引入] `src/renderer/task-panel.ts:261-267` `extractValidPages` 只拒绝 `<0`，接受 `0` 时长分 P，与 D1 及 `parseBilibiliViewParts` 的正有限时长校验不一致；依据：design D1、spec bilibili-video-metadata / 非法载荷校验场景 | 子 agent 第 1 轮 #2 | 成立（引入，只纠正实现）。`extractValidPages` 改为拒绝 `durationSeconds <= 0`；新增用例 `ignores metadata pages with non-positive durations when building the part list`，临时恢复旧条件运行该用例失败（保留了 0 时长 P1），改回后通过（1 passed / 95 skipped）；已提交（`378d2c4`）。第 2 轮复查确认关闭。 |
| [SUGGESTION][存量] `src/pipeline/task-store.ts:382-383` `createTask` 的 `EEXIST` 分支二次 `fs.mkdir(..., { recursive: true })` 未包 `try/catch`，异常可能逃出 `createTask`；依据：产物未覆盖（`createTask` 既有分支） | 子 agent 第 1 轮 #3 | 成立（存量，改动前已存在）。不影响本任务 11 条验收条件与规格场景：`createLocalTaskParts` 已捕获 `createTask` 抛出的异常并按单项 `TASK_DIRECTORY_FAILED` 返回；`createTask` 原有会抛异常的既有语义未在本任务改动。按规则不在本任务修，列入阶段小结“未解决”，由用户决定是否归入范围外问题或另开任务。第 2 轮复查确认不阻塞验收。 |
| [SUGGESTION][引入/记录] `tests/integration/task-recovery-flow.test.ts:815` 与 `tests/unit/renderer-browser-panel.test.ts:57` 的测试适配/夹具不在 `tasks.md` 对应任务 `Files` 列表，`verification.md` 任务 2.3/3.2/4.1 对该改动/夹具记录不全；依据：design Compatibility / 测试影响、tasks.md | 子 agent 第 1 轮 #4 | 成立（记录缺口）。已补 `tasks.md` 任务 2.3 `Files`（`tests/integration/task-recovery-flow.test.ts`，阶段 5 适配提交 `075e00e`）与任务 3.2 `Files`（`tests/unit/renderer-browser-panel.test.ts`，`createParts` 夹具），并在 `verification.md` 任务 2.3/3.2/4.1 备注补充相应提交与验证说明（见本文件“阶段 5 验证”）。第 2 轮复查确认关闭。 |
| [SUGGESTION][引入] `src/renderer/task-panel.ts:101-104` 复用共享 `BatchCreatePartsResult` 后 `TaskApi.createParts` 顶层失败 `message` 为必填，但 `src/main/ipc.ts:281` 在 `settingsStore.load()` 返回 `missing`/`corrupt`/`future-version` 时返回不带 `message` 的 `{ ok: false, code }`，与共享契约及 design D3 不一致；依据：design D3、`src/shared/task-schema.ts:215-217` | 子 agent 第 2 轮 #1 | 成立（引入，只纠正实现）。`tasks:createParts` 的 settings 失败分支补齐 `message: load.message`，`ipc-security.test.ts` 断言 `{ ok:false, code:'SETTINGS_MISSING', message:'尚未选择任务根目录。' }`；已提交（`c93c46b`）；`npm run lint`、`npm run typecheck` 退出 0，`ipc-security.test.ts` 与 `task-detail-parts-flow.test.ts` 2 文件 24 通过。 |
| [SUGGESTION][引入] `verification.md` 任务 2.3/4.1 备注与审查表引用「阶段 5 验证」，但 `## 回归验证` 与 `## 阶段 5 验证` 尚未填写，`075e00e`/`7c45c55` 的回归结果与 AC11 要求的 lint/typecheck/全量测试/`npm run make` 结果缺失；依据：proposal AC11、verification.md | 子 agent 第 2 轮 #2 | 成立（记录缺口）。已在本文件补齐「回归验证」「阶段 5 验证」「QA」「验收条件」「未覆盖的范围」「交付」，并写入最终提交 `c93c46b` 的 lint/typecheck/全量 809 通过/make 结果；随本次文档提交关闭。 |

门禁提示：第 1 轮 CRITICAL 0 条、WARNING 0 条、SUGGESTION 4 条；第 2 轮 CRITICAL 0 条、WARNING 0 条、SUGGESTION 2 条（均已处理）；第 3 轮复查（`d9bf8f0..7556715`）CRITICAL 0 条、WARNING 0 条、SUGGESTION 0 条，确认第 2 轮 2 条已关闭且无新问题，阶段 5 审查门禁通过，可进入阶段 6。

## QA

未做真实浏览器验证：当前环境没有真实浏览器自动化或桌面 GUI 操作工具，未在打包后的 Electron 窗口内对真实 B 站页面逐项点按。以以下自动化证据替代：

- jsdom 渲染测试 `tests/unit/renderer-task-panel.test.ts`（任务详情分 P 列表、自动补取/失败/重试、打开已有、单建、批量创建、部分失败重试、轮询/切换隔离、纯文本渲染）与 `tests/unit/renderer-browser-panel.test.ts`（双面板兼容）。
- 真实 `TaskStore`/`TaskOrchestration`/`registerLocalIpc` 集成测试 `tests/integration/task-detail-parts-flow.test.ts`（旧任务补取 `pages` → 分 P 列表批量创建 → 单通道排队 → 复用/标题/文件语义）及 `task-orchestration.test.ts`、`task-store.test.ts`、`ipc-security.test.ts`。
- `npm run make` 退出 0，生产包与 zip 生成成功。

人工复核步骤（待用户本地执行）：1）对多 P 视频创建 P1 任务并打开详情；2）确认「视频信息」卡按 `page` 升序显示全部分 P、当前/已有任务/可创建状态、时长与纯文本标题，单 P 视频不显示分 P 区；3）对缺少 `pages` 的旧任务打开详情，观察自动加载、失败提示与手动重试；4）点击已有分 P 打开对应任务，确认不新建/不改写当前任务文件；5）单建一个缺失分 P，确认生成独立 `?p=N` 任务并进入单通道队列；6）勾选多个缺失分 P 批量创建，确认逐项结果、已有分 P 复用、单通道串行和列表刷新；7）模拟根目录不可用或元数据失败，确认错误区域/重试入口与根目录恢复入口可用。

无障碍：jsdom 测试覆盖原生复选框与 label/`aria-label` 关联、按钮 `disabled` 状态和纯文本输出；未做真实浏览器读屏/键盘专项扫描。

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| 1. 分 P 列表展示 | `renderer-task-panel.test.ts`：`lists parts in ascending order with current, existing and creatable states as text`、`ignores metadata pages with non-positive durations when building the part list`、`hides the part area for single-page tasks while keeping metadata and stages`；`task-detail-parts-flow.test.ts` 断言缓存 `pages` 与标题语义；`c93c46b` 全量 809 通过 | 通过（jsdom/集成）；真实界面人工复核待用户 |
| 2. 分 P 数据获取与失败状态 | `renderer-task-panel.test.ts`：`auto fetches missing pages once, shows loading, and renders the part list on success`、`does not repeat the automatic fetch when polling rebuilds the detail`、`shows a retryable error for failed metadata without auto retry, and retries on demand`、`shows the failure state after a rejected automatic fetch and after a response without valid pages`、`shows root recovery when the automatic part fetch reports ROOT_UNAVAILABLE`、`returns the part area to loading when refreshing from the metadata card button`；`task-detail-parts-flow.test.ts` 旧任务 P1 缺 `pages` 自动/手动补取缓存；`task-orchestration.test.ts` 元数据合并/失败保留 `pages` 用例 | 通过 |
| 3. 打开已有任务分 P | `renderer-task-panel.test.ts`：`opens an existing part task without calling creation`；`task-detail-parts-flow.test.ts` 断言 P1 复用且 `task.json` 字节不变、不新建目录；`task-orchestration.test.ts`：`reuses parts on repeated batch submission without rewriting task files or queueing again` | 通过 |
| 4. 创建单个其他分 P 任务 | `renderer-task-panel.test.ts`：`creates a single missing part with its canonical URL and opens the new task`、`opens the existing task returned by single creation with created=false`、`shows single creation failure in the error region and restores controls`、`disables part creation and shows an explicit error when the BVID is missing or invalid`；`task-orchestration.test.ts`：`creates a non-short-link part locally with original input, target p and starts the chain`、`does not queue or rewrite a reused part task from createLocalTaskPart`、`resolves short-link part creation through probe-short-link with episodeSpecified true`；`task-detail-parts-flow.test.ts` 断言 P2 的 `source.title`/`source.videoTitle` 与独立目录 | 通过 |
| 5. 批量创建 | `renderer-task-panel.test.ts`：`selects multiple creatable parts, submits in ascending order, and reconciles created tasks`；`task-orchestration.test.ts`：`creates missing parts in ascending order, reuses existing parts and queues only new tasks`、`reuses parts on repeated batch submission without rewriting task files or queueing again`、`keeps concurrent single and batch submissions for the same parts idempotent`；`task-detail-parts-flow.test.ts` 断言同一时刻最多 1 个 stage job 且按 environment→link→material 顺序；`task-store.test.ts`：`serializes concurrent createTask calls for the same canonical URL into one task` | 通过 |
| 6. 批量结果与部分失败 | `renderer-task-panel.test.ts`：`keeps failed parts selected after partial failure and retries only them with text-only results`、`shows a whole batch failure in the error region and keeps selection for retry`、`shows root recovery when any batch item fails with ROOT_UNAVAILABLE`；`task-orchestration.test.ts`：`isolates per-part failures, preserves created tasks and retries only failed parts`、`marks remaining parts ROOT_UNAVAILABLE when the root is lost midway and keeps earlier successes`；`task-detail-parts-flow.test.ts` P3 单项失败归一与重试复用 P2 | 通过 |
| 7. 交互状态 | `renderer-task-panel.test.ts`：`keeps batch button disabled when there are no creatable parts`、`keeps selections while submitting across polling rebuilds without pruning`、`removes a selected part from selection when a list refresh makes it existing outside submission`、`clears selection and results on task switch and isolates a late batch success`、`ignores a late batch failure after switching tasks`；`ipc-security.test.ts`：`guards tasks:createParts by origin and arguments and returns ordered per-part summaries`（参数边界、origin 校验、settings 失败消息） | 通过 |
| 8. 边界与安全 | `bili-metadata-client.test.ts`：`keeps the client source free of cookie access and auth headers` 与无 Cookie 请求头断言；`bili-link-client.test.ts` 重定向/短链请求无 Cookie 断言；`task-detail-parts-flow.test.ts` 断言元数据请求不含 `cookie`/`ugc_season`；`external-boundary.test.ts` 源码边界检查；`ipc-security.test.ts` 固定通道白名单与无通用 invoke；渲染测试 HTML 纯文本结果用例；`out/video2knowledge-win32-x64/resources/app.asar` 扫描 `secret-cookie` 0 匹配；未新增批量重试/取消/删除操作 | 通过 |
| 9. 兼容与旧数据 | `task-schema.test.ts` `schemaVersion:1`/未知字段/`pages` 深拷贝用例；`task-store.test.ts` 既有读写与并发/清理用例；`task-orchestration.test.ts` `does not backfill source.title or source.videoTitle from multi-part metadata`、`clones pages when writing success metadata and when preserving them on failure`；`task-detail-parts-flow.test.ts` 旧任务无 `pages` 可读取并补取；`task-recovery-flow.test.ts`/`task-management-flow.test.ts`/`local-scaffold-flow.test.ts` 31 通过；旧任务不迁移 | 通过 |
| 10. 规格与文档一致 | 阶段 6 已同步正式规格 `.viberigor/specs/local-task-workspace/spec.md`（新增 2 条、整块替换 6 条）与 `.viberigor/specs/bilibili-video-metadata/spec.md`（整块替换 3 条）；回写 `prd.md`（R2/R14、MVP、不做什么、关键界面/流程/状态与风险）、`architecture.md`（模块、数据流、`task.json`/`TaskSummary`、IPC `tasks:createParts` 与错误码、匿名元数据 `pages`、测试策略、兼容约束）、`rules/project.md`（元数据 `pages`/缓存、创建 IPC 与错误码、复用不写盘不入队、创建串行化与瞬态 rename 重试）、`domain-model.md`（详情分 P 列表、批量创建分 P 任务）、`roadmap.md`（未纳入首版措辞）、`README.md`（功能列表）；见「阶段 6 验证」 | 通过 |
| 11. 质量与回归 | 任务 1.1–4.1 均有实现前失败、实现后通过记录；`c93c46b`：`npm run lint` 退出 0、`npm run typecheck` 退出 0、全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 50 文件 809 通过/3 跳过/0 失败、`npm run make` 退出 0；独立审查第 1/2 轮 0 CRITICAL/0 WARNING，SUGGESTION 均已处理；见「回归验证」「审查」「阶段 5 验证」 | 通过 |

## 未覆盖的范围

- 真实浏览器/桌面 GUI 与真实 B 站账号联调：当前环境无浏览器自动化或桌面 GUI 工具，且不应访问真实 Cookie/账号；由用户在本地按「QA」人工复核步骤补测（可观察分 P 列表、失败重试、打开/创建/批量与队列行为）。
- 非 Windows 平台的瞬态 rename 重试行为：`7c45c55` 针对 Windows `EPERM/EBUSY/EACCES` 锁竞争修复，并在当前 Windows 环境通过 mock 用例、定向连跑 30 次 0 失败与最终全量回归；未在 Linux/macOS 文件系统上实测。
- 存量问题 `TaskStore.createTask` `EEXIST` 分支二次 `mkdir` 异常逃出（审查 #3）：不在本任务范围，待用户决定是否记为范围外问题或另开任务。
- 范围外问题 `I-003`：仍待用户决定提交/暂缓/放弃，未提交到问题跟踪系统。
- 推送、PR、合并、发布与发布后验证：需用户当次明确同意，本阶段未执行。

## 交付

变更说明：在任务详情「视频信息」卡新增多 P 分 P 列表，支持打开已有分 P 任务、创建单个缺失分 P、勾选多个缺失分 P 批量创建并自动进入现有单通道队列；分 P 数据复用匿名 `view` 接口并缓存到任务记录 `metadata.pages`，缺失时自动补取、失败可重试且不阻塞七阶段流程；新增固定 IPC `tasks:createParts` 与 preload 窄方法；任务创建串行化、写盘失败清理新建目录、复用已有任务不重复入队/不改写记录、`TaskStore.writeTask` 对 Windows 瞬态 rename 锁有限重试；保持 `schemaVersion: 1`、旧任务不迁移与既有新建任务表单单选行为。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已完成（阶段 6） | `.viberigor/specs/local-task-workspace/spec.md`（新增 `Task detail lists video parts and opens or creates part tasks`、`Batch creation from task detail creates missing part tasks`，修改 6 条）与 `.viberigor/specs/bilibili-video-metadata/spec.md`（修改 3 条）；PRD/架构/项目规则/领域模型/roadmap/README 同步见验收条件 10 |
| PR | 未创建 | 需用户明确同意；当前在 `main` 分支 |
| 合并 | 未执行 | 未推送 |
| 发布 | 未执行 | — |
| 发布后验证 | 未执行 | — |

本任务记下的范围外问题：无新增（`I-003` 为既有待用户决定条目；审查 #3 存量待用户决定是否记为范围外问题）。

## 阶段 5 验证

1. **规格一致性检查**：第 1 轮于 `24c29c7..17536db` 完成，任务 8/8、需求 11/11、场景 53/53、设计决定 6/6、规格外行为 0，0 CRITICAL / 0 WARNING / 0 SUGGESTION（见本文件「规格一致性」）。
2. **独立代码审查**：第 1 轮（`24c29c7..17536db`）0 CRITICAL / 0 WARNING / 4 SUGGESTION；第 2 轮（`17536db..d9bf8f0`）0 CRITICAL / 0 WARNING / 2 SUGGESTION，并确认第 1 轮 #1/#2/#4 已关闭、#3 为存量不阻塞验收；本轮 #1 已由 `c93c46b` 修复，#2 由本文件补齐记录关闭；第 3 轮复查（`d9bf8f0..7556715`）0 CRITICAL / 0 WARNING / 0 SUGGESTION，确认第 2 轮 2 条已关闭且无新问题；处理记录见「审查」表，阶段 5 审查门禁通过。
3. **`075e00e` 兼容性修正**：阶段 5 首次全量回归中 `tests/integration/task-recovery-flow.test.ts` 的删除视频拒绝用例失败，原因是用例以 `BV12345678901` 为已有任务基座并依赖「复用仍启动链」，与 D4「复用不启动链」冲突；将基座改为 `BV12345678902` 后定向 21 通过并随全量回归通过。
4. **`7c45c55` 瞬态 rename 锁修复**：阶段 5 第 3 次全量运行中 `task-orchestration.test.ts` 的 `keeps concurrent single and batch submissions for the same parts idempotent` 偶发失败（`expect(envJobs).toHaveLength(2)` 实际 1）；内存 trace 定位到并发 `createTask` 的 `listTasks` 读取 `task.json` 与 `markRunning` 的 `updateTask` 原子 `fs.rename` 重叠，Windows 抛 `EPERM: operation not permitted, rename '...task.json.<uuid>.tmp' -> '...task.json'`，`runFrom().catch` 吞错导致队列链停止。修复：`TaskStore.writeTask` 对 `EPERM/EBUSY/EACCES` 按 `[10,25,50,100]` ms 有限重试，最终失败清理临时文件并重抛，无 `code` 错误立即失败；新增 `retries a transient Windows rename lock before writing task.json`（mock 前两次 `EPERM`，断言 `rename` 3 次且 stage 状态写入成功）。验证：`task-store.test.ts` 25 通过；`task-orchestration.test.ts -t "keeps concurrent single and batch submissions"` 连续 30 次 `FAILS=0`；`npm run lint`、`npm run typecheck` 退出 0；不改变对外返回契约，无需新增规格变更。
5. **`378d2c4` 审查修复**：复用共享批量结果类型并拒绝 `durationSeconds <= 0`；新增零时长过滤用例先失败（保留 0 时长 P1）后通过（1 passed / 95 skipped）；渲染测试 2 文件 142 通过。
6. **`c93c46b` 审查修复**：`tasks:createParts` 的 settings 失败返回补齐 `message`；`ipc-security.test.ts` 与 `task-detail-parts-flow.test.ts` 2 文件 24 通过；`npm run lint`、`npm run typecheck` 退出 0。
7. **最终回归（`c93c46b`）**：`npm test -- --maxWorkers=1 --testTimeout=30000` 50 文件 809 通过 / 3 跳过 / 0 失败（90.86s）；定向集成 6 文件 179 通过；兼容性 4 文件 31 通过；安全/锁 3 文件 48 通过；`npm run lint`、`npm run typecheck`、`npm run make`、`manifest.mjs verify`、提交信息检查（`24c29c7..c93c46b`）均退出 0。此前 `d9bf8f0` 全量曾出现 1 次 `task-lock` 已知计时敏感失败（`expected 'corrupt' to be 'occupied'`），定向重跑 14 通过，最终全量通过。

## 阶段 6 验证

1. **正式规格同步**：`vr-spec-sync` 已将变更规格合并到 `.viberigor/specs/local-task-workspace/spec.md`（新增 2 条、整块替换 6 条）与 `.viberigor/specs/bilibili-video-metadata/spec.md`（整块替换 3 条）；自检确认无 delta 标题、16+4 条需求无重复、SHALL/MUST 与场景结构完整、变更块与正式规格一致、未触及需求块字节不变、无缺失场景。
2. **项目文档回写**：`prd.md`（R2/R14、MVP、不做什么、关键界面/流程/状态、风险与假设）、`architecture.md`（模块职责与对外提供、数据流、`task.json`/`TaskSummary` 数据格式、`tasks:createParts` 与错误码、匿名元数据 `pages` 校验与缓存、测试策略、兼容约束、瞬态 rename 重试）、`rules/project.md`（元数据 `pages`/缓存与合并顺序、创建 IPC/错误码/逐项结果、复用不写盘不入队、创建串行化/写失败清理/瞬态 rename 重试）、`domain-model.md`（详情分 P 列表、批量创建分 P 任务）、`roadmap.md`（未纳入首版措辞）、`README.md`（功能列表）均已同步。
3. **校验与提交**：阶段 6 提交 `cc3ee11`（`docs: 同步任务详情分 P 批量创建规格与文档`，10 文件）；`manifest.mjs verify` 13/13 `ok`（重记规则与架构两项哈希）；`D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 24c29c7..cc3ee11` 退出 0。阶段 6 仅改文档，未改代码，沿用 `c93c46b` 全量回归结果。

## 阶段 7 验证

1. **经验记录**：`knowledge.md` 已写（共用 `view` 分 P 解析与 `metadata.pages`、详情自动补取与同任务刷新合并、`tasks:createParts` 幂等批量、`TaskStore.createTask` 串行与写失败清理、Windows 瞬态 rename 重试与队列链吞错根因、渲染层状态隔离）。
2. **归档**：需求目录已 `git mv` 至 `.viberigor/changes/archive/2026-12-29-task-detail-part-batch/`（含 `knowledge.md`）；正式规格与文档同步在 `cc3ee11` 已完成，无未合并规格。
3. **基线刷新**：`.viberigor/artifacts/project/context/baseline.md` 基于 `cc3ee11`（业务代码与 `c93c46b` 一致）刷新：`npm test -- --maxWorkers=1 --testTimeout=30000` 50 文件全部通过、812 项 809 通过/3 跳过/0 失败（86.28s；首次全量出现 1 次已知 `task-lock` 偶发失败，定向 14 通过后第二次全量通过）；`npm run lint`、`npm run typecheck`、`npm run make` 均退出 0；已知失败、安全边界、性能与覆盖缺口已更新。
