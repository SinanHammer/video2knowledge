# Design

## Context

当前实现与约束：

- 主进程 `TaskOrchestration.createLocalTask` 对 BV 号/完整 URL 直接调用 `TaskStore.createTask(input)` 本地创建，只有 `b23.tv` 短链在创建前经 `runJob` 走 worker 作业 `probe-short-link`（`src/main/task-orchestration.ts:1045`、`src/external/bili-link-client.ts:208`）。主进程不直接访问 B 站网络，匿名 `view`/短链请求都在 stage worker 内通过 `BiliLinkClient` 发出（worker 作业默认 60 秒上限，短链内部 45 秒总 deadline、最多 5 跳、固定匿名头、15 秒单请求超时；`src/main/stage-job-runner.ts:33`、`src/external/bili-link-client.ts:22-32`）。
- `TaskStore.createTask` 只接收原始 URL，规范化后按 `canonicalUrl` 去重并创建目录/七阶段记录，`source.title` 初始为空；`link` 阶段成功后在 `applyOutcomeSerial` 写 `source.title/uploader/durationSeconds/bvid`（`src/pipeline/task-store.ts:261`、`src/main/task-orchestration.ts:2239`）。`parseVideoLink` 目前只按 `page === episodeNumber` 找目标页，返回视频级 `data.title`（`src/external/bili-link-client.ts:96-153`）。
- `TaskStore.updateTask` 整对象写回时以磁盘最新 `displayName`、`metadata` 和非空 `source.title` 为准（`src/pipeline/task-store.ts:38-63`）；后台元数据补全只在 `source.title` 为空时补标题（`src/main/task-orchestration.ts:976-981`）。
- 任务包 `source.json` 当前固定字段不含 `videoTitle`；`computeEvidenceFingerprint` 覆盖 `{rulesVersion, bvid, episodeNumber, title, uploader, durationSeconds, subtitlePath, subtitleType, language, cues, chunks}`，`PACKAGE_RULES_VERSION` 为 `1.1.0`；`verifyPackageIntegrity` 校验 `rulesVersion === PACKAGE_RULES_VERSION` 并重算指纹（`src/pipeline/evidence-package.ts:44`、`src/main/task-orchestration.ts:1707`）。`commitPackage` 在指纹相同且旧包校验通过时保留旧包并丢弃暂存包（`src/main/task-orchestration.ts:2461`）。页面提示词从磁盘 `package/source.json` 现读现拼 `summarizeSource`（`src/main/package-prompt.ts:45`）。
- 任务面板创建表单目前只有输入框和「创建任务」按钮，`TaskApi.createTask` 仅返回直接成功或错误，`renderTaskPanel` 的 `submit` 处理器直接处理成功/失败（`src/renderer/task-panel.ts:79-85`、`1981-2019`）；列表项/详情标题当前只显示 `displayName || title`（`src/renderer/task-panel.ts:217-286`、`1807`、`1208`）。

归档经验与本次规避：

- `2026-12-28-bili-link-view-parse/knowledge.md`：匿名 `view` 必须严格校验 `code/data/bvid/title/pages/cid/duration`，不得读 Cookie 或调用 `bili23`，短链跳转白名单与 deadline 不能放宽。本次预查复用同一 `BiliLinkClient` 和请求头，新增独立的严格全量 `pages` 解析，不复用宽松解析；短链无 `p` 时在同一重定向实现上分支，保持 45 秒 deadline、5 跳与主机限制。
- `2026-12-28-bili-link-subtitle-mismatch/knowledge.md`：身份不一致必须拒绝并稳定映射错误，失败不能留下部分产物。本次预查要求 `data.bvid` 与请求严格一致、每页 `page` 唯一、`cid` 正安全整数；任何预查或选分 P 创建失败都不创建/不部分写入任务目录或 `task.json`。
- `2026-12-27-task-title-and-worker-timeout/knowledge.md`：D1 的标题由 `link` 阶段异步回填，列表/详情依靠轮询刷新；新增 `source.videoTitle` 会走同一回填路径。本设计让 `summarySignature` 纳入 `videoTitle`，保证详情在标题字段到达后刷新；预查是新 worker 短作业，沿用默认 60 秒有界超时，不新增无界等待。
- `2026-12-27-task-management-metadata/knowledge.md`：异步元数据回填可能晚到，整对象写回会覆盖磁盘新字段。本次 `mergeConcurrentTaskFields` 对 `source.videoTitle` 采用“磁盘非空优先、否则保留新值”，晚到的元数据/阶段结果不能抹掉用户或 link 已写入的值；元数据补全不改 `videoTitle`。
- `2026-12-27-task-package-prompt-copy` / `2026-12-27-task-package-skill-prompt`：提示词从磁盘 `source.json` 现读现拼，规则版本变化会让旧包校验失败并要求手动重生成。本次不提升 `PACKAGE_RULES_VERSION`，不把 `videoTitle` 纳入 `evidenceSha256`；旧任务包校验与提示词行为不被破坏。

## Goals / Non-Goals

**Goals:**

- 无显式 `p` 的 BV/完整 URL/短链在创建任务前经 stage worker 匿名预查目标视频 `pages[]`；多 P 返回待选择列表且不落任何任务文件，单 P 直接按 `p=1` 创建，失败返回稳定错误且不落盘。
- 选中分 P 后通过独立、无状态的创建入口创建/复用任务，保留用户原始输入，服务端自行推导 BVID 与目标 `p`，不信任渲染层提供的标题或 BVID。
- 多 P 新任务的 `source.title` 取目标页 `page.part.trim()`（空回退 `data.title`），单 P 保持 `data.title`；新增可选 `source.videoTitle` 保存 `data.title`，新任务在 `link` 成功时写入，旧任务/旧任务包不迁移且保持可用。
- 任务面板提供内联单选分 P 列表、已有任务标记、加载/提交/失败/取消的确定状态，并展示分 P 标题与父视频标题；旧任务展示不变。
- 任务包 `source.json` 与页面提示词在存在有效父视频标题时补充 `source.videoTitle`，旧任务包/旧提示词兼容。

**Non-Goals:**

- 不展开 `ugc_season` 合集内的其他 BV，不提供多选、批量创建、队列或自动选择。
- 不迁移存量 `task.json`/旧任务包，不提升 `schemaVersion` 或 `PACKAGE_RULES_VERSION`，不修改已有任务现场目录（手动重试处于 `pending`/`failed`/`needs_user` 的旧任务 `link` 时按新规则写入 `source.videoTitle` 并只在磁盘 `source.title` 为空时写入解析标题，已有非空标题保留，这是既有显式动作）。
- 不改变显式 `p` 的 BV/完整 URL 本地不联网创建、短链显式 `p` 优先规则、规范 URL 格式与去重键、七阶段初始记录与各阶段既有错误码。
- 不新增自动网络重试、不新增第三方依赖，不改变 Cookie 信任边界与主进程不直接联网的架构边界。

## Impact Analysis

- **Direct changes**:
  - `src/pipeline/canonical-url.ts`：新增纯本地输入分析（返回 `bvid`、`episodeNumber`、`episodeSpecified` 与既有校验错误），`canonicalizeVideoInput` 保持现有返回形状与行为；供编排区分显式/无显式 `p`。
  - `src/external/bili-link-client.ts`：抽出严格的全量 `pages` 解析 `parseVideoPayloadParts`（校验见 Decisions D4），新增 `inspectVideoParts(bvid)` 与 `inspectShortLink(source)`（无显式 `p` 的短链重定向后：重定向带 `p` 视为显式并走现有目标页校验；否则全量分 P 预查）；`parseVideoLink` 目标页解析增加返回 `title`（按 D3 规则）与 `videoTitle`；现有 `probeShortLink` 显式路径保留。
  - `src/shared/task-contracts.ts`：新增 `VideoPartOption { episodeNumber; title; durationSeconds }` 与 `MultiPartSelection { bvid; videoTitle; pages: VideoPartOption[] }`；沿用 `CanonicalVideoReference`。
  - `src/shared/download-contracts.ts`：`Bili23JobRequest` 新增 `probe-parts`（`sourceType: 'bvid'` 带 `bvid`，或 `sourceType: 'short-link'` 带 `source`）；`Bili23JobOutcome` 新增对应结果 `{ kind:'probe-parts'; mode:'parts'|'single'|'explicit'; bvid; videoTitle?; pages?; episodeNumber? }`（`parts` 必带非空 `videoTitle` 与 `pages`，`single`/`explicit` 必带 `episodeNumber`；无未消费字段），以及 `run-stage`/link 的 `metadata.videoTitle`；错误仍取自现有 `DOWNLOAD_ERROR_TABLE`，不新增错误码。
  - `src/shared/task-schema.ts`：`TaskRecord.source.videoTitle?: string`、`TaskSummary.videoTitle?: string`（仅非空时由 `toTaskSummary` 透出）；`CreateTaskResult` 成功分支增加 `{ ok:true; selection: MultiPartSelection }`（与 `{ ok:true; created; task: TaskRecord }` 并列）；`schemaVersion` 仍为 `1`。
  - `src/shared/evidence-contracts.ts`：`PackageSourceJson.videoTitle?: string`。
  - `src/worker/stage-worker.ts`：分发 `probe-parts` 并使用专用 catch（`BiliLoginError` 网络/代理类映射 `NETWORK_ERROR`，其余 `BiliLoginError`/解析/意外异常映射 `LINK_PARSE_FAILED`，不得落入通用 catch 发 `SUBTITLE_UNREADABLE`）；`StageWorkerClient` 增加 `inspectVideoParts`/`inspectShortLink`；link 阶段 outcome 的 `metadata` 增加 `videoTitle`。
  - `src/pipeline/task-store.ts`：`createTask(input, now?, target?: CanonicalVideoReference)` 允许调用方传入已验证的目标规范引用，同时把原始 `input` 写入 `source.input`，按目标 `canonicalUrl` 去重（不传 `target` 时行为不变）；`mergeConcurrentTaskFields` 增加 `source.videoTitle` 合并规则（D5）；新增只读根可用性检查方法（解析任务根并尝试 `readdir`，失败抛 `RootUnavailableError`，不创建任何目录/文件）供预查前调用。
  - `src/main/task-orchestration.ts`：`createLocalTask` 增加无显式 `p` 预查分支与根目录可用性前置检查；新增 `createLocalTaskPart(input, episodeNumber)`；校验 `probe-parts` outcome 形状；link outcome 写入 `source.title` 与 `source.videoTitle`；元数据补全/重命名不改 `videoTitle`；`verifyPackageIntegrity` 接受可选 `source.videoTitle` 并保持指纹重算口径。
  - `src/main/ipc.ts`、`src/preload/index.ts`：`tasks:create` 成功结果增加待选择分支（映射为 `TaskSummary` 或 `MultiPartSelection`）；新增固定通道 `tasks:createPart(source, episodeNumber)`；沿用 `trusted` origin 校验、root guard 与设置装载顺序。
  - `src/pipeline/evidence-package.ts`、`src/main/package-prompt.ts`：`buildPackage` 在 `task.source.videoTitle` 非空时写入 `source.json.videoTitle`；`summarizeSource` 在 `videoTitle` 非空且不同于 `title` 时增加父视频标题行。
  - `src/renderer/task-panel.ts`、`src/renderer/styles.css`：表单提交处理、内联分 P 选择面板、状态与错误展示、`createPart` 调用；列表项与详情增加父视频标题展示；`TaskApi.createTask` 返回联合类型增加 `{ ok:true; selection: MultiPartSelection }`，新增 `TaskApi.createPart(source, episodeNumber)`；`TaskSummary`/`TaskDetail` 类型更新。
  - 测试：`tests/unit/bili-link-client.test.ts`、`stage-worker.test.ts`、`stage-job-runner.test.ts`、`renderer-task-panel.test.ts`、`package-prompt.test.ts`、`evidence-package.test.ts`、`task-prompt-coordinator.test.ts`、`tests/integration/task-orchestration.test.ts`、`task-store.test.ts`、`local-scaffold-flow.test.ts`、`ipc-security.test.ts`、`task-management-flow.test.ts`、`external-boundary.test.ts` 及既有用例中依赖“无 p BV 直接创建”的夹具。
  - 文档与规格（阶段 6）：`local-task-workspace`、`bili23-download`、`subtitle-evidence-package`、`task-title-and-worker-timeout`、`browser-workspace`（页面提示词要求中的视频元信息摘要）正式规格；PRD R1/R2 与 MVP 范围；`architecture.md`、`rules/project.md`、`domain-model.md`。
- **Upstream / downstream and interfaces**:
  - `tasks:create(source: string)`：直接成功 `{ ok:true, created, task: TaskSummary }` 与失败 `{ ok:false, code, message? }` 形状不变；仅新增 `{ ok:true, selection: MultiPartSelection }` 待选择分支。现有调用方按 `'selection' in result` / `'task' in result` 判别。
  - 新 IPC `tasks:createPart(source: string, episodeNumber: number)`：返回与 `tasks:create` 直接成功/失败相同形状，不返回待选择分支；`source` 保持原始输入，`episodeNumber` 为大于 0 的安全整数（否则 `INVALID_EPISODE`），主进程在服务端重新解析 `source` 得到 BVID（短链经既有 `probe-short-link` 校验并解析）。
  - `TaskRecord.source.videoTitle`、`TaskSummary.videoTitle`、`TaskDetail.source.videoTitle` 均为可选；旧数据缺失时读取路径与展示路径不报错。
  - Worker 作业 `probe-parts` 为内部契约；`Bili23JobOutcome` link 的 `metadata.videoTitle` 为必填字符串（阶段 4 同步所有夹具）。
  - `package/source.json` 增加可选 `videoTitle`；`evidenceSha256` 输入集合与 `PACKAGE_RULES_VERSION` 不变；旧 `source.json` 与旧 `evidence.json` 继续通过 `verifyPackageIntegrity` 与 `loadPackagePrompt`。
  - 规范 URL 格式、`dedupeKey`、任务目录结构与错误码表不变。
- **Existing data and state**:
  - 存量 `task.json` 不自动改写；旧任务缺 `source.videoTitle` 时列表/详情/提示词回退只用 `source.title`（不多显示一行），任务包沿用旧 `source.json`。用户手动重试旧任务处于 `pending`/`failed`/`needs_user` 的 `link` 时，`applyOutcomeSerial` 传入 `source.title` 与 `source.videoTitle`，但 `mergeConcurrentTaskFields` 保持磁盘已有非空 `source.title` 优先：已有非空标题不被改写（成功状态的 `link` 也不可重试），缺失的 `source.videoTitle` 按新规则补写；旧任务多 P 标题语义不会被重试 `link` 追溯改写。
  - 存量旧任务包 `source.json` 无 `videoTitle`，校验接受缺失；`evidenceSha256` 不含 `videoTitle`，不会因补齐字段而改变指纹或强制归档旧最终笔记；`commitPackage` 在指纹相同且旧包有效时仍保留旧包，不强制重写。
  - 新建任务的目录/初始 `task.json` 结构与 `schemaVersion:1` 不变；多 P 新任务 `source.title` 语义由视频标题变为分 P 标题（已确认的预期变化），单 P 任务不变。
  - 不复用/不修改已有任务现场目录：`tasks:createPart` 命中已存在 `canonicalUrl` 时返回 `created:false`，新流程不调用 `updateTask` 改写 `source.input` 或其他字段，仅打开已有任务。

## Decisions

### D1 预查经 stage worker 作业 `probe-parts`，由服务端维护严格解析

- 选择：在共享 worker 契约新增作业种类 `probe-parts`；主进程只做本地输入分类、根目录可用性检查和作业调用，`BiliLinkClient` 在 worker 内执行网络请求与解析。BV/完整 URL 无显式 `p` 走 `{ sourceType:'bvid', bvid }`；无显式 `p` 的短链走 `{ sourceType:'short-link', source }`，在 worker 内完成重定向与预查。
- 放弃“主进程直接 HTTP”：违反主进程不直接访问 B 站网络与 `external-boundary` 约束，也会把 Cookie/代理能力带进 main。
- 放弃“复用 `probe-short-link` 返回列表”：该作业的现有契约是短链显式/默认目标页校验并返回 `{bvid, episodeNumber}`；把“待选择列表”混入同一结果会让既有短链显式路径和错误语义分叉。新作业独立，显式 `p` 短链仍走 `probe-short-link`、BV/URL 显式 `p` 仍本地创建不联网。
- 放弃“渲染进程直接 fetch”：会绕过应用代理/超时/匿名头约束，且引入 CSP/来源与凭据暴露问题。
- 作业上限沿用 `stage-job-runner` 默认 60 秒（`probe-parts` 不是 `material`），worker 内 `inspectShortLink` 继续使用既有 45 秒总 deadline、最多 5 跳、只允许 `b23.tv` 与受支持 Bilibili HTTPS 主机、拒绝 userinfo/非 443 端口，`view` 单请求不超过 15 秒且不超过剩余 deadline；作业失败/超时沿用 `WORKER_CRASHED`/`WORKER_TIMEOUT`。
- 主进程收到事件后再次校验 outcome 形状（`bvid` 满足 `^BV[0-9A-Za-z]+$`；BV 请求时还必须等于请求 `bvid`，短链请求时按该语法校验；`mode:'parts'` 时 `videoTitle` 为去空白非空字符串、`pages` 为非空升序数组且 `episodeNumber` 为正整数、`title` 为非空字符串、`durationSeconds` 为有限正数；`mode:'explicit'`/`single` 的 `episodeNumber` 为正整数）；不合规 outcome 按 `LINK_PARSE_FAILED` 处理，不创建任务。`runJob` 抛错沿用现有写法映射 `WORKER_CRASHED`。未消费的 `uploader` 字段不放入 `probe-parts` outcome（评审 Q9 采纳清理）。

### D2 无状态二次 IPC `tasks:createPart` 完成选中创建，不保存服务端待选状态

- 选择：`tasks:create` 多 P 时只返回 `{ ok:true, selection: { bvid, videoTitle, pages } }`（不创建目录/记录/不启动链）。用户选中后调用新 IPC `tasks:createPart(source, episodeNumber)`；服务端校验参数后重新从 `source` 推导 BVID：
  - 非短链：用 `analyzeVideoInput(source)` 校验并取 `bvid`，构造规范 URL `https://www.bilibili.com/video/<BVID>?p=<episodeNumber>` 并再次经 `canonicalizeVideoInput` 验证，以原始 `source` 作为 `source.input` 调用 `TaskStore.createTask(source, now, target)`；不预先联网校验目标页，目标页不存在由随后的 `link` 阶段按现有路径报 `EPISODE_NOT_FOUND`。
  - 短链：复用现有 `probe-short-link` 作业（`episodeSpecified: true`、`episodeNumber` 为所选值）解析 BVID 并验证目标页存在（保持现有短链显式分 P 的 `EPISODE_NOT_FOUND`/错误映射），成功后再以原始输入创建/复用任务并启动自动链。
  - 去重与写入：所有新创建入口统一走内部助手 `createTaskFromTarget(input, target, now)`（单 P 预查、短链重定向显式 `p`、`tasks:createPart` 选中创建；显式 `p` 的非短链本地输入仍由 `parse target === canonicalizeVideoInput(input)` 直接走原 `createTask(input)`）。该助手调用 `TaskStore.createTask(input, now, target)`：`created=false` 时直接返回已有任务，不写 `task.json`、不改 `source.input`（短链预查直建与选中创建都**不再**沿用原短链分支“无条件覆盖 input 并 `updateTask`”的写入）；`created=true` 时一次性写入原始 `source.input` 与目标规范引用，避免二次写回竞态。`createTask` 传 `target` 时以 `target` 作为 `dedupeKey`/`canonicalUrl`/`bvid`/`episodeNumber`/任务 ID 的来源，同时仍校验 `canonicalizeVideoInput(input)` 成功（BV/完整 URL 成立；短链输入由调用方在解析后走 `createTask` 的 target 分支，不对短链原始输入做 `canonicalizeVideoInput`，以保留 `source.input` 原文）。`created=false` 时与现有直接创建一样调用 `startChainWhenIdle`（已在运行/已完成的任务不产生额外写入），满足已有任务可直接打开。原有显式 `p` 短链直建路径的 `created=false` 覆盖输入行为属于既有行为，本次新分支不扩散到新路径。
- 放弃“主进程保存待选 token/列表并校验选中项”：需要处理 token 失效、并发表单、重启/刷新丢失、渲染层重置等状态机；无状态方案下渲染层只能提交 episodNumber，BVID/标题/目标页仍由服务端重新推导与校验，伪造 `episodeNumber` 只会得到正常任务或 link 阶段 `EPISODE_NOT_FOUND`，不产生越权路径/目录。
- 放弃“扩展 `tasks:create` 接收对象 payload”：现有 IPC 对非字符串返回 `INVALID_SOURCE`，多个测试与安全约束依赖该形状；新增独立固定通道更清晰，也不改变原通道参数契约。
- 预查前先确认任务根可用：`createLocalTask` 在无显式 `p` 分支调用 `TaskStore` 新增的只读根可用性检查方法（解析任务根并尝试 `readdir`，失败抛 `RootUnavailableError`，不创建目录或文件）；不可用直接返回 `ROOT_UNAVAILABLE`，不发预查请求、不显示列表，保持既有“根目录不可用时 `tasks:create` 返回 ROOT_UNAVAILABLE”场景。`tasks:createPart` 沿用同一检查与 IPC `withRootGuard`。显式 `p` 路径保持 `createTask` 内部现有检查顺序。

### D3 标题语义与 `source.videoTitle` 由 `link` 阶段统一写入

- `BiliLinkClient.parseVideoLink` 的返回增加 `videoTitle = data.title`；任务标题 `title` 规则：
  - `data.pages.length > 1`：目标页 `part` 为字符串时取 `part.trim()`，空串回落 `data.title`；`part` 缺失/非字符串回落 `data.title`。
  - `data.pages.length === 1`：保持 `title = data.title`（即使该页有 `part`）。
- Worker link outcome `metadata` 增加必填 `videoTitle: data.title`，`title` 为上述任务标题；`applyOutcomeSerial` 在 link 成功分支一次性写入 `source.title`、`source.videoTitle`、`uploader`、`durationSeconds`、`bvid`，随后 `updateTask` 按 D5 合并：磁盘已有非空 `source.title` 保留（旧任务重试不追溯改写标题），`source.videoTitle` 在磁盘为空时写入新值。失败分支不写任何标题字段。
- 预查不落盘任何元数据：列表展示直接使用预查返回的 `videoTitle` 与每页解析后的标题/时长；选中创建后任务初始 `source.title` 仍为空，由随后运行/重试的 `link` 阶段权威写入。放弃“创建时用预查标题预填”的选项，原因是显式 `p` 本地创建没有预查数据、两条路径会不一致，且预查与 link 之间标题可能变化；单 P 无 `p` 路径因此多一次 `view` 请求，属于已确认的“先查分 P”代价。
- `source.videoTitle` 为可选存储字段：只有非空时才写入 `task.json`，旧任务缺失时不补写；`toTaskSummary` 仅在 `source.videoTitle` 非空字符串时透出 `videoTitle`。
- 后台元数据补全保持既有“仅空 `source.title` 补写”逻辑，不写 `source.videoTitle`；重命名只改 `displayName`；二者都不改分 P 标题语义。

### D4 预查严格校验、列表字段与错误映射

- `inspectVideoParts` / `inspectShortLink`（无显式 `p` 分支）调用一次匿名 `GET https://api.bilibili.com/x/web-interface/view?bvid=<BVID>`（固定 `User-Agent`/`Referer`/`Accept`，不读/不发 Cookie，沿用既有 HTTP 客户端、代理与 15 秒超时，不调用 `bili23`）。响应校验：
  1. `body` 为对象且 `code === 0`；
  2. `data` 为对象；`data.bvid === 请求 BVID`；
  3. `data.title` 为字符串且 `trim()` 非空；
  4. `data.pages` 为非空数组且每个元素为对象；
  5. 对每一页：`page` 为安全正整数且在所有页中唯一；`cid` 为安全正整数；`duration` 优先取 `page.duration`，仅当其为 `undefined`/`null` 时回退 `data.duration`，最终必须为有限正数；`part` 按 D3 规则解析为列表标题（字符串 trim 后非空，否则 `data.title`）；
  6. 列表按 `page` 升序返回 `{ episodeNumber: page, title, durationSeconds }`；`pages.length === 1` 返回单 P 模式，`> 1` 返回列表模式。
  - 任一校验失败返回 `LINK_PARSE_FAILED`；抓取本身的网络/超时/代理错误（`BiliLoginError` 中网络/代理类）返回 `NETWORK_ERROR`，其他错误返回 `LINK_PARSE_FAILED`；不自动重试、不写部分元数据、不创建任务。worker 的 `probe-parts` 专用 catch 保证即使解析/客户端抛出意外异常也只产出 `NETWORK_ERROR` 或 `LINK_PARSE_FAILED`，不会落回通用 `SUBTITLE_UNREADABLE`。
  - 短链重定向后的 URL 带显式 `p`：在 deadline 内用现有目标页 `requestView` 校验并返回 `mode:'explicit'` + `bvid` + `episodeNumber`；目标页不存在仍返回现有 `EPISODE_NOT_FOUND`，不展示列表。短链自身带显式 `p` 继续走现有 `probe-short-link` 作业，行为不变。
  - 短链重定向链校验、错误映射与 `p` 参数解析复用现有实现抽出后的公共重定向步骤，不改变任何既有短链规则。
- `parseVideoLink`（link 阶段）沿用现有目标页校验范围（不收紧为全量页校验），只新增标题解析与 `videoTitle`；保留 `EPISODE_NOT_FOUND`、`LINK_PARSE_FAILED`、`NETWORK_ERROR` 映射。

### D5 存储合并与旧数据兼容

- `TaskRecord.source` 增加可选 `videoTitle?: string`；`source.json` 增加可选 `videoTitle?: string`。
- `TaskStore.mergeConcurrentTaskFields` 对 `source.title` 保持现有“磁盘非空优先”（因此旧任务重试 `link` 时已有非空标题不被改写为分 P 标题，只有磁盘标题为空才写入解析结果）；对 `source.videoTitle` 增加同样规则：磁盘已有非空值则保留，否则保留新对象中的非空值，空/缺失不写入新键。这样并发的阶段写回、元数据回填、重命名不会抹掉已落盘的标题/视频标题，同时旧任务不被凭空写入字段。
- 任务读取仍只检查 JSON 对象与 `schemaVersion`，不因新增可选字段拒绝旧/新记录；旧任务加载后 `videoTitle` 为 `undefined`。
- `TaskStore.createTask(input, now, target?)` 是纯增量参数；不传时与现有行为完全一致。选中创建传 `target` 时仍先按 `canonicalUrl` 查重，存在即返回 `{created:false}` 且不写盘；不存在才创建目录并一次性写入原始 `input` 与目标规范引用。

### D6 任务包与提示词：可选父标题、不改指纹与规则版本

- `buildPackage` 在 `task.source.videoTitle` 为非空字符串时写入 `source.json.videoTitle = task.source.videoTitle`（不 trim 改写原文）；缺失时不写该键。`PackageSourceJson.videoTitle` 可选。
- `verifyPackageIntegrity` 对 `source.videoTitle` 的校验为：缺失可接受；存在时必须为字符串（非字符串按 `PACKAGE_VERIFY_FAILED` 拒绝）。不要求其存在。
- `evidenceSha256` 的计算输入集合保持不变，不加入 `videoTitle`；`PACKAGE_RULES_VERSION` 保持 `1.1.0`。因此：旧任务包校验通过；旧任务手动重试处于 `pending`/`failed`/`needs_user` 的 `link` 时，已有非空 `source.title` 经 D5 合并保留、缺失的 `source.videoTitle` 被补写，指纹输入 `title` 不变，不会触发既有任务包失效（旧任务成功状态的 `link` 不可重试；即使旧任务离线后阶段被重置为可重试，D5 仍保留其磁盘非空标题）。原 `source.json` 缺少 `videoTitle` 时提示词不新增行，回退以 `source.title` 为标题。
- `summarizeSource`：`- 标题：${source.title}` 始终保留；仅当 `source.videoTitle` 为去空白非空字符串且不等于 `source.title` 时追加一行 `- 视频标题：${source.videoTitle}`（按原始字符串展示，纯文本）。旧任务包/单 P 新包该行不重复出现，提示词旧文本格式不变。
- 旧任务包在指纹相同且校验通过时继续被 `commitPackage` 保留，不强制重写以补 `videoTitle`；只有实际重新生成任务包时新 `source.json` 才包含该字段。

### D7 任务面板内联分 P 列表与界面状态

- 位置：在现有任务表单与 `task-error` 下方、控制栏上方内联渲染分 P 选择面板（不引入模态框/焦点陷阱）；旧测试标识 `task-form`、`source-input`、`task-error`、`task-item`、`task-detail-name` 等保持不变。
- 状态机（渲染面板内维护 `createState`: `idle | probing | selecting | submitting` 与递增 `createRequestToken`）：
  - **idle**：显示原表单；提交按钮「创建任务」可用。
  - **probing**：表单提交后清空 `task-error`、禁用输入框与提交按钮，面板显示 `data-testid="part-probing"` 的「正在查询分 P…」，不提供「取消」按钮；因为同一请求对单 P 视频可能在预查成功后续建任务，避免出现“界面取消但后台已建任务”的不一致。此阶段由 token 保证只有一个在途提交，晚到结果只在仍处于 probing 时处理。
  - **selecting**：收到 `{ selection }` 后保存 `sourceSnapshot`（提交时输入值）、`bvid`、`videoTitle`、`pages` 与 `selectedEpisode = null`；显示面板 `data-testid="part-selection"`、视频标题文本、`<fieldset><legend>选择分 P</legend>` 内每页一个 radio 行（`data-testid="part-option-<p>"`，`name` 唯一）显示 `P<p>`、分 P 标题（`textContent` 纯文本）、`formatDuration(durationSeconds)`，若当前 `tasks` 中存在 `canonicalUrl === https://www.bilibili.com/video/<bvid>?p=<p>` 的任务则显示 `data-testid="part-existing-<p>"` 的「已有任务」标记。底部按钮「创建任务」（`part-create`，未选中或提交中禁用）与「取消」（`part-cancel`）。`refreshList` 更新 `tasks` 后若处于 selecting 则重绘列表以刷新已有任务标记并保留已选行；面板状态与 `sourceSnapshot` 不随列表刷新丢失。
  - **submitting**：点「创建任务」后禁用 radio、创建按钮（文案「创建中…」）与取消按钮，清空 `task-error`，以 `sourceSnapshot` 与选中 `episodeNumber` 调用 `api.createPart`；token/关闭检查防止晚到结果更新已关闭面板。
  - 成功（`{ ok:true, created, task }`）：隐藏/重置面板与状态、恢复表单；`created=true` 时按现有直接创建路径把任务加入 `tasks`、清空输入框并解除元数据轮询暂停；无论是否新建都 `renderTasks()`、`refreshList()`，并**始终打开返回的任务**：若当前任务不是该任务则 `openTask(task.id)`，若正是当前任务则 `loadDetail(task.id)`（保证选中已有任务时 `created=false` 也会打开它，不受当前选中任务影响）。
  - 失败：恢复提交控件与表单可用；`errorRegion.textContent` 沿用现有 `${code}: ${message}` 格式显示在 `task-error`；`ROOT_UNAVAILABLE` 时按既有恢复状态 `showRootUnavailable` 并关闭面板重置为 idle；其余错误（如短链重新解析失败、目录创建失败）保留 selecting 状态、已选行与快照，允许重试或取消；`createPart` 失败不留下半创建的任务目录或任务记录（短链在探测/校验阶段失败不创建任务，非短链不提前联网、创建失败也不启动链）。
  - **取消**：仅在 selecting 状态点「取消」可用：使 token 失效、隐藏面板、重置为 idle 并恢复表单，不调用创建接口、不产生任务；submitting 中取消禁用，避免后台已创建而界面误以为取消。
  - 预查直接返回失败或直接创建成功时：沿用现有 `submit` 成功/失败处理；失败显示现有错误区并恢复表单（必要时 `refreshList`/根目录恢复），不显示空列表。
  - 重复提交：busy 状态下禁用提交按钮且 token 校验忽略晚到结果，保证同一时刻只有一个创建流程。
- 列表与详情展示：
  - 列表项主标签仍为 `displayName || source.title || BV·P`（多 P 新任务因此显示分 P 标题），截断规则不变；当 `task.videoTitle` 非空且不同于 `nonEmpty(task.title)` 时，在任务项内追加 `data-testid="task-item-video-title"` 的父标题行（纯文本协议，较长可截断并保留完整 `title` 属性）；`summarySignature` 加入 `videoTitle`，使 link 回填后活动详情自动刷新。
  - 详情标题 `task-detail-name` 保持 `detailEffectiveName`（`displayName || source.title`）；父标题取 `detail.source?.videoTitle || summary?.videoTitle`，仅当非空且不同于任务实际 `source.title`（回退 summary.title）时在详情头部追加 `data-testid="task-detail-video-title"` 行（文本「视频：<videoTitle>」）。旧任务缺失字段不新增任何 DOM 行，展示与现有测试一致。
  - 所有 B 站返回标题/视频标题使用 `textContent`/`title` 属性纯文本渲染，不拼接 HTML。
- 样式：在 `styles.css` 补充分 P 面板、radio 行、已有标记、父标题行的紧凑样式，沿用现有侧边栏布局与按钮/错误样式；radio 为原生可键盘操作控件，状态通过 `disabled`/`aria` 与可见文案表达。

### D8 受影响能力核实（阶段 3 需同步修订提案能力清单）

- 确认修改 `local-task-workspace`（无显式 `p` 预查/待选、标题与父标题展示）与 `bili23-download`（link 标题语义、`videoTitle`、预查 worker 行为边界与错误映射口径）。
- 确认修改 `subtitle-evidence-package`（`source.json` 可选 `videoTitle`、旧包兼容与指纹口径说明，补充相关场景）。
- 确认修改 `task-title-and-worker-timeout`（任务列表标题口径加入多 P 分 P 标题/父标题回退；worker 作业超时清单加入新短作业 `probe-parts`）。
- 额外确认修改 `browser-workspace`（其 `Package prompts are composed locally and copied to the clipboard` 需求覆盖“视频元信息摘要”，提示词新增父视频标题行需写入规格场景）；阶段 3 已修订 `proposal.md` Modified Capabilities 补上 `browser-workspace`（并补充 `bili23-download` 的新短作业超时需求），其余能力不变。其它能力（`bilibili-video-metadata`、`task-recovery`、`result-validation`、`portable-package` 等）经代码与规格核对不受影响。

## Compatibility

- 任务 schema：`schemaVersion` 仍为 `1`；`source.videoTitle` 为新增可选字段，旧 `task.json` 无需迁移，新字段被旧代码忽略不会导致读取失败；JSON 校验不因该字段拒绝任何记录。
- 任务创建契约：`tasks:create` 原有成功/失败形状与错误码不变，仅新增待选择成功分支；新 IPC `tasks:createPart` 走同一 origin 校验与 root guard，新增通道不由远程页面调用。显式 `p` 的 BV/完整 URL 仍本地规范化直接创建且不联网；显式 `p` 短链仍走既有 `probe-short-link` 与优先级规则；`source.input` 对新流程保留用户输入字符串，旧流程行为不变。
- 规范 URL 与去重：格式、`dedupeKey` 与查重逻辑不变；已有任务会被同 `canonicalUrl` 复用，`created=false` 不新建目录，新流程不修改已有任务文件。
- Worker 契约：`probe-parts` 为新增内部作业；`probe-short-link` 请求/结果不变；`run-stage`/link `metadata.videoTitle` 与 worker 同步更新（同一构建产物一起发布），旧 `parseVideoLink` 调用方（worker 内部）同步更新，外部错误码表不变；阶段 4 检查点 1 内同步所有 `Bili23JobOutcome` link 夹具，保证 `tsconfig` 包含测试时 typecheck 通过。
- 任务包/提示词：`source.json` 只新增可选字段；`evidenceSha256` 输入集合和 `PACKAGE_RULES_VERSION (1.1.0)` 不变；旧任务包与旧最终笔记校验通过。提示词仅在字段存在且不同于任务标题时追加一行，旧包提示词逐字不变。旧任务缺 `source.videoTitle` 时展示、任务包、提示词均以 `source.title` 回退，不新增重复父标题行。
- 行为变化（已确认）：无显式 `p` 的 BV/完整 URL 由“不联网直接创建 P1”变为“先匿名预查，单 P 创建 P1、多 P 等待选择”；多 P 新任务 `source.title` 变为分 P 标题；旧任务与显式 `p` 任务无行为回归。

## Regression Scope

- 新增/更新测试按层覆盖全部验收条件：
  1. **external/worker 单测**（AC1/AC2/AC4）：`inspectVideoParts` 严格校验各分支（`code`/`data`/`bvid`/`title`/`pages`/`page` 唯一正整数/`cid`/`duration` 回退与非法值/`part` 空白回退）、匿名头与超时、`NETWORK_ERROR`/`LINK_PARSE_FAILED` 映射、`pages` 排序、短链无 `p` 重定向带 `p` 走显式、无 `p` 返回列表/单 P、短链跳数与主机限制、`parseVideoLink` 多 P 分 P 标题与单 P 视频标题、`videoTitle` 返回、`EPISODE_NOT_FOUND` 保持；`stage-worker` 分发 `probe-parts` 与错误退出；`stage-job-runner` 新作业有界超时。
  2. **编排/IPC/存储测试**（AC1/AC2/AC4/AC5）：`createLocalTask` 无显式 `p` 的 BV/URL/短链预查不落目录、单 P 创建 P1、多 P 返回 selection 且不启动链、显式 `p` 无预查、失败无目录/不重试、根目录不可用先返 `ROOT_UNAVAILABLE` 且不发预查；`createLocalTaskPart` 选中 P 创建（保留原输入、目录规范 URL、启动链）、既有任务 `created=false` 不改文件并打开复用、短链选中重走探针解析与错误、非法 episode 拒绝；`tasks:create` 新结果映射与 `tasks:createPart` origin 校验/root guard；`applyOutcomeSerial` 写入 `title`/`videoTitle`、失败不写、并发 `updateTask` 保留磁盘 `videoTitle`、旧任务无字段读取与手动重试 link 补写；`link` 元数据契约与 worker 失败映射；`TaskStore` 只读根检查不创建目录且根缺失报 `RootUnavailableError`。
  3. **任务包/提示词测试**（AC5）：新包 `source.json` 含可选 `videoTitle`、旧包无字段仍校验通过且提示词文本不变、多 P 提示词含 `视频标题` 行且单 P/相同标题不重复、`verifyPackageIntegrity` 接受缺失/拒绝非字符串、指纹不含 `videoTitle` 且规则版本不变。
  4. **renderer 测试**（AC3/AC6）：直接成功/失败路径回归；提交后 probing 禁用表单且无取消按钮、多 P 返回 selection；多 P 列表排序/字段/纯文本/无批量控件；已有任务标记按当前列表 canonicalUrl 计算且刷新后更新并保留已选行；未选不可创建、选中后调用 `createPart`、提交中禁用与失败保留重试；selecting 取消不创建；选中已有任务 `created=false` 时打开该任务（即使当前正打开其他任务）；ROOT_UNAVAILABLE 处理；列表/详情父标题展示与旧任务不新增行的回归；长标题/搜索筛选/重命名/元数据/其他面板测试保持。
  5. **端到端/集成回归**（AC7/AC9）：更新依赖“无 p BV 直接创建”的既有集成夹具（改为显式 `p` 或在 fake runner 中返回 `probe-parts` 结果）；短链显式 `p` 与错误路径、任务列表轮询、重命名不改 source 标题、任务包提示词复制/IPC 安全、外部边界（主进程不导入网络客户端）全部回归；Cookie 扫描 0 匹配沿用现有验证方式。
  6. **真实接口核对**（AC10）：阶段 5 用真实匿名 `view` 接口取一个多 P 视频核对 `pages[].page/part/duration` 与预查解析结果一致，不打印 Cookie、不改已有任务目录。
  7. **规格与文档同步核对**（AC8）：阶段 3 修订 `proposal.md` Modified Capabilities 补上 `browser-workspace`；阶段 6 用 `rg` 扫描 `.viberigor/`、`README.md`、`docs/` 与相关源码注释中“无 `p` 直接按第 1 P 创建/不联网”类过时描述，逐项更新 `local-task-workspace`、`bili23-download`、`subtitle-evidence-package`、`task-title-and-worker-timeout`、`browser-workspace` 正式规格、PRD、`architecture.md`、`rules/project.md`、`domain-model.md`，并记录同步报告；核验 5 份正式规格均包含本次修改需求且无冲突描述。
  8. **回退兼容验证**（Rollback）：阶段 5 在当前构建用夹具生成含 `videoTitle` 的 `task.json` 与 `source.json` 新包及无字段旧任务/旧包到临时目录，保存测试脚本与夹具，回退到任务起点提交的代码后运行旧版 `verifyPackageIntegrity`、`loadPackagePrompt`、`TaskStore` 读取与标题展示测试（新夹具由旧代码读取），记录退出码与结果后再恢复工作树；验证旧代码忽略可选字段且不受损。
- 发布前检查：`npm run lint`、`npm run typecheck`、全量 `npm test -- --maxWorkers=1 --testTimeout=30000`（基线已知 `task-lock` 计时失败单独复跑说明）、`npm run make`；既有基线失败与新增失败分开记录。

## Rollback

- 无数据库、无数据迁移、无外部系统写入；回退方式为整体回退本次代码提交（以及规格/文档提交）。
- 已产生的数据在回退后仍安全：新建任务 `task.json` 中的 `source.videoTitle` 是旧代码忽略的可选 JSON 字段，`source.title` 仍是普通字符串；新生成的 `source.json` 多出的 `videoTitle` 被旧 `verifyPackageIntegrity`/提示词忽略，且 `evidenceSha256` 与 `rulesVersion` 未变所以旧包校验仍通过；已有任务目录未被本次流程改写。回退验证（可执行步骤）：在当前新构建中用临时任务根生成并留存三组夹具到仓库外临时目录——①含 `source.videoTitle` 的新 `task.json` + 含可选 `videoTitle` 且指纹按新代码计算的新任务包，②无 `videoTitle` 的旧 `task.json`/旧任务包；记录新代码校验/提示词输出；然后 `git stash`/切到任务起点提交构建（或在临时 worktree 检出任务起点提交并以夹具路径运行同一组只读验证脚本：`verifyPackageIntegrity`、`loadPackagePrompt`、`TaskStore.listTasks/readTaskFile` 与渲染标题逻辑），断言旧代码读取新夹具成功且旧夹具输出逐字不变；最后恢复工作树并记录命令输出到 `verification.md`。
- 若只回退渲染层：`tasks:create` 仍直接成功/失败与待选择分支；旧渲染层遇到待选择分支会无法处理（需与 IPC 同步回退），因此按整组提交回退而非单侧半回退。

## Checkpoints

阶段 4 按以下检查点分段实施，每个检查点完成并记录验证证据到 `verification.md` 后进入下一段；本执行已获用户授权按推荐默认连续推进，不逐检查点停下询问（L3 检查点证据仍完整保留）：

1. **检查点 1（external/shared/worker 契约）**：完成 `canonical-url.ts` 分析函数、`bili-link-client.ts` 分 P 解析/预查方法、共享契约与 `stage-worker` 专用 `probe-parts` 分发/catch 及 link 元数据字段；同步所有 `Bili23JobOutcome` link 夹具以保持编译；验证方式：相关 external/worker/job-runner 定向单测通过且 `npm run typecheck` 通过，展示预查请求/结果与标题规则样例。
2. **检查点 2（main/pipeline/任务包与提示词）**：完成 `TaskStore` 只读根检查/`createTask` 可选目标引用与合并、`TaskOrchestration` 统一 `createTaskFromTarget` 预查/选中创建/link 写入、`ipc.ts`/`preload` 新通道、任务包 `source.json`/校验与提示词兼容；验证方式：编排/IPC/存储/任务包/提示词定向测试与旧包兼容用例通过且 `npm run typecheck` 通过。
3. **检查点 3（renderer 交互与展示）**：完成任务面板分 P 列表/状态机/父标题展示与样式、补齐 renderer 测试；验证方式：renderer 定向测试通过，随后进入阶段 5 完整回归、真实接口核对、规格一致性检查与独立审查。

## Risks / Trade-offs

- 无显式 `p` 的单 P 视频会多一次匿名 `view` 请求（预查一次 + link 一次）→ 已接受的用户取舍；两次请求都走相同校验/错误映射，预查失败不创建任务、不自动重试。
- 短链选中创建需要再次探测短链（防伪造 BVID/保持现有校验）→ 提交时延迟增加一次重定向+`view`；换取无服务端待选状态与更简单可靠的状态机，且复用现有显式短链路径。
- 预查与选中提交之间目标视频/短链内容可能变化（页消失、重定向变化）→ 短链选中提交时先经 `probe-short-link` 重新解析并校验目标页，失败按既有错误显示且不创建任务；非短链选中提交按 D2 不预先联网校验，会先创建任务并启动自动链，目标页不存在时由 `link` 阶段按现有显式 `p` 路径失败为 `EPISODE_NOT_FOUND`（保留任务记录，可后续重试，不是半创建目录）；列表数据只用于当次展示。
- 多 P 新任务 `source.title` 语义变化导致与旧任务/旧包混排时标题含义不同 → 明确旧任务不迁移、旧包不重写，列表/详情在有 `videoTitle` 时显示父标题，旧任务回退不变；规格与验收已确认该预期变化。
- 不把 `videoTitle` 纳入指纹使“仅补父标题”不触发旧包版本失效 → 代价是父标题变化不会单独使旧最终笔记失效；父标题不参与证据内容，且规则版本/证据指纹稳定优先于元数据展示变化，已在 D6 说明。
- 预查返回大量 `pages` 可能占用面板渲染资源 → 按真实 B 站视频分 P 数量级处理，渲染使用原生 radio 与文本节点；不额外引入未确认的数量限制以免与需求校验口径冲突。
- 现有集成测试依赖“无 p BV 直接创建”与新预查分支冲突 → 测试计划明确逐项更新为显式 `p` 或提供 fake `probe-parts` 结果，阶段 5 全量回归区分新增失败与基线已知失败。
- 预查作业与短链重定向叠加仍受 60 秒作业上限和 45 秒内部 deadline 约束 → 超时返回 `WORKER_TIMEOUT`/`NETWORK_ERROR` 且不落盘；如未来需调整时限按既有规格修改。

## Open Questions

- 无阻塞性开放问题。内联分 P 面板的具体文案（如「正在查询分 P…」「视频：」）和布局密度属于界面细节，已按现有样式在本设计确定，可在阶段 2 方案门禁由用户微调；不影响任务清单与契约。
