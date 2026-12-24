# Design：bili23-link-download

## Context

- 架构已确认并过门禁的事实：任务重活放在 `utilityProcess`（用户已选定，架构“技术栈与选型”）；模块依赖方向为 应用界面 → 任务编排 → 处理工作进程 → 下载适配，只有任务编排经任务存储写 `task.json`；`bili23` 3.0.0 的命令与退出码（0/3/4/5/6/7/8/9/70）契约已在架构“命令行：bili23”核对（不调用 `login status` 作为机器接口）。
- 现状代码：`tasks:create/list/get` 已存在（`src/main/ipc.ts`），任务创建经 `src/main/task-orchestration-seed.ts` → `TaskStore.createTask`；`task.json` 七阶段全部 `pending`；无锁文件、无外部调用。`external-boundary` 测试断言两件事：BV/URL 创建后阶段仍全 `pending`；`task-orchestration-seed.ts` 等文件不导入 `node:child_process`/`node:net`/`fetch`/`bili23`（tests/integration/external-boundary.test.ts 46–68 行）。本变更交付阶段执行后，这两条断言都要按新行为演进（见 D4）。
- 归档经验（`knowledge.md`）如何避开：
  - `2026-12-23-project-skeleton`：IPC 边界只传共享契约类型，不把持久化结构直接泄漏给 renderer（`tasks:get` 按架构契约返回 `TaskState`，类型定义放 `src/shared/`）；损坏/未来版本等异常状态必须同时具备存储层、IPC 与界面可达路径（本变更的 `needs_user`/`failed` 必须有界面展示与重试入口，否则视为未交付）。
  - `2026-12-23-browser-workspace`：Electron 回调参数签名与真实事件形状可能与 mock 不同（测试按真实 `UtilityProcess` 事件形状设计：`message`/`exit`/`spawn`）；生命周期 hooks 在重建分支也要接线。
- 官方文档核实：`utilityProcess.fork` 只能在 `app.ready` 后调用，消息经 `postMessage`/`parentPort`；ASAR 归档被 Node API 视作目录，fork JS 模块不受“asar 内二进制”限制（该限制只影响 `spawn` asar 内的可执行文件；`bili23` 在用户 PATH 上）。
- 真机探测证据（2026-12-23，本机 `bili23 3.0.0`，PowerShell 实测）：
  - `bili23 --version`、`bili23 --no-color config path` 退出 0；config 路径为 `C:\Users\ThinkPad\AppData\Local\Bili23-Downloader\Bili23-Downloader\config.json`，凭据预检取其父目录判断 `cookie.json`。
  - **成功命令的 stderr 非空**（“无法导入 orjson 模块，已回退…”警告）：成功与否只看退出码，stderr 只作失败诊断材料。
  - `parse --json` 对 canonical URL 与 `b23.tv/BV…` 形式均退出 4、stdout 为空，stderr 为 Python traceback（本地 config 缺 WBI key，`enc_wbi` 对 `None` 相加报错，且 traceback 含本机路径）：验证了“诊断信息必须脱敏”，也说明真实 E2E 依赖用户修复本地 bili23 配置；JSON 形状契约仍按架构（来源为已核对包内源码）。
  - 控制台输出为 GBK（乱码可见）：JSON/stderr 解码需 UTF-8 失败后回退 GBK（Node 22.23.3 全量 ICU 的 `TextDecoder('gbk')` 已实测可用；解码器抛错时 `run()` 兜底返回 `BILI23_OTHER` 而不让阶段卡在 `running`）。
  - **待确认**（本机 parse 当前不可用，无法实测）：短链 `p` 参数的取值来源（短链 query 还是 parse 结果）、同一视频各 episode 的 `bvid` 是否相同、parse 是否会出现退出码 5。D8/D3 已按最稳妥写法处理并在阶段 4/人工验收复核。

## Goals / Non-Goals

- Goals：落实提案 AC1–AC12——worker 执行 environment/link/material、退出码映射、attempt 目录与 SHA-256 清单、失败可见与运行中重试、`b23.tv` 短链探测展开、Cookie 边界。
- Non-Goals：字幕选择与解析、任务包生成（下一变更）；`task.lock` 文件与崩溃后“从失败阶段继续”的完整恢复流程（`task-recovery`）；取消按钮与下载进度条；多任务并发队列；Cookie 读取/导入/导出。

## Impact Analysis

直接修改/新增：

- 新增 `src/external/bili23-client.ts`：`probeEnvironment()`、`parseLink(source)`、`downloadEpisode(...)`、`verifyArtifacts(...)` 与退出码映射；`node:child_process.spawn(command, args)`（无 shell、参数数组）；构造参数可注入 `command` 与 `argsPrefix`（生产默认 `bili23`/`[]`，测试注入 `process.execPath` + fixture 脚本路径，避开 Windows 上无 shell spawn `.bat/.cmd` 的 EINVAL 限制）。
- 新增 `src/worker/stage-worker.ts`：`utilityProcess` 入口，接收 `{kind:'probe-short-link'} | {kind:'run-stage', stage, …}` 作业，调用下载适配，经 `process.parentPort.postMessage` 回传结果/错误事件，作业完成后退出；worker 是唯一导入 `node:child_process` 的新业务层。
- 新增 `src/main/task-orchestration.ts`（替代并吸收 `task-orchestration-seed.ts` 的 `createLocalTask`）：任务创建、短链探测接线、阶段状态机推进、自动链与重试；唯一 `task.json` 写者（经 `TaskStore`）。
- 新增 `src/shared/download-contracts.ts`：作业/事件/错误码/产物分类等共享类型；修改 `forge.config.mjs` 主构建 entry 增加 `worker: 'src/worker/stage-worker.ts'`（同构建组多入口，输出 `.vite/build/worker.cjs`）。
- 修改 `src/main/ipc.ts`（新增 `tasks:retry(taskId, stageName)`，`tasks:create` 接编排）、`src/main/index.ts`（编排与 worker 路径接线）、`src/preload/index.ts`（白名单新增 retry）、`src/renderer/task-panel.ts`（运行中轮询 `tasks:get`、`needs_user`/`failed` 展示与“开始/重试”按钮）、`src/renderer/app.ts`、`styles.css` 及对应测试；新增伪造 `bili23` 作业脚本 fixture。
- IPC 说明：提案“环境检查、解析/下载执行与重试”经 `tasks:create` 的自动链与 `tasks:retry` 承载，不新增通道（架构固定通道清单不变）。
- 架构同步（阶段 3 执行）：`architecture.md` 工程约定目标目录新增 `src/worker/`（处理工作进程落点），“命令行：bili23”补记真机探测事实（stderr 非空、GBK、本地 config 依赖）；`local-task-workspace` 正式规格修订三条需求（两条短链需求 + “Task scaffold performs no external work”，见 Compatibility）——第三条已列入本次门禁请用户确认。

调用方与接口影响：

- IPC 只实现架构“固定通道”里已有的 `tasks:retry`；不新增推送通道（界面轮询，用户已选定）。
- `tasks:create` 对 `b23.tv` 输入新增探测行为（返回错误码集合扩展）；BV/URL 输入的创建调用本身不发起外部工作；创建后的阶段执行是编排行为，不属于创建边界。

存量数据与外部状态：

- `task.json`：schemaVersion 1 不变，只填充既有字段（stages 状态/时间戳/attempt/code/message/retryAction、artifacts、`paths.source/video/subtitle`）；老任务（全 `pending`）可被继续推进；未知字段透传。
- 下载产物落在任务目录 `source/attempt-00N/`；失败 attempt 留在磁盘（标 `partial`），无破坏性。
- 外部：调用 `bili23`（PATH 上）发起真实网络下载；不读取 `cookie.json` 内容，仅存在性判断。

## Decisions

- **D1 沿用架构：阶段作业在 `utilityProcess` worker 执行**（架构“技术栈与选型”已确认，非本次决策点）。worker 生命周期为**每作业 fork 一次、完成即退出**；放弃“常驻 worker + 作业队列”：阶段耗时分钟级，fork 开销毫秒级，常驻进程引入作业路由与状态泄漏，回退更难。SHA-256 流式哈希与产物扫描在 worker 内执行，不占主进程事件循环。
- **D2 编排落点 `src/main/task-orchestration.ts`**；worker 只回传结果，编排经 `TaskStore` 原子写 `task.json`——维持“只有任务编排写 task.json、工作模块返回结果”的架构约束。放弃“编排直接 import 下载适配做短链探测”：破坏已确认的依赖方向（编排 → 处理工作进程 → 下载适配）。
- **D3 错误码表**（`src/shared/download-contracts.ts` 固定）：`BILI23_NOT_FOUND`（spawn ENOENT）、`BILI23_VERSION_UNKNOWN`（`--version` 输出不匹配）、`CREDENTIALS_MISSING`（`cookie.json` 不存在）、`CREDENTIALS_REQUIRED`（任意命令退出码 5）、`LINK_PARSE_FAILED`（parse 退出码 4、JSON 不可解析或必需字段缺失）、`EPISODE_NOT_FOUND`（目标 `p` 不在 parse 返回的 episodes 中；与输入规范化的 `INVALID_EPISODE` 是两个码：前者是链接阶段对远端结果的判定，后者是本地 p 参数校验）、`NETWORK_ERROR`（6）、`DISK_FULL`（7）、`FFMPEG_MISSING`（8）、`CONFIG_ERROR`（9）、`BILI23_OTHER`（70 或未知码）、`DOWNLOAD_CANCELLED`（3）、`DOWNLOAD_FAILED`（进程错误/非零未映射）、`ARTIFACTS_MISSING`（差集为空或缺视频）、`ARTIFACT_UNREADABLE`、`WORKER_CRASHED`（worker 未回传结果即退出）；编排层另有 `STAGE_BUSY`（已有作业在跑）、`STAGE_NOT_AVAILABLE`（阶段不属于 environment/link/material）、`STAGE_NOT_RETRYABLE`（前置阶段未成功）、`TASK_NOT_FOUND`。退出码映射**与命令无关**：parse 或 download 退出 5 都映射 `CREDENTIALS_REQUIRED`（真机无法排除 parse 退出 5 的可能，架构退出码表本身是 CLI 级）。每个码配用户消息与 `retryAction`；不暴露堆栈与凭据。
- **D4 阶段推进、重试与并发纪律**：
  - `tasks:create` 调用本身不做任何外部工作，按契约返回 `{task, created}`；创建成功（新建或命中已有任务）后编排**自动启动** environment→link→material 链（PRD 核心流程“输入链接后…下载”），跳过 `succeeded` 阶段，`needs_user`/`failed` 停链。若全局已有作业在跑，创建照常返回、链不启动，任务停留在可启动状态，界面提供“开始/重试”入口——不会出现“任务已建但无入口”的死态。
  - `tasks:retry(taskId, stage)` 允许的状态：目标阶段 ∈ environment/link/material 且状态为 `pending`（作为链起点，“开始处理”）、`failed`、`needs_user`（登录后的恢复入口，AC2/AC7 闭环）；同一任务无任何 `running` 阶段；前置阶段须已 `succeeded`（否则 `STAGE_NOT_RETRYABLE`）。重试 material 创建新 attempt（D6）。重试/启动的阶段成功后，编排自动续跑后续未完成阶段（跳过 `succeeded`，`needs_user`/`failed` 停链）——与创建后的自动链同一语义，恢复一键续跑，无需逐阶段点击。
  - 全局单飞：同一时刻至多一个阶段作业（`probe-short-link` 探测作业不经该守护，可与下载并发）；满足 R2“同一任务不并发运行”。`task.lock` 文件与崩溃后“从失败阶段继续”的完整流程留给 `task-recovery`（roadmap 第 6 项）。
  - 编排初始化时把任务里残留的 `running` 阶段归一为 `failed` + `INTERRUPTED`（不自动续跑）：本变更没有锁文件，重启后内存单飞为空，残留 `running` 是僵尸态；归一保证 AC11“失败原因可见”且与 `task-recovery` 的断点恢复语义一致（那里做完整恢复，这里只防僵尸）。
  - 边界演进（对应 F1）：创建边界语义从“创建后无阶段变化”改为“创建调用本身不发起外部调用”；`external-boundary` 测试更新为：存储/规范化层文件仍不得导入外部能力（静态扫描清单保留 settings/task-store/canonical-url），worker 与其依赖的 `src/external` 层允许 `node:child_process`，orchestration 层允许经 `utilityProcess` 派工；另加静态守卫断言 `src/main` 不直接 import `src/external`（守住 D2 依赖方向）；正式规格 `local-task-workspace` 的 `Task scaffold performs no external work` 在阶段 3 按 MODIFIED 修订（创建不做外部工作 + 阶段执行属编排行为），该修订已列入阶段 2 门禁请用户确认。
- **D5 环境语义与版本记录**：environment 成功 → 阶段 `message` 记录探测摘要 `bili23 <semver>`（AC2“记录版本”的可观察落点；成功阶段 message 复用为摘要，错误时仍是用户错误消息，契约字段不变）；`cookie.json` 缺失 → environment `needs_user` + `CREDENTIALS_MISSING` + retryAction“运行 `bili23 --no-color login qr` 后重试”（架构：等待用户登录用 `needs_user`，不属于中断）；`bili23` 缺失/版本不符 → `failed` + 安装/版本指引（PRD“环境异常”）。凭据存在仅表示“已配置、有效性待解析确认”，真实有效性由 link/download 退出码 5 兜底（link 退出 5 同样 `needs_user`，D3）。
- **D6 material 产物校验**：调用前后对 `source/attempt-00N/` 快照差集；按扩展名分类 `video`（mp4/mkv/webm 等）、`subtitle`（srt）、`metadata`（nfo）；**视频必需，字幕/元数据可选缺失**（`paths.subtitle=null`，字幕缺失的判定属字幕阶段，不在下载阶段失败）；逐项流式 SHA-256 + 大小写 `artifacts`（`current`），失败 attempt 产物标 `partial`。attempt 序号取自现有目录最大值 +1，不混用旧目录；仅校验成功的 attempt 才更新 `paths.source` 并保持旧 `partial` 不动。
- **D7 界面更新采用轮询 `tasks:get`**（用户选定，2026-12-23）：renderer 在存在 `running` 阶段时以 ~1s 间隔轮询，无运行阶段即停；放弃“新增 `task:state` 推送通道”：要改架构固定通道清单并多一套推送管道，收益仅秒级即时性。
- **D8 短链探测**：`tasks:create` 识别 `b23.tv` 输入 → 编排向 worker 发 `probe-short-link` 作业 → 下载适配 `parseLink`（`bili23 --no-color parse "<短链>" --json`）→ 目标分 P 优先取短链 URL 的 `p` query（缺省 1）【待确认：以阶段 4 真机探测复核】；episode 取 `episodes.find(e => e.number === p)`，缺失时回退 `episodes[0]` 仅当 `p===1`，否则 `EPISODE_NOT_FOUND`；`bvid` 取该 episode 的 `bvid`【待确认：各 episode 的 bvid 是否恒同】，拼 `https://www.bilibili.com/video/<BVID>?p=<N>` 后走现有 `canonicalizeVideoInput` 校验；元数据（title/uploader/duration）不在创建期落盘，由 link 阶段对 `canonicalUrl` 正式 parse 后写入，保持 link 阶段是元数据唯一权威。探测失败返回 D3 错误码，不创建目录。
- **D9 输出解码与错误信息脱敏**：stdout/stderr 先按 UTF-8 严格解码，出现替换符或解码失败时回退 `TextDecoder('gbk')`（真机证据：控制台 GBK、成功命令 stderr 也有 orjson 警告）。成功判定只看退出码 + 产物校验，stderr 不参与成功判定。`message` 由应用按退出码生成；失败时诊断信息仅附 stderr 末条非空行（截断 200 字符、去控制字符、丢弃含 `cookie`/`credential` 字样的行——真机 traceback 含本机路径，验证了脱敏必要性）。放弃“转发完整 stdout/stderr”：架构不保证下载器人类可读输出，且可能夹带本机路径。
- **D10 由执行者决定的取舍**：(a) 不做下载进度条与取消按钮——PRD 只要求显示当前阶段，stdout 人类格式不保证，取消归 `task-recovery`；界面在下载中显示阶段 `startedAt` 防“卡死”误判。(b) `tasks:retry` 对 environment/link/material 之外的阶段返回 `STAGE_NOT_AVAILABLE`——守卫而非预埋。(c) attempt 内文件名由外部工具决定，界面显示产物相对路径不承诺具体文件名（架构 98 行“不保证”）。
- **D11 阶段 5 审查修复**：(a) `createLocalTask` 返回创建时刻的 `TaskRecord` 快照，避免自动链已把 `environment` 置 `running` 时 IPC 摘要与界面状态错位；renderer 创建任务后主动刷新当前详情并清空输入框。(b) `Bili23Client` 对 Windows `bili23` 启动使用 shell 命令行（逐参安全引用，避免 `.exe` 被当成 `.bat` 的 EINVAL）、递归快照差集、未读文件不返回未校验 partial、诊断行过滤本机路径；(c) `stage-worker` 监听 `parentPort` `close` 并尽力 `kill()` 子进程，作业完成后置 `finished` 防止端口关闭重复派工；(d) `runJob` 校验事件结构并对 `exit` 早于 `message` 的竞态留 50ms 宽限；(e) `nextAttemptNumber` 结合磁盘 `source/attempt-*` 目录取最大号，单飞获取前置同步完成；(f) 删除未接线的 `continueTask`。

## Compatibility

- `task.json` schemaVersion 1 不变、无结构增删，未知字段透传；本变更只填充既有字段（版本记录进 stage.message，见 D5）。
- `tasks:create` 对 BV/URL 的创建调用行为与错误码不变；`b23.tv` 从 `UNSUPPORTED_SHORT_LINK` 改为探测展开，错误码集合按 D3 扩展。
- 正式规格 `local-task-workspace` 阶段 3 修订三条需求（前两条已在提案 Modified Capabilities；第三条为本次门禁新增确认项）：`Supported video identifiers are normalized locally`（新增 `b23.tv` 短链经临时探测展开）、`Unsupported or ambiguous inputs are rejected`（`b23.tv` 不再返回 `UNSUPPORTED_SHORT_LINK`）、`Task scaffold performs no external work`（创建调用不做外部工作，创建后的阶段执行属编排行为）；同时为 `Task creation writes the initial seven-stage record` 的场景补时间限定（以创建写入时刻/返回记录为准），避免与自动链竞态误读。
- 老 `task.json`（七阶段全 `pending`）可被编排正常推进（回归用例 F8，见 Regression Scope）；残留 `running` 在编排初始化时归一为 `failed`/`INTERRUPTED`（D4）。
- `bili23-downloader` 按 3.0.0 命令/退出码适配；升级依赖须重验（架构 338 行）。

## Regression Scope

- 全量现有基线：`npm test`（134 项）、`npm run lint`、`npm run typecheck`、`npm run make`。
- 重点回归：`external-boundary`（按 D4 演进：BV/URL 创建调用无外部工作、`b23.tv` 输入触发探测且探测失败不建目录、静态导入扫描清单更新）、`ipc-security`（`tasks:retry` origin 校验与参数校验）、`task-store`（原子写、损坏/未来版本不受影响）、`canonical-url`、`renderer-task-panel`（七阶段详情不回归）、settings 通道与浏览器面板不回归。
- 新增覆盖（对应验收条件逐条点名）：AC2 版本输出 `bili23 <semver>` 匹配并写入 stage.message、凭据预检只判断 `cookie.json` 存在性（注入 fs spy 断言未读取内容）；AC3 parse 元数据落盘、失败不写半成品；AC5 download argv 逐参数断言（含 `--episodes <N>`、`-o` attempt 目录、无弹幕/封面参数）；AC6 差集扫描、SHA-256/大小清单、`partial`/`current` 生命周期与 attempt 递增；AC7 全部退出码（0/3/4/5/6/7/8/9/70）经 fixture 覆盖；AC8 `needs_user`/`failed` 展示与 `WORKER_CRASHED` 兜底；AC9 重试状态机（`pending`/`failed`/`needs_user` 放行、`STAGE_NOT_RETRYABLE`、单飞 `STAGE_BUSY`）；AC10 stderr 脱敏单测（含 `cookie` 行过滤）+ 全仓静态扫描无 Cookie 读取 API + `cookie.json` 内容从未被读取的 fs spy 断言；AC11 重启可见性（新编排实例读旧任务、残留 `running` 归一为 `INTERRUPTED`）与老 all-`pending` 记录可推进（F8）；AC12 上述全部落在伪造脚本/fixture 测试上，不依赖真实网络与真实登录。

## Rollback

- 代码回退：撤销本变更提交即可；`forge.config.mjs` 移除 worker entry 后构建恢复原状，无全局配置残留。
- 数据回退：无迁移、无需备份。验证方式（F8）：本变更产出的 `task.json` 仍是 schemaVersion 1 且仅有既有字段，既有 `task-store` 测试（schema 校验、未知字段透传、损坏隔离）在变更后全量通过即证明旧代码可读；新增集成用例反向证明老记录（全 `pending`、无 attempt/artifacts）可被新编排推进。
- 外部状态：无（不写 cookie、不改全局配置）；已下载产物留在 `source/attempt-*`，回退后作为普通目录存在，不参与任何流程。

## Checkpoints

- **CP1（共享契约与外部层）**：`src/shared/download-contracts.ts`、`src/external/bili23-client.ts`（退出码映射、GBK 容错解码、脱敏、注入 command）、`src/worker/stage-worker.ts` + forge worker entry，单元/集成测试通过（fixture 全退出码）。停下确认。
- **CP2（编排与界面）**：`task-orchestration.ts` 状态机/自动链/单飞/初始化归一、`tasks:retry` IPC + preload、renderer 轮询与 needs_user/failed 展示 + 开始/重试；全量回归 + `npm run make`（含打包后 worker 可加载的真实验证）。停下确认。
- **CP3（短链与收尾）**：`probe-short-link` 接线与 `tasks:create` 集成测试；全量回归、提交信息检查、`manifest.mjs verify`；列出真实 GUI 人工验收项（真实 `bili23` 下载需用户本地 config 可用、登录失效指引、重试入口、短链）。停下确认后进入阶段 5。

## Risks / Trade-offs

- `utilityProcess.fork` 打包后（asar）加载 worker 失败 → 官方 asar 文档核实 Node API 视 asar 为目录；CP2 用 `npm run make` 产物真实启动验证；如遇临时文件类限制，回退方案为 `packagerConfig.asar.unpack` 放行 worker 文件（已写入回退路径）。
- GUI 启动的进程 PATH 可能缺少 pip 用户目录，`bili23` 找不到 → `BILI23_NOT_FOUND` 指引文案包含“确认命令行可运行 `bili23 --version`”；真机验收覆盖。
- **用户本地 bili23 config 当前不可用**（2026-12-23 实测 parse 退出 4，缺 WBI key）→ 自动化验证全部走 fixture，不依赖真机 parse；`LINK_PARSE_FAILED` 的 retryAction 包含“检查网络与 `bili23` 配置”；真实 E2E（parse/download/短链）列为用户人工验收前置项（先在命令行跑通 `bili23 parse`）。
- 短链探测的两个事实待确认（`p` 来源、episode `bvid` 同值性）与 parse 退出 5 的可能性 → D8 按“短链 query 优先、episode 按 number 匹配、退出码映射与命令无关”的稳妥写法实现，阶段 4 用真机探测复核，偏差只影响 D8 的取值细节，不改契约。
- Windows 编码（真机证据：GBK 控制台、成功命令 stderr 非空）→ D9 的 UTF-8 优先 + GBK 回退解码、退出码判定，不依赖 stderr 内容判成败。
- 应用退出留下孤儿 `bili23` 进程继续写 attempt-001 → worker 在 `parentPort` `close` 时调用 `Bili23Client.killChild()` 尽力 `kill()` 子进程（D11(c)）；残余风险由 attempt 隔离兜底（重试写 attempt-002），`task-recovery` 归一 `running`。
- parse 返回的 episodes 缺必需字段（架构 98 行不保证画质数组完整性，episodes 字段按已核对契约要求）→ 必需字段缺失按 `LINK_PARSE_FAILED` 处理，不写半成品元数据。
- 大文件哈希耗时 → 在 worker 内流式计算，主进程不阻塞；40 分钟视频为秒级，不计入 2 分钟本地处理预算（预算从字幕阶段起算）。
