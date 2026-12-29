# Tasks

任务起点（阶段 4 开始前 HEAD）：阶段 1–3 提案、设计、规格与任务清单提交（`be7f4ca`/`17e3736` 及阶段 3 提交）。

## 1. shared / external / worker 数据契约（检查点 1）

- [x] 1.1 统一匿名 view 分 P 解析并让元数据抓取输出 `pages`
  - Files: `src/external/bilibili-view-parts.ts`（新增）、`src/external/bili-link-client.ts`、`src/external/bili-metadata-client.ts`、`src/shared/download-contracts.ts`、`src/shared/task-schema.ts`、`src/worker/stage-worker.ts`、`tests/unit/bili-link-client.test.ts`、`tests/unit/bili-metadata-client.test.ts`、`tests/unit/stage-worker.test.ts`、`tests/unit/download-contracts.test.ts`、`tests/unit/task-schema.test.ts`、`tests/integration/task-orchestration.test.ts`（`metadataPayload`/`metadataDone` 夹具）、`tests/integration/task-management-flow.test.ts`（元数据夹具）、`.viberigor/changes/task-detail-part-batch/verification.md`
  - Steps: 先写失败测试：匿名 view 分 P 解析按现有预查规则校验 `bvid`/`pages`/`cid`/`page`/时长、空白 `part` 回退视频标题、排序且忽略 `ugc_season`；`BiliMetadataPayload` 成功含 `pages`；`bvid` 不一致、缺/空 `pages`、重复或非法 `page`/`cid`/时长映射 `METADATA_FETCH_FAILED`；缺 `tid_v2`/统计/owner/desc/pubdate 或 `duration:0` 但 `pages` 有效时仍按既有宽容规则返回 `未分类`/`null`/默认且含 `pages`；无 Cookie。抽取 `bilibili-view-parts.ts` 给 `parseVideoPayloadParts` 与元数据客户端共用，保留链接客户端现有错误码与单 P/多 P 行为；`TaskVideoMetadata.pages?` 与 `BiliMetadataPayload.pages` 必填、`cloneMetadata` 深拷贝 `pages`，并在 `task-schema.ts` 定义 `BatchCreatePartResult`/`BatchCreatePartsResult`；worker `fetch-metadata` 原样透传 `pages`，失败仍映射 `METADATA_FETCH_FAILED`；同步全部元数据/worker 夹具并补齐降级夹具的 `bvid` 与有效页时长。记录定向测试与 `npm run typecheck` 结果到 `verification.md`。
  - Verify: `npm test -- --run tests/unit/bili-link-client.test.ts tests/unit/bili-metadata-client.test.ts tests/unit/stage-worker.test.ts tests/unit/download-contracts.test.ts tests/unit/task-schema.test.ts` 通过；`npm run typecheck` 通过；`git status` 仅包含本任务预期改动并提交（检查点 1 恢复点）。

## 2. store / main / IPC / preload（检查点 2）

- [x] 2.1 TaskStore 创建串行化与失败清理
  - Files: `src/pipeline/task-store.ts`、`tests/integration/task-store.test.ts`、`.viberigor/changes/task-detail-part-batch/verification.md`
  - Steps: 先写失败测试：同一规范 URL 的多个并发 `createTask` 只产生一个任务目录和 `created:true`，其余返回同一任务 `created:false`，已有文件与 `source.input` 保持不变；不同 URL 并发仍各自成功；写 `task.json` 失败（用可注入写失败或 mock/权限制造成一次失败后恢复）返回失败、删除本次新建目录、`listTasks` 不出现 `skipped corrupt`，之后重试成功。实现实例级创建队列把查重→建目录→写盘串行，仅对本次新建目录在写失败时尽力清理，错误码保持 `ROOT_UNAVAILABLE`/`TASK_DIRECTORY_FAILED`，原有顺序创建行为不变。记录定向测试结果并提交（检查点 2 子恢复点）。
  - Verify: `npm test -- --run tests/integration/task-store.test.ts` 通过；`npm run typecheck` 通过。
  - Depends on: 1.1

- [x] 2.2 元数据 `pages` 校验/保留、单 P 标题回填与同任务刷新合并
  - Files: `src/main/task-orchestration.ts`、`tests/integration/task-orchestration.test.ts`、`.viberigor/changes/task-detail-part-batch/verification.md`
  - Steps: 先写失败测试：`isMetadataPayload` 拒绝缺/非法 `pages`，`buildSuccessMetadata` 写入克隆 `pages`，`buildFailedMetadata` 保留旧 `pages` 且首次失败省略；元数据成功只在 `pages.length===1` 且 `source.title` 空白时回填标题，多 P 补取不写 `source.title`，补取先于/晚于 `link` 均得到分 P 标题与父标题；同任务刷新在途时第二次 `refreshMetadata` 等待并复用同一 `OrchestrationResult`，不发送第二个 `fetch-metadata`；已有待执行后台项先移除并把手动项插到队首，有待执行手动项时挂接复用，失败后再次点击发起新请求，后台项已有 metadata 时提前返回最新任务。实现 `isMetadataPayload`/构建/克隆、标题规则、队列等待者结构与移除/合并顺序，并更新既有等待用例语义；记录定向测试结果并提交（检查点 2 子恢复点）。
  - Verify: `npm test -- --run tests/integration/task-orchestration.test.ts` 通过；`npm run typecheck` 通过。
  - Depends on: 1.1

- [x] 2.3 所有创建入口复用不排队不改写，短链显式 `p` 复用保持原记录
  - Files: `src/main/task-orchestration.ts`、`tests/integration/task-orchestration.test.ts`、`tests/integration/local-scaffold-flow.test.ts`、`tests/integration/task-recovery-flow.test.ts`（阶段 5 适配既有任务复用不启动链）、`.viberigor/changes/task-detail-part-batch/verification.md`
  - Steps: 先写失败测试：`createTaskFromTarget`（新表单表单/分 P 创建）与 `createLocalTask` 显式 `p`、短链显式 `p`、`createLocalTaskPart` 在 `created:false` 时返回已有任务但不调用 `startChainWhenIdle`；短链显式 `p` 复用时改用 `createTaskFromTarget(trimmed, normalized.value)` 语义，已有任务 `source.input`/`task.json` 字节不变、不写盘、不入队；新建时仍保存原始短链输入并启动链，非短链显式 `p` 新建仍按规范 URL 启动。更新既有期望复用入队的断言为新语义，记录定向与 `local-scaffold-flow` 结果并提交（检查点 2 子恢复点）。
  - Verify: `npm test -- --run tests/integration/task-orchestration.test.ts tests/integration/local-scaffold-flow.test.ts` 通过；`npm run typecheck` 通过。
  - Depends on: 2.1

- [x] 2.4 批量创建 `createLocalTaskParts` 与固定 `tasks:createParts` IPC/preload
  - Files: `src/main/task-orchestration.ts`、`src/main/ipc.ts`、`src/preload/index.ts`、`tests/integration/task-orchestration.test.ts`、`tests/integration/ipc-security.test.ts`、`tests/integration/task-management-flow.test.ts`（如需 IPC 流程夹具）、`.viberigor/changes/task-detail-part-batch/verification.md`
  - Steps: 先写失败测试：编排 `createLocalTaskParts(bvid, episodes)` 校验 BVID/非空/无重复正安全整数，开始前根目录不可用不创建任何任务；按升序逐项以规范 `?p=N` URL 调用 `createTask`，返回逐项 `created`/`reused`/`failed`、单项失败继续其余、成功任务只新建时入单通道队列且复用不入队；并发/重复提交同一分 P 幂等、已有任务文件不变；中途根目录不可用后续项返回 `ROOT_UNAVAILABLE` 且保留已成功任务。IPC 新增固定 `tasks:createParts`：受信 origin、参数校验（非字符串 BVID/非数组/空数组/非法或重复/越界项）、`settingsStore.load`、`ROOT_UNAVAILABLE`/`TASK_DIRECTORY_FAILED` 归一与逐项摘要转换；preload 新增窄方法 `createParts(bvid, episodeNumbers)`；更新 `ipc-security.test.ts` 的通道白名单与 preload 固定键列表，不暴露通用 invoke。记录定向测试与 `npm run typecheck` 结果并提交（检查点 2 完成恢复点）。
  - Verify: `npm test -- --run tests/integration/task-store.test.ts tests/integration/task-orchestration.test.ts tests/integration/task-management-flow.test.ts tests/integration/local-scaffold-flow.test.ts tests/integration/ipc-security.test.ts` 通过；`npm run typecheck` 通过。
  - Depends on: 2.1, 2.2, 2.3

## 3. renderer 详情分 P 区域与样式（检查点 3）

- [x] 3.1 详情分 P 自动补取状态机、列表展示与单建/打开已有
  - Files: `src/renderer/task-panel.ts`、`src/renderer/styles.css`、`tests/unit/renderer-task-panel.test.ts`、`.viberigor/changes/task-detail-part-batch/verification.md`
  - Steps: 先写失败测试：默认 `taskMetadata()` 夹具补单 P `pages` 以保持既有打开详情用例不触发自动补取，缺 `pages`/自动补取/异常用例显式配置 `refreshTaskMetadata` mock 并隔离既有按钮/错误区/请求次数断言；无有效 `pages` 且状态非 `failed` 时打开详情只发一次刷新并显示「正在获取分 P…」，轮询重建不重复请求，成功写有效 `pages` 显示列表，失败（落盘 `failed`、IPC/根目录错误、成功但无有效 `pages`）显示固定失败提示与「重试」，切任务/重建不自动重试，用户点重试/刷新信息回到 loading；多 P `metadata.pages` 排序、P 标题回退/纯文本/`title`、时长、当前/已有/可创建状态，单 P 与缺失隐藏操作区；已有分 P「打开任务」直接打开已有任务不调用创建；单行「创建任务」调用 `createPart(canonicalUrl, n)`，成功（含 `created:false`）打开任务，失败留在当前并在 `errorRegion` 显示错误、恢复控件，BVID 缺失/非法禁用并提示；实现按任务 `partFetch` 状态与自动尝试标记、轮询恢复、样式布局。记录定向测试结果并提交（检查点 3 子恢复点）。
  - Verify: `npm test -- --run tests/unit/renderer-task-panel.test.ts` 通过；`npm run lint`、`npm run typecheck` 通过。
  - Depends on: 2.2

- [x] 3.2 多选批量创建、逐项结果与轮询/切换隔离
  - Files: `src/renderer/task-panel.ts`、`src/renderer/styles.css`、`tests/unit/renderer-task-panel.test.ts`、`tests/unit/renderer-browser-panel.test.ts`（`createParts` 夹具）、`.viberigor/changes/task-detail-part-batch/verification.md`
  - Steps: 先写失败测试：`TaskApi.createParts` 类型与 mock；可创建行复选框、已选数量、批量按钮禁用规则（未选/无可用/提交中），提交显示「提交中…」并禁用复选框、单建、打开已有、重试与批量按钮；调用 `createParts(bvid, selected)`，逐项展示「已创建/已复用已有任务/创建失败: code message」，从选择移除 `created`/`reused`、保留 `failed` 供重试，成功后无条件 `refreshList()` 对账并刷新当前详情（新分 P 变已有任务），整批失败在 `errorRegion` 显示并保留选择/结果；提交期间轮询重建保留选择且不裁剪，非提交时变已有则移出；切换任务清空选择/结果，迟到成功仍刷新全局列表但不覆盖当前任务详情，迟到失败不影响当前；`ROOT_UNAVAILABLE` 使用根目录恢复入口；分 P 标题/结果含 HTML 时按纯文本渲染；完成窄侧栏限高滚动、标题省略/悬浮与操作区换行样式。记录定向测试、lint/typecheck 并提交（检查点 3 完成恢复点）。
  - Verify: `npm test -- --run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts` 通过；`npm run lint`、`npm run typecheck` 通过。
  - Depends on: 3.1, 2.4

## 4. 端到端集成检查

- [x] 4.1 详情分 P 获取与单建/批量创建端到端检查
  - Files: `tests/integration/task-detail-parts-flow.test.ts`（新增，按现有 IPC/编排测试夹具接线）、`.viberigor/changes/task-detail-part-batch/verification.md`
  - Steps: 编写端到端集成测试：通过真实 `TaskStore`、`TaskOrchestration` 与 `registerLocalIpc`（假 worker 返回带 `pages` 的元数据与 stage 事件）走通「打开旧任务缺 `pages` → `tasks:refreshMetadata` 统一缓存 → `tasks:createParts` 批量创建 P2/P3（含已有 P1 复用/单项失败后重试）→ 新任务进入现有单通道队列 → `tasks:get`/`listTasks` 显示已缓存的 `pages` 与标题语义」，并断言复用任务 `task.json` 不变、无重复目录、部分失败保留成功、无 `ugc_season`/Cookie。按任务检查参考临时把核心实现文件（`bilibili-view-parts.ts`、`bili-metadata-client.ts`、`task-orchestration.ts`、`ipc.ts`、`task-panel.ts`）恢复到任务起点提交版本，运行本测试确认至少关键断言失败后恢复文件；记录测试输出与失败证据到 `verification.md`。提交只含测试与记录。
  - Verify: `npm test -- --run tests/integration/task-detail-parts-flow.test.ts tests/integration/task-orchestration.test.ts tests/unit/renderer-task-panel.test.ts` 通过；临时回退核心实现后同一测试失败并已恢复；`git diff --check` 无问题。
  - Depends on: 1.1, 2.1, 2.2, 2.3, 2.4, 3.1, 3.2
