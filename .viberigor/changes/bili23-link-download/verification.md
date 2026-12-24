# 验证记录：bili23-link-download

任务起点提交：f25f6c2（阶段 3 规格与任务提交；阶段 5 审查范围自此处起算）

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- download-contracts`（空导出下 9/9 失败 → 实现后 9/9）；`npm run typecheck`；`npx eslint … --fix`（2 处 prettier 格式）；`npm run lint`；`npm test` | 通过：download-contracts 9/9，全量 14 文件 143/143，lint/typecheck 退出 0 | 覆盖退出码映射（3/4/5/6/7/8/9/70、未知码与负数 → `BILI23_OTHER`）、退出 0 非错误、非零不静默成功、退出 5 → `CREDENTIALS_REQUIRED` needs_user 含登录指引、凭据类 needs_user 归类、21 个错误码 message/retryAction 非空、产物扩展名分类（大小写不敏感）、`DOWNLOAD_STAGE_NAMES` 三阶段；另导出 `Bili23JobRequest`/`Bili23JobOutcome`/`Bili23WorkerEvent`/`DownloadArtifactManifestEntry` 类型供 1.2/1.3/2.1 使用（typecheck 校验） |
| 1.2 | `npm test -- bili23-client`（占位导出下 20/20 失败 → 实现后 20/20）；`npm run typecheck`；`npm run lint`；`npm test` | 通过：bili23-client 20/20，全量 15 文件 163/163，lint/typecheck 退出 0 | 另改了 `eslint.config.mjs`：为 `tests/fixtures/**/*.mjs` 补 node 全局（process/Buffer/console）——fixture 为本任务新增文件类型，任务 `Files` 漏列的必要配套。覆盖：`probeEnvironment` 版本记录/ENOENT→`BILI23_NOT_FOUND`/版本不匹配/`cookie.json` 存在性 spy（内容 `TOPSECRET` 不出现在结果且仅一次存在性调用）；`parseLink` 成功字段（中文元数据）/退出 4 带诊断/JSON 损坏与缺字段/`EPISODE_NOT_FOUND`/退出 70；`downloadEpisode` argv 逐参断言（`--episodes`/`-o`/画质/字幕/元数据，无弹幕封面）/退出 6 映射/stderr 警告仍成功；`verifyArtifacts` 差集+真实 SHA-256 与大小/缺视频→`ARTIFACTS_MISSING`（已出现文件作为 partial 候选）/字幕可选/不可读→`ARTIFACT_UNREADABLE`/空差集/快照外文件不计入；诊断脱敏（过滤 cookie 行、去控制字符、截断 200）与 GBK 回退解码（fixture 预编码字节——Node Buffer 不支持 'gbk' 直转）。过程备注：测试辅助函数初版把 env 放错参数致 6 项失败已修；一次 `Set-Content` 误用错误编码损坏源文件中文，已整文件重写并经 lint/typecheck/全量测试复核 |
| 1.3 | `npm test -- stage-worker`（占位导出下 10/11 失败 → 实现后 11/11）；`npm run typecheck`；`npm run lint`；`npm test`；`npm run make`（检查 `.vite/build/worker.cjs` 与 zip 产物） | 通过：stage-worker 11/11，全量 16 文件 174/174，lint/typecheck 退出 0；`npm run make` 退出 0，`.vite/build/` 含 `worker.cjs`，生成 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip` | `ignores malformed messages without a jobId` 为约束类测试（占位导出即通过，未看到失败），备注按记录规范写明。契约扩展：`probe-short-link` 作业带 `episodeNumber`、失败事件带 `artifacts` partial 候选（对应架构“退出非零标 partial”）、`Bili23Client.snapshotAttemptDir` 公开快照入口。worker 分发 environment/link/material 与探测作业；`cookie.json` 缺失在此映射为 `CREDENTIALS_MISSING`（needs_user）；环境成功 `message` = `bili23 <version>`；material 建 attempt 目录→快照→下载→校验，失败携带 partial 候选；未知作业 `STAGE_NOT_AVAILABLE`；完成后 `exit(0)`（注入 fake 断言）。`forge.config.mjs` 主构建 entry 增加 worker 入口。打包后 worker 真实加载验证按设计留给 CP2 的 make+启动检查 |
| 2.1 | `npm test -- task-orchestration`（占位导出下 14/14 失败 → 实现后 14/14）；`npm test -- external-boundary`（演进后 4/4）；`npm run lint`；`npm run typecheck`；`npm test` | 通过：task-orchestration 14/14、external-boundary 4/4，全量 17 文件 190/190，lint/typecheck 退出 0 | 另改 `src/pipeline/task-store.ts`：新增 `updateTask`/`getTaskRootPath` 公开方法——架构模块表既定接口（任务存储对外提供 `updateTask`），任务 `Files` 漏列的必要配套。过程：测试辅助 `tick` 必须用真实定时器（纯微任务空转饿死 fs 回调致首跑挂起 180s）；边界“创建调用零外部工作”改为确定性写法——作业到达时反查任务记录已落盘，替换原先与自动链竞态的同步断言；`settle` 前测试统一等待链完成消除未处理拒绝。覆盖场景：R6 链启动/跳过 succeeded/needs_user 停链/failed 停链并记 partial、重试状态机（pending 起点、failed、needs_user 放行；前置未成功 `STAGE_NOT_RETRYABLE`；succeeded 拒绝；非链阶段 `STAGE_NOT_AVAILABLE`）、单飞 `STAGE_BUSY` 且 busy 期创建照常返回并保持 pending、`WORKER_CRASHED` 两路（事件与 promise 拒绝）并释放、初始化残留 `running`→`INTERRUPTED` 不自动跑、R3 material 重试 `attempt-002` 旧 partial 不动、R2 元数据落盘 |
| 2.2 | `npm test -- ipc-security`（先 3 项红 → 10/10）；`npm test -- local-scaffold-flow`；`npm run lint`；`npm run typecheck`；`npm test` | 通过：ipc-security 10/10（通道 13→14、preload 键 14→15），local-scaffold-flow 全过，全量 17 文件 191/191，lint/typecheck 退出 0 | 实现：`tasks:retry` 走 `trusted()` + taskId 正则白名单 + `TASK_STAGE_NAMES` 校验，委托编排 `retryStage`；`tasks:create` 改由编排承载（`src/main/task-orchestration-seed.ts` 删除）；`preload` 新增 `retryTask`；`index.ts` 以 `utilityProcess.fork(worker.cjs)` 实现每作业 fork 一次、`message`/`exit` 兜底 `WORKER_CRASHED`，启动时 `await orchestration.initialize()`。另改 `tests/integration/local-scaffold-flow.test.ts`（既有 deps 形状必须补 `taskOrchestration`，并把“盘上全 pending”断言按阶段 3 确认的自动链语义改为 settle 后 environment `failed/NETWORK_ERROR`、其余 pending，测试标题相应更名）——任务 `Files` 漏列的既有测试适配。`stage-worker` 一处全量并发抖动修复：固定 20ms 等待改为轮询至事件+退出 |
| 2.3 | `npm test -- renderer-task-panel`（新增 4 项先红 → 11/11）；`npm test -- renderer`（browser-panel 11/11 不回归）；`npm run lint`；`npm run typecheck`；`npm test` | 通过：renderer-task-panel 11/11（新增 4 项），全量 17 文件 195/195，lint/typecheck 退出 0 | 实现：状态中文标签（待执行/执行中/已完成/失败/需处理）；`running` 时 ~1s 轮询 `tasks:get`、无 running 即停（`vi.useFakeTimers` + 断言调用次数增长后停止）；`needs_user`/`failed` 渲染 code/message/retryAction 并提供“重试”按钮（链起点 pending 显示“开始处理”，仅链首可点）；重试返回 `STAGE_BUSY` 等在 `task-error` 显示错误码；`window.__taskPanelCleanup` 停止轮询（沿用 browser-panel 先例）。另改 `tests/unit/renderer-browser-panel.test.ts`（`ApplicationApi` 新增 `retryTask` 后既有 api 字面量补 `noopTask` 桩——同一行为的必要文件，任务 `Files` 漏列）。`styles.css` 新增 `needs_user`/`running` 状态标签与 `.stage-code/.stage-message/.stage-action/.stage-retry`，沿用既有 CSS 变量 |
| CP2 | `npm run lint`；`npm run typecheck`；`npm test`；`npm run make`；asar 内容核验；后台 `npm start` 进程观察；`D:\Git\bin\sh.exe tools/check-commit-msg.sh --range f25f6c2..HEAD` | 通过（检查点）：全量 17 文件 195/195（基线 134 全过，新增 61 项）；`npm run make` 退出 0，Forge 日志出现 `target built main worker`，`out/video2knowledge-win32-x64/resources/app.asar` 内含 `worker.cjs` 与 `main.cjs`；`npm start` 运行期 electron 进程数 4、终止后 0；提交信息检查退出 0 | 到达 CP2 检查点，代码恢复点见执行记录。真实 `bili23` 阶段作业（下载数分钟、worker 内 fork 子进程、打包后运行时 fork 加载）需用户本地 `bili23` 配置可用后在 CP3 人工验收清单中确认，此处完成的是构建/打包/启动层验证 |
| 3.1 | `npm test -- task-orchestration`（新增 5 项先红 → 19/19）；`npm test -- external-boundary`（新增 2 项 → 6/6）；`npm run lint`；`npm run typecheck`；`npm test` | 通过：全量 17 文件 202/202（基线 134 全过，新增 68 项），lint/typecheck 退出 0 | 实现：`createLocalTask` 识别 `https://b23.tv/`（不区分大小写）→ `shortLinkEpisode` 按短链 `p` query（缺省 1，多个/非正 `p` 返回 `INVALID_EPISODE`）→ 经 `runJob` 发 `probe-short-link`（不受单飞守护、异常兜底 `WORKER_CRASHED`）→ 以 `outcome.bvid` 与短链 `p` 拼 canonical URL 并校验 → 探测成功后才 `taskStore.createTask(normalizedUrl)` 并把 `source.input` 恢复为原始短链 → 照常排自动链；探测失败直接返回映射错误码且不建目录/记录。BV/URL 创建路径不变。边界测试新增短链正反用例（探测时目录为空、失败不建目录） |
| 3.2 | `npm run lint`；`npm run typecheck`；`npm test`；`npm run make`；`D:\Git\bin\sh.exe tools/check-commit-msg.sh --range f25f6c2..HEAD`；`node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过（检查点）：全量 17 文件 202/202；lint/typecheck/make/提交信息检查/manifest 全部退出 0，13 个受管文件 `ok` | 到达 **CP3**，人工验收清单见下节；代码恢复点见执行记录 |
| 5.x | 规格一致性检查 + 独立代码审查（子 agent）+ 修复后全量回归 | 通过：初检 3 CRITICAL/8 WARNING/3 SUGGESTION + 6 WARNING/3 SUGGESTION；修复后 17 文件 211/211、lint/typecheck/make/启动关闭通过 | 详见“规格一致性”“审查”“回归验证”“QA”各节；2 项真机依赖 WARNING 列为阶段小结“未解决” |

## 规格一致性

检查时间：2026-12-24　轮次：第 2 轮
改动范围：`f25f6c2..3b51986`（HEAD 同 3b51986，后续修复在工作区），共 27 个文件
检查方式：按规格一致性检查逐条对照，只读产物与代码，不运行测试

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 8 | 8 | 0 | 0 | 0 |
| 需求（新增、修改） | 11 | 11 | 0 | 0 | 0 |
| 需求（删除） | 0 | — | — | 0（本次无 DELETED 小节） | — |
| 需求（改名） | 0 | — | — | 0（本次无 RENAMED 小节） | — |
| 场景 | 34（初检 32 符合 + 2 缺断言；修复后 36，含补记 2 个规格外行为场景） | 36 | 0 | 0 | 0 |
| 设计决定 | 14（D1–D10 + Compatibility + Rollback 3 项） | 14 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

### CRITICAL

无。

### WARNING

- **W1** 场景“Parse failure leaves metadata unwritten”缺少失败不写半成品元数据的断言 → 已修复：`tests/integration/task-orchestration.test.ts` 新增 link 阶段 `LINK_PARSE_FAILED` 用例，断言 `source.title/uploader/durationSeconds` 保持初始值。
- **W2** 场景“Subtitle absence still succeeds”在编排层缺少 `paths.subtitle===null` 断言 → 已修复：`tests/integration/task-orchestration.test.ts` 新增无字幕用例，断言 material `succeeded` 且 `paths.subtitle === null`。
- **W3** 规格外行为：`tasks:create` 对 `b23.tv` 非法/多个 `p` 返回 `INVALID_EPISODE`，短链仅支持 HTTPS → 已修复：在 `specs/local-task-workspace/spec.md` 补记 HTTPS 限定与 `Invalid short-link episode parameter` 场景，并补两个 `INVALID_EPISODE` 测试。
- **W4** 规格外行为：`tasks:retry` 返回形状 `{ok,task}` / `{ok:false,code,message}` 与 `INVALID_TASK_ID` → 已修复：在 `specs/bili23-download/spec.md` 补记 `Retry channel responses and UI presentation` 场景，`src/main/ipc.ts` 使用错误码表文案。
- **W5** 规格外行为：renderer 中文状态标签、按钮文案、错误区展示与 `window.__taskPanelCleanup` → 已修复：同上场景补记界面呈现；`startedAt` 展示已落实（原 S1）。
- **W6** 规格外行为：未接线的 `continueTask(taskId)` → 已修复：删除该方法，两处测试改用 `retryStage`。

### SUGGESTION

- **S1** D10(a) 阶段开始时间未显示 → 已修复：`renderDetail` 对 `running` 阶段显示 `startedAt`，补 `.stage-started` 样式。
- **S2** D9 替换符回退 → 不修；严格 UTF-8 解码器在非法字节上直接抛错，已覆盖真机 GBK 输出。
- **S3** `detail_region` 命名 → 已修复：改为 `detailRegion`。

### 未核实

无（静态证据核对；真实 `bili23` 下载与 GUI 重试/短链/attempt 行为依“人工验收清单”由用户确认）。

### 结论

第 1 轮 0 CRITICAL、6 WARNING、3 SUGGESTION；第 2 轮全部 WARNING 已修复或折入规格/设计，0 CRITICAL、0 WARNING，可进入阶段 5 门禁。

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| [CRITICAL][引入] `createLocalTask` 自动链与 `toTaskSummary` 返回时序错位、命中已有任务重启链，界面可能显示过期 `currentStage` | 子 agent 第 1 轮 #1 | 已修复：`createLocalTask` 返回创建时刻 `TaskRecord` 快照；renderer 创建后刷新当前详情并清空输入框；`scheduleChain` 前置同步获取单飞；D11(a) |
| [CRITICAL][引入] `verifyArtifacts` 顶层扫描漏子目录；CLI 非零退出仍把未校验文件登记为 partial；`ARTIFACT_UNREADABLE` 返回已哈希条目 | 子 agent 第 1 轮 #2 | 已修复：`snapshotAttemptDir`/`verifyArtifacts` 递归扫描并用相对路径作 `fileName`；`stage-worker` 在 `!downloaded.ok` 时事件 `artifacts=[]`；`ARTIFACT_UNREADABLE` 返回 `files: []`；补 3 项测试；D11(b) |
| [CRITICAL][引入] `runJob` 事件强转、`exit` 早于 `message` 竞态；worker 未实现 `parentPort` 断开时 `kill()` 子进程 | 子 agent 第 1 轮 #3 | 已修复：`runJob` 校验事件结构并对 `exit(0)` 早于 `message` 留 50ms 宽限；`Bili23Client` 记录 `activeChild` 并提供 `killChild()`；`stage-worker` 监听 `close` 并有 `finished` 守卫；补 2 项测试；D11(c)(d) |
| [WARNING][引入] `sanitizeDiagnostic` 未过滤本机路径；诊断仅留在 `Bili23Failure.diagnostic` 不进事件 | 子 agent 第 1 轮 #4 | 已修复：过滤含盘符或 UNC 路径的行，补“仅 cookie 行→null”与路径过滤断言；按 D9 诊断不进入事件/持久化链路，界面仅显示应用级错误码与文案；D11(b) |
| [WARNING][引入] 短链 `p` 与 episode `number` 匹配基于待确认假设 | 子 agent 第 1 轮 #5 | 保留设计 D8 的稳妥写法并明确列在 CP3 人工验收清单第 5 项；真机 `parse` 当前不可用，待用户在本地配置可用后复核，进阶段小结“未解决” |
| [WARNING][引入] `nextAttemptNumber` 仅看 `task.json.artifacts`，worker 崩溃后可能复用磁盘 attempt-001 | 子 agent 第 1 轮 #6 | 已修复：`nextAttemptNumber` 同时扫描磁盘 `source/attempt-*` 最大号；补无 artifacts 场景测试；D11(e) |
| [WARNING][引入] `markRunning` 与 `scheduleChain` 之间单飞检查非原子 | 子 agent 第 1 轮 #7 | 已修复：`scheduleChain` 改为 `async`，调用点 `void` 不阻塞返回值，但 `this.busy=true` 在首次 `await` 前同步设置，消除窗口；D11(e) |
| [WARNING][引入] `promoteArtifacts` 的 `superseded` 判定不区分 attempt | 子 agent 第 1 轮 #8 | 已修复：优先仅作废当前 attempt 前缀下的 `current`，再作废同类型遗留 `current`；D6 |
| [WARNING][引入] 编排/worker/IPC 跨层链路与 `tasks:retry` 成功续跑缺少端到端断言 | 子 agent 第 1 轮 #9 | 部分修复：`ipc-security` 已断言 `tasks:retry` 成功自动续跑链；真实 CLI 与 GUI 跨层链路仍依 CP3 人工验收清单（本地 `bili23` config 不可用）；进阶段小结“未解决” |
| [WARNING][引入] renderer 重试按钮未校验前置阶段、未显示 `startedAt`、`loadDetail` catch 未停轮询 | 子 agent 第 1 轮 #10 | 已修复：`predecessorsSucceeded` 守卫、`startedAt` 展示与样式、`loadDetail` catch 调 `stopPolling()`；D11(a) |
| [WARNING][引入] Windows `.exe` spawn EINVAL、Node 小 ICU `TextDecoder('gbk')` 抛错可能卡住阶段 | 子 agent 第 1 轮 #11 | 已修复：Windows `command === 'bili23'` 时 shell 命令行逐参安全引用（真机 `--version` 实测退出 0）；`decodeOutput` 异常在 `finish` 内捕获并映射 `BILI23_OTHER`；D11(b)、design Context |
| [SUGGESTION][引入] 错误码表集中在共享层 | 子 agent 第 1 轮 #12 | 不修；设计 D3 明确固定一张表，共享消费方仅展示文案，不影响行为 |
| [SUGGESTION][引入] 诊断仅 cookie 行与 U+FFFD 回退断言缺失；约束类测试红→绿力弱 | 子 agent 第 1 轮 #13 | 已补“仅 cookie 行→null”断言；约束类测试保留为静态守卫（见 `verification.md` 任务 1.3 备注） |
| [SUGGESTION][引入] `detail_region` 命名、placeholder 未提短链、提交后未清空输入框 | 子 agent 第 1 轮 #14 | 已修复：改为 `detailRegion`、placeholder 增加 `b23.tv 短链`、创建成功清空输入框 |

**门禁提示**：CRITICAL 3 条、WARNING 8 条、SUGGESTION 3 条（初检）；修复后 0 CRITICAL，1 项 WARNING 与 1 项 WARNING 因真机配置依赖保留为阶段小结“未解决”，其余全部关闭。

## 回归验证

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| Lint | `npm run lint` | 通过：退出 0 | `eslint .` |
| 类型检查 | `npm run typecheck` | 通过：退出 0 | `tsc --noEmit -p tsconfig.json` |
| 全量测试 | `npm test` | 通过：17 文件 211/211（基线 134 全过，本变更新增 77） | 修复阶段新增 9 项测试（递归差集、killChild、端口关闭、短链 p 校验、无字幕/parse 失败、磁盘 attempt 递增等） |
| 构建打包 | `npm run make` | 通过：退出 0，生成 zip | 修复后复跑 |
| 真实启动关闭 | 后台 `npm start` + 进程观察 | 通过：运行期 electron 进程 7，终止后 0 | 2026-12-24；启动日志出现 `[App]`，无未捕获异常 |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range f25f6c2..HEAD` | 通过：退出 0 | 含阶段 5 修复提交 `969bb21`，本地提交，未推送/开 PR/合并/发布 |
| 规则清单 | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过：13 个受管文件 `ok`，退出 0 | 2026-12-24 复跑 |

## QA

按用户实际会走的路径检查（静态与自动化覆盖，真实 GUI 由人工验收清单承担）：

| 路径 | 证据 | 结论 |
|---|---|---|
| 输入 BV/URL/短链 → 创建任务 → environment/link/material 自动链 | `tests/integration/task-orchestration.test.ts`、`tests/integration/external-boundary.test.ts`、`tests/unit/stage-worker.test.ts`、IPC security | 通过（fake 注入） |
| 失败/needs_user 展示与重试、单飞 `STAGE_BUSY`、并发创建 | `tests/unit/renderer-task-panel.test.ts`、`tests/integration/ipc-security.test.ts` | 通过（jsdom + fake 注入） |
| 阶段时间戳、`startedAt` 显示、轮询停止 | `tests/unit/renderer-task-panel.test.ts` | 通过 |
| 真实 `bili23` CLI、GUI 登录态、短链展开与 attempt 重试 | `verification.md` 人工验收清单 7 项 | 待用户执行（本地 bili23 config 缺 WBI key，2026-12-23 实测 parse 退出 4） |
| 无障碍 | 任务面板使用原生 `button`/`input`、`role="alert"` 错误区、中文文案与状态标签；未做读屏专项 | 按 VR 流程本变更非界面专项，未跑 vr-accessibility |

## 人工验收清单（CP3）

自动化验证全部以 fixture 与 fake 注入完成，不依赖真实网络与登录态。以下项目必须由用户在本地 `bili23 3.0.0` 配置可用后人工确认：

1. **前置条件**：命令行先跑通 `bili23 --version`、`bili23 --no-color config path`、`bili23 --no-color parse "<canonicalUrl>" --json`；2026-12-23 本机探测中 `parse` 因本地 config 缺 WBI key 退出 4，需先修复本地配置。
2. **环境探测与凭据预检**：选择任务根目录，输入 BV 号创建任务；观察 environment 阶段显示 `bili23 3.0.0`；删除/恢复 `cookie.json` 后确认 `needs_user` 与“运行 `bili23 --no-color login qr` 登录后重试。”指引（不读取 Cookie 内容）。
3. **链接解析与下载**：完成扫码登录后重试 environment，确认 link 写入标题/UP 主/时长，material 在 `<taskRoot>/<taskId>/source/attempt-001/` 生成视频与可选字幕，`task.json.artifacts` 含路径、类型、大小、SHA-256 与 `current` 生命周期；单分 P、无弹幕/封面。
4. **失败可见与重试入口**：断网或令 `bili23` 返回非零退出码，确认任务详情显示阶段名、错误码、原因与下一步动作；`running` 显示“执行中”、等待登录显示“需处理”而非失败；点击“重试”后自动续跑后续阶段；并发请求出现 `STAGE_BUSY` 时在错误区可见。
5. **短链**：输入 `https://b23.tv/<code>` 与 `https://b23.tv/<code>?p=2`，确认创建前探测展开到规范 URL 与目标分 P；探测失败时显示映射错误码且无任务目录产生。
6. **attempt 重试**：令 material 首次失败（保留半成品），确认旧 attempt 标 `partial`；重试后生成 `source/attempt-002`，只有校验成功的 attempt 才把 `paths.source` 指向它并写 `current` 清单。
7. **重启可见性与 Cookie 边界**：重启应用后已完成阶段与失败原因仍可见但不自动执行；检查代码、日志与任务产物不含 Cookie 内容。

**未覆盖范围**：真实 GUI 人工操作未由 Agent 执行；字幕选择/证据分块/任务包、崩溃后跨重启自动恢复执行、进度条与取消按钮、合集批量均不在本变更范围。

## 交付

- **正式规格同步**：`.viberigor/specs/bili23-download/spec.md` 新建（7 条新增需求，Purpose 取自变更原文）；`.viberigor/specs/local-task-workspace/spec.md` 合并（4 条 MODIFIED 需求按用户 2026-12-24 确认整块替换，旧场景 `Unsupported short link` 与 `Create and close task scaffold` 视为本变更有意改写；其余 3 条需求与 Purpose 未动）。同步自检通过：两份规格均只剩 `## Purpose` 与 `## Requirements`，所有需求块与规格变更逐字一致，无同名需求或格式缺陷。
- **变更说明**：接入 `bili23` 3.0.0 的 environment/link/material 自动链；BV/完整 URL 规范化不变，`b23.tv` 短链改为创建前探测展开，探测失败不建任务目录；下载仅目标分 P、写入独立 attempt 目录与 SHA-256 清单，失败可见且可在会话内重试，重试换用新 attempt 目录。凭据边界仍为只判 `cookie.json` 存在性、不读取内容；需本地 `bili23` 配置可用后方可完成 CP3 人工验收 7 项。升级注意：本变更写入真实元数据与 `artifacts`/阶段时间戳（schemaVersion 1 不变），升级后 `task.json` 的新字段按未知字段透传规则处理；外部 CLI 升级须重新验证 `--version`/`config path`/`parse`/`download` 契约与退出码。
- **PR**：未做（用户仅授权本地提交；推送与开 PR 需当次明确同意）。
- **合并**：未做（需用户当次明确同意）。
- **发布**：未做（需用户当次明确同意）。
- **范围外问题**：无待提交条目。
