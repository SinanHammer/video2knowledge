# Tasks

任务起点（阶段 4 开始前 HEAD）：阶段 2/3 设计、规格与任务清单提交。

## 1. external / shared / worker 契约（检查点 1）

- [x] 1.1 本地输入分析函数区分显式/无显式 `p`
  - Files: `src/pipeline/canonical-url.ts`, `tests/unit/canonical-url.test.ts`
  - Steps: 先写覆盖 BV/完整 URL/短链、显式 `p`、`p=1`、重复/非法 `p` 与既有错误码不变的失败测试 → 实现纯本地 `analyzeVideoInput` 返回 `bvid`、`episodeNumber`、`episodeSpecified`（不改变 `canonicalizeVideoInput` 返回形状与行为）→ 运行定向测试
  - Verify: `npm test -- --run tests/unit/canonical-url.test.ts` 通过
- [ ] 1.2 共享契约新增分 P 选择、`videoTitle` 与预查作业类型
  - Files: `src/shared/task-contracts.ts`, `src/shared/task-schema.ts`, `src/shared/download-contracts.ts`, `src/shared/evidence-contracts.ts`
  - Steps: 新增 `VideoPartOption`/`MultiPartSelection`；`TaskRecord.source.videoTitle?`、`TaskSummary.videoTitle?` 与 `toTaskSummary` 非空透出；`CreateTaskResult` 待选择成功分支；`Bili23JobRequest` `probe-parts`（`bvid`/`short-link` 源）与 `Bili23JobOutcome` `probe-parts`/link `metadata.videoTitle`；`PackageSourceJson.videoTitle?`；保持 `schemaVersion:1` 与 `PACKAGE_RULES_VERSION='1.1.0'`
  - Verify: `npm run typecheck`（随后夹具同步见 1.4）
- [ ] 1.3 链接客户端实现严格全量分 P 预查与标题解析
  - Files: `src/external/bili-link-client.ts`, `src/worker/stage-worker.ts`, `tests/unit/bili-link-client.test.ts`, `tests/unit/stage-worker.test.ts`
  - Steps: 先写失败测试：匿名 `view` 校验 `code===0`/`data` 对象/`bvid` 严格一致/`title` 去空白非空/`pages` 非空对象数组/`page` 唯一正安全整数/`cid` 正安全整数/`duration` 回退有限正数/`part` 去空白空回退视频标题、排序、错误映射 `NETWORK_ERROR`/`LINK_PARSE_FAILED`、不重试、短链无 `p` 重定向带 `p` 走显式、无 `p` 返回列表/单 P、短链主机/5 跳/45 秒约束、`parseVideoLink` 多 P 取 `part.trim()`/单 P `data.title`/返回 `videoTitle`、`EPISODE_NOT_FOUND` 保持；实现 `parseVideoPayloadParts`、`inspectVideoParts`、`inspectShortLink`、`parseVideoLink` 标题规则；`stage-worker` 增加专用 `probe-parts` 分支与错误 catch（网络/代理→`NETWORK_ERROR`，其余→`LINK_PARSE_FAILED`，不落 `SUBTITLE_UNREADABLE`）及 link `metadata.videoTitle`
  - Verify: 定向 `bili-link-client`、`stage-worker` 测试通过
  - Depends on: 1.1, 1.2
- [ ] 1.4 worker 新作业超时与所有 link 夹具同步
  - Files: `src/main/stage-job-runner.ts`（如需类型/测试）、`tests/unit/stage-job-runner.test.ts`、所有含 `kind:'run-stage'`/link `metadata` 的测试夹具（如 `tests/unit/stage-worker.test.ts`、`tests/integration/task-orchestration.test.ts` 等）
  - Steps: 先加失败测试证明 `probe-parts` 60 秒超时返回 `WORKER_TIMEOUT` 且 fork/postMessage 失败返回 `WORKER_CRASHED`；同步所有 link outcome 夹具补 `videoTitle`；运行定向测试与类型检查
  - Verify: `tests/unit/stage-job-runner.test.ts` 通过；`npm run typecheck` 通过
  - Depends on: 1.2, 1.3
- [ ] 1.5 检查点 1 汇总证据
  - Files: `.viberigor/changes/bilibili-part-selection/verification.md`
  - Steps: 运行 `npm run typecheck` 与 external/worker/job-runner 定向测试，记录命令、通过数、预查请求/结果与标题规则样例；提交本组代码
  - Verify: 命令输出写入 `verification.md`，`git status` 仅包含本组预期改动并提交
  - Depends on: 1.1, 1.2, 1.3, 1.4

## 2. main / pipeline / 任务包与提示词（检查点 2）

- [ ] 2.1 TaskStore 只读根检查、带目标引用创建与 `videoTitle` 合并
  - Files: `src/pipeline/task-store.ts`, `tests/integration/task-store.test.ts`
  - Steps: 先写失败测试：只读根检查对可用根成功且不创建/修改任何文件、不可用根抛 `RootUnavailableError`；`createTask(input, now, target)` 以 target 作为规范引用/ID/去重键并写入原始 `input`，`created=false` 不写盘、不修改已有文件，不传 target 行为不变；`mergeConcurrentTaskFields` 磁盘非空 `source.title`/`source.videoTitle` 优先、缺失/空白可补写、不改写旧记录自动字段；实现
  - Verify: `tests/integration/task-store.test.ts` 定向通过
  - Depends on: 1.2
- [ ] 2.2 编排层预查、选中创建、link 写入与任务包校验兼容
  - Files: `src/main/task-orchestration.ts`, `tests/integration/task-orchestration.test.ts`, `tests/integration/local-scaffold-flow.test.ts`
  - Steps: 先写失败测试：无显式 `p` BV/完整 URL/短链预查（根不可用先返 `ROOT_UNAVAILABLE` 不发预查；失败无目录/记录/不重试；单 P 创建 `?p=1`；多 P 返回 `selection` 不建目录不启链；显式 `p` 不预查）；统一 `createTaskFromTarget` 使 `created=false` 不覆盖 `source.input`/`task.json`；`createLocalTaskPart(source, episodeNumber)` 非短链本地创建保留原输入、启动链，短链经 `probe-short-link(episodeSpecified:true)` 解析校验后创建、失败不落盘，非法 episode 拒绝，已有任务 `created=false` 不改文件；`probe-parts` outcome 二次校验（含 `videoTitle`、BVID 语法、`pages` 升序与字段）；`applyOutcomeSerial` 写 `title`/`videoTitle` 且旧任务重试保留已有非空标题；`verifyPackageIntegrity` 接受缺失/接受字符串/拒绝非字符串 `source.videoTitle`；根检查失败返回 `ROOT_UNAVAILABLE`；更新依赖旧“无 p 直建”的集成夹具
  - Verify: `task-orchestration`、`local-scaffold-flow` 定向测试通过
  - Depends on: 1.5, 2.1
- [ ] 2.3 IPC 与 preload 契约扩展
  - Files: `src/main/ipc.ts`, `src/preload/index.ts`, `src/renderer/task-panel.ts`（仅类型/API 声明如需）, `tests/integration/ipc-security.test.ts`
  - Steps: 先写失败测试：`tasks:create` 映射待选择 `{ ok:true, selection }` 与直接成功/失败；新增 `tasks:createPart(source, episodeNumber)` 校验 origin、source 字符串、episodeNumber 正安全整数、root guard 与 `ROOT_UNAVAILABLE`/`TASK_DIRECTORY_FAILED` 归一；preload 暴露 `createPart` 且不暴露远程页面；实现
  - Verify: `tests/integration/ipc-security.test.ts` 及 IPC 定向测试通过
  - Depends on: 2.2
- [ ] 2.4 任务包 `source.json` 与提示词父标题兼容
  - Files: `src/pipeline/evidence-package.ts`, `src/main/package-prompt.ts`, `tests/unit/evidence-package.test.ts`, `tests/unit/package-prompt.test.ts`, `tests/unit/task-prompt-coordinator.test.ts`
  - Steps: 先写失败测试：新任务有非空 `videoTitle` 时 `source.json` 写该字段、无字段/空白省略；`evidenceSha256` 不因 `videoTitle` 变化且 `PACKAGE_RULES_VERSION` 不变；旧包缺失字段校验/提示词逐字不变；提示词仅 `videoTitle` 去空白非空且不同于 `title` 时追加 `- 视频标题：...`，相同/空白不重复；实现
  - Verify: 上述定向测试通过
  - Depends on: 1.2, 2.2
- [ ] 2.5 检查点 2 汇总证据
  - Files: `.viberigor/changes/bilibili-part-selection/verification.md`
  - Steps: 运行 `npm run typecheck` 与编排/IPC/存储/任务包/提示词定向测试并记录输出与旧包兼容证据；提交本组代码
  - Verify: 命令输出写入 `verification.md`，定向测试与 typecheck 通过并提交
  - Depends on: 2.1, 2.2, 2.3, 2.4

## 3. renderer 交互与展示（检查点 3）

- [ ] 3.1 任务面板分 P 选择状态机与创建调用
  - Files: `src/renderer/task-panel.ts`, `tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败测试：提交后进入 probing 且禁用表单/按钮、无取消按钮；收到 selection 渲染内联面板（`part-selection`、按 `page` 升序 radio、`P<n>`、分 P 标题纯文本、时长、「已有任务」按当前 `tasks[].canonicalUrl` 精确匹配、不额外网络请求）；未选时「创建任务」禁用；选中后调用 `api.createPart(sourceSnapshot, episodeNumber)`、提交中禁用、失败显示 `${code}: ${message}` 并保留选择与快照可重试；`ROOT_UNAVAILABLE` 走 `showRootUnavailable` 并重置；selecting 取消不调用创建、隐藏面板恢复表单；`created=false` 成功时即使当前正打开其他任务也打开返回任务；`created=true` 才入列表/清输入；列表刷新更新已有标记且保留已选行与原输入快照；`TaskApi.createTask` 联合类型与 `createPart` 类型；实现
  - Verify: `renderer-task-panel` 定向测试通过
  - Depends on: 2.5
- [ ] 3.2 列表与详情父标题展示及样式
  - Files: `src/renderer/task-panel.ts`, `src/renderer/styles.css`, `tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败测试：多 P 任务列表主标签为 `source.title`、有不同非空 `videoTitle` 时显示 `task-item-video-title` 行；旧任务缺失 `videoTitle` 无新增行且展示不变；详情显示 `task-detail-video-title`（`视频：<videoTitle>`）仅当与任务标题不同；`summarySignature` 纳入 `videoTitle` 使轮询后详情刷新；纯文本渲染不解析 HTML；长标题/搜索/重命名/元数据/删除回归；实现与紧凑样式；支持键盘原生 radio
  - Verify: `renderer-task-panel` 全套与相关 renderer 测试通过
  - Depends on: 3.1
- [ ] 3.3 检查点 3 汇总证据
  - Files: `.viberigor/changes/bilibili-part-selection/verification.md`
  - Steps: 运行 renderer 全部定向测试与 `npm run typecheck`，记录输出并提交本组代码
  - Verify: 命令输出写入 `verification.md`，renderer 测试与 typecheck 通过并提交
  - Depends on: 3.1, 3.2
