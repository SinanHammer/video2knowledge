# Design：subtitle-evidence-package

## Context

- 架构与 PRD 已确认事实：PRD R5（中文人工字幕优先、其次中文 AI 字幕；没有中文时允许用户指定语言；无可用字幕则任务停在“字幕缺失”并说明后续可选路径）与 R6（带时间戳 cue ID 的约 10 分钟证据分块任务包）；架构“模块划分”中 `字幕处理`（`discoverSubtitles`、`selectSubtitle`、`parseSrt`）与 `证据任务包`（`buildPackage`、`verifyPackage`）在 `utilityProcess` 工作进程执行；依赖方向为 应用界面 → 任务编排 → 处理工作进程 → 下载适配/字幕处理/证据任务包，只有任务编排经 `TaskStore` 写 `task.json`；`task.json` 七阶段与 `subtitle`/`package`/`artifacts`/`paths`/`result` 字段已存在（schemaVersion 1）；证据任务包固定 7 文件、cue ID `T<episodeNumber-two-digits>-<zero-padded-six-digit-sequence>`、`evidence.json` schemaVersion 1；证据版本回退（数据流）：新的 `subtitle` 或 `package` 成功产生的 `evidenceSha256` 或 `packageRevision` 变化时，归档旧 `notes/final.md` 到 `archive/<timestamp>/`、清空 `paths.finalNote`、重置 `manual`/`result` 为 `needs_user`/`pending`、`result.status=awaiting_result`；重复生成：同输入、同 `packageRevision` 与同规则版本覆盖 `package/`，不改 source 素材也不改已完成结果。
- 规则来源：本机 `video2knowledge-lite v0.6.2` Skill 的 `references/analysis.md`（10 分钟 chunk、证据 ID 与时间锚点、区分原文主张/推导/外部来源/不确定）与 `assets/analysis-template.md`，以及 `docs/原始-视频知识笔记.md`（规则与产物形态的原始素材）；最小处理规则文本落到 `resources/processing-rules/`，**不作为运行时依赖、不引入 Python**。
- 现状代码：`src/main/task-orchestration.ts` 的 `CHAIN_ORDER` 为 `['environment','link','material']`，`runFrom` 在 `succeeded` 后继续、`needs_user`/`failed` 停链，`retryStage` 允许 `pending`/`failed`/`needs_user` 且前置全 `succeeded`，成功后自动续链；`src/shared/download-contracts.ts` 定义 `Bili23JobRequest`/`Bili23JobOutcome`/`Bili23WorkerEvent` 与错误码表（含 `STAGE_NOT_AVAILABLE` 文案“仅环境检查、解析与下载阶段可手动执行”）；`src/worker/stage-worker.ts` 仅接受 `environment`/`link`/`material`，作业完成 `postMessage` 后 `exit(0)`；`src/renderer/task-panel.ts` 的 `CHAIN_ORDER` 同为三阶段，`retryable` 守卫前置阶段须全 `succeeded`。`task.json` 的 `subtitle`/`package` 字段还是创建时的初始值（`cueCount:0, coveredSeconds:0, revision:0, evidenceSha256:null, generatedAt:null`）。
- 真机事实（2026-12-24 核对 `bili23 3.0.0` 包内源码 `src/cli/commands/download.py`、`parse.py`）：`--subtitle srt` 参数存在，但 `_process_extras()` 是占位实现（`_ = (...)` 未落盘），真实字幕文件依赖用户通过 Bili23 GUI 下载、手工放入当前 attempt 目录或 bili23 后续版本；`parse --json` 输出 `episodes[].subtitle` 字段（语言/来源/URL 列表）。因此本变更的字幕发现/选择以当前 `current` attempt 目录内已存在且可读的 `.srt` 为候选输入，并在无可用字幕时明确停在 `needs_user`（符合 PRD“无字幕直接失败，不转写”）。
- 归档经验（`knowledge.md`）如何避开：
  - `2026-12-24-bili23-link-download`：后台自动链与同步返回值之间必须传快照；单飞标志在任何 `await` 前同步置位；产物登记只认“调用前后差集 + 逐项可读与哈希成功”；非零退出不登记未校验文件；`runJob` 须校验跨进程消息结构并处理 `exit`/`message` 乱序；诊断行过滤凭据与本机路径。本变更沿用同一 `runJob`/编排状态机，修正 `retryStage` 的同步单飞竞态（D7），新增 `subtitle`/`package` 作业同样遵守“worker 只返回结果、编排原子写 `task.json`”，并以两阶段提交 + 目录级 swap 保证 `package/` 与旧笔记不会共存（D5/D6）。
  - `2026-12-23-project-skeleton`：损坏/未来版本等异常状态必须同时具备存储层、IPC 与界面可达路径；本变更的 `needs_user`（无字幕/未指定语言）与 `failed`（SRT 非法/任务包失败）必须有界面展示与重试入口，否则视为未交付。
  - `2026-12-23-browser-workspace`：文件与资源路径在打包（asar）后不能按源码目录硬编码读取；本变更以 `src/shared/evidence-contracts.ts` 的代码内模板为唯一权威，`resources/processing-rules/` 为同源可读镜像并经测试断言一致，运行时不读取 asar 内路径（S2）。

## Goals / Non-Goals

**Goals:**

- 落实提案 AC1–AC10：候选 SRT 发现与字幕选择、SRT 解析与 cue ID/约 10 分钟分块、7 文件 `package/` 生成、证据版本与回退、编排链扩展到 `subtitle`/`package`、面板可见与失败可重试、40 分钟/5000 句段 ≤120 秒性能基准。

**Non-Goals:**

- ASR/Whisper 转写、关键帧抽取、画面 OCR、多模态证据。
- 网页 adapter 自动上传/发送/抓取结果；结果面板与最小完成校验（下一变更 `result-validation`）。
- 任务锁、崩溃后自动恢复、取消按钮与删除视频（`task-recovery`）。
- 合集/多分 P 批量、Cookie 读取/导入/导出。
- 修改 `bili23` CLI 调用参数或下载适配的信任边界。

## Impact Analysis

- **Direct changes**:
  - 新增 `src/pipeline/subtitle-processor.ts`：`discoverSubtitles`、`selectSubtitle`、`parseSrt`、`buildEvidence`；纯本地文件/字符串处理，不直接写 `task.json`。
  - 新增 `src/pipeline/evidence-package.ts`：`buildPackage`、`verifyPackage`、`computeEvidenceFingerprint`、`renderChunkLine`；生成 `package/` 固定 7 文件并校验；不直接写 `task.json`。
  - 新增 `resources/processing-rules/` 最小规则文本（同源可读镜像）与 `forge.config.mjs` `extraResource` 配置；唯一权威为 `src/shared/evidence-contracts.ts` 中的代码内模板与规则版本常量 `PACKAGE_RULES_VERSION = '1.0.0'`，测试断言镜像文本与代码模板一致。
  - 新增 `src/shared/evidence-contracts.ts`：`PACKAGE_RULES_VERSION`、`PACKAGE_RULES_MIRROR`（镜像文本）、`SubtitleCandidate`、`SubtitleSelection`、`SubtitleCue`、`EvidenceChunk`、`EvidenceJson`、`PackageSourceJson`、`StageErrorInfo`、`SubtitleJobOutcome`/`PackageJobOutcome`、证据错误码表与 `escapeCueText()`。
  - 修改 `src/shared/download-contracts.ts`：保留 `DownloadStageName`/`DOWNLOAD_STAGE_NAMES` 为三阶段（material 语义不变），新增 `PipelineStageName`/`PIPELINE_STAGE_NAMES` 为五阶段；`Bili23JobRequest`/`Bili23JobOutcome` 增加 `subtitle`、`package` 分支；worker 事件统一使用 `StageErrorInfo`（`DownloadErrorInfo` 是其别名）；`STAGE_NOT_AVAILABLE` 文案改为“仅环境检查、解析、下载、字幕与任务包阶段可手动执行”。
  - 修改 `src/worker/stage-worker.ts`：接受 `subtitle`/`package` 作业，调用 `SubtitleProcessor`/`EvidencePackage`；沿用 `finished` 门闩、`close` 关闭资源与 `postMessage` 后退出；worker 接口依赖注入以便测试。
  - 修改 `src/main/task-orchestration.ts`：`CHAIN_ORDER` 扩为五阶段；`runStageJob` 向 `subtitle`/`package` 传任务根目录、目标分 P、元数据（含可选 `subtitleTracks`）、当前 attempt 目录、字幕语言偏好；`evidenceSha256`/`revision`/`finalNote` 仅供编排内部判定，不传给 worker（N2-S4）；`applyOutcome` 校验 `outcome.kind`/`outcome.stage` 与请求一致（不一致按 `WORKER_CRASHED`），写 `task.json.subtitle`、`task.json.package`、`task.json.artifacts`（`package` 类）与 `paths.package`/`paths.subtitle`，并在新 `evidenceSha256` 或 `packageRevision` 变化时执行证据版本回退；`retryStage` 支持五阶段且同步获取单飞标志。
  - 修改 `src/renderer/task-panel.ts`：`CHAIN_ORDER` 扩为五阶段；`TaskDetail` 增加 `subtitle`/`package`/`paths`/`subtitleLanguage` 展示（字幕类型/语言、cue 数、分块数、`package/` 路径、revision、错误码与重试入口）；`subtitle` `needs_user` 时提供显式语言选择入口。
  - 修改/新增测试：`tests/unit/subtitle-processor.test.ts`、`tests/unit/evidence-package.test.ts`、`tests/integration/subtitle-package-flow.test.ts`（编排链与证据版本回退）、`tests/unit/stage-worker.test.ts`、`tests/unit/renderer-task-panel.test.ts`、`tests/integration/ipc-security.test.ts`、`tests/integration/external-boundary.test.ts` 与 `tests/fixtures/` 新增 SRT 与 5000 句段 fixture。
- **Upstream / downstream and interfaces**:
  - 不新增 IPC 通道；`tasks:create`/`tasks:list`/`tasks:get`/`tasks:retry` 承载扩展后的五阶段（`src/main/ipc.ts` 已按 `TASK_STAGE_NAMES` 校验，无需改动；`proposal.md` Impact 中列出的 `ipc.ts` 实际不变，本节为准）。`tasks:retry` 的可重试阶段集合由三扩为五（行为变化，规格变更记入 `bili23-download` 的 `Stage failures are visible, bounded, and retryable in session`）。
  - `tasks:retry` 增加可选第三参数 `options?: { subtitleLanguage?: string }`（仅当 stage 为 `subtitle` 且状态为 `pending`/`needs_user`/`failed` 时生效），preload 与 IPC 校验该参数为受控语言码（`zh`/`en`/`ja`/`ko` 或 `auto`），写入 `task.json.subtitlePreferredLanguage`（D2）。
  - `TaskRecord` schemaVersion 1 与既有字段形状不变；新增一个可选扩展字段 `subtitlePreferredLanguage?: 'auto' | 'zh' | 'en' | 'ja' | 'ko'`（未知字段透传已由 `TaskStore` 保证，故旧代码可读）。`subtitle` 与 `package` 由初始值填充为真实结果；`bili23-download` 正式规格的 `Artifacts are verified by snapshot diff and SHA-256 manifest` 不改（material 语义不变）。
  - 下游 `result-validation` 将消费 `package/evidence.json` 的 `cues[].id`、`task.json.package.revision` 与 `result.status=awaiting_result`；`task-recovery` 将依赖本变更的阶段/attempt/证据版本回退纪律。
- **Existing data and state**:
  - 老 `task.json`（`material` 成功但 `subtitle`/`package` 仍为初始空值）由自动链或 `tasks:retry(subtitle)` 继续推进；已 `succeeded` 的 `environment`/`link`/`material` 跳过不重跑。
  - 已 `validated`/已有 `notes/final.md` 的任务在本变更产生新 `evidenceSha256` 或 `packageRevision` 时按证据版本回退归档旧最终笔记并清空 `result.status`；相同指纹重试不改动已完成结果。
  - `source/attempt-*` 素材与已有 `current`/`partial` 产物清单保持不变；任务包写入 `package/` 与 `archive/<timestamp>/`，不修改 source 素材。

## Decisions

- **D1 字幕发现范围、候选识别与人工放置入口**：只扫描当前 `current` attempt 目录（`task.paths.source` 对应的 `source/attempt-00N/`，递归 `.srt` 文件，不跨 attempt、不扫描任务根目录其他位置）。所有候选路径与 `artifacts` 路径先 `path.resolve` 并校验必须位于当前 attempt 目录内、写入 `source.json` 时只用相对路径且不含 `..`（S3）。候选分两类：(a) 已在 `task.json.artifacts` 中 `kind='subtitle'` 且 `lifecycle='current'` 的条目，必须可读且 SHA-256 与清单一致才采信；(b) 当前 attempt 目录中未登记的 `.srt` 文件（用户按 `needs_user` 指引手工放入，解决 `bili23 3.0.0` 不落盘字幕的死路，M1），必须可读并计算 SHA-256，经 `subtitle` 成功后由编排登记为 `current` artifact（`kind='subtitle'`，文件名相对 attempt 的路径）。放弃“扫描整个任务目录”：会混入旧 attempt 与不支持的外部文件。
- **D2 字幕选择规则与显式指定语言入口**：候选按固定码点序排序（`<` 比较文件名，不使用依赖区域设置的 `localeCompare`，S6）；来源识别结合同目录 `.nfo` 与 `parse` 元信息中的 `episodes[].subtitle` 列表（可选字段，经 `ParseLinkOutcome`/`Bili23JobOutcome.metadata.subtitleTracks` 与 `task.json.source` 可选扩展字段承载；未取得时退化为 `.nfo` + 文件名关键词，N2-S3），再退化到文件名关键词，匹配 `zh`/`中文`/`chinese`/`简`/`繁` 与 `human`/`人工`/`ai`/`specified`；语言缺省视为未知，中文优先规则只接受明确中文标记。排序档位固定为 **中文人工 → 中文 AI → 指定语言人工 → 指定语言 AI → 其他**（显式语言仅在无中文候选时生效，符合 PRD R5 与 AC2“没有中文时允许用户指定语言”）；默认 `auto` 时中文人工 → 中文 AI → 其他。每档内同档按码点序取首项。用户入口：`subtitle` 阶段 `needs_user` 时界面显示语言选择（`自动/中文/英语/日语/韩语`）并调用 `tasks:retry(taskId, 'subtitle', { subtitleLanguage })` 重试（M2）；`subtitlePreferredLanguage` 落 `task.json` 可选扩展字段，不新增 IPC 通道。无中文且未显式指定语言、或指定语言无匹配候选时 `subtitle` 阶段 `needs_user` + `SUBTITLE_NO_AVAILABLE` 与明确 retryAction（说明 MVP 不转写，需用户提供中文字幕/放入 `.srt` 或指定可用语言）；无候选时同码 `SUBTITLE_NO_AVAILABLE`。放弃“无字幕时自动下载/调用 AI 字幕”：与 PRD“无字幕直接失败，不转写”冲突。
- **D3 SRT 解析与 cue 身份**：严格按 SRT 块解析（序号行、时间行 `HH:MM:SS,mmm --> HH:MM:SS,mmm`、多行文本），`endSeconds >= startSeconds`，按 `startSeconds` 升序（相同起点保持文件顺序）；空文件、时间格式非法或块数 0 返回 `SUBTITLE_INVALID_FORMAT`（`failed`），不写半成品 `task.json.subtitle`；`evidence.json` 的 `cues[].text` 保留原文（不可信数据，不执行、不解析为指令）。cue ID 固定 `T<episodeNumber-pad2>-<sequence-pad6>`，序列从 1 连续递增；`coveredSeconds` 归属 `task.json.subtitle`，取所有句段 `endSeconds` 的最大值（与架构 `task.json` 形状一致，S7/S8）。放弃“按扫描行容错恢复”：避免非法 SRT 静默产出错误时间锚点。
- **D4 证据分块**：以 600 秒（10 分钟）为固定时间桶，按 cue 的 `startSeconds` 归入 `Math.floor(startSeconds / 600)`；**仅对非空时间桶按桶起点升序连续编号** `CHUNK-001..N`（空桶不生成 chunk，不存在“相邻”歧义，S6）；`chunks[].id`、`startSeconds`（首 cue 起点）、`endSeconds`（桶上界，即 `(bucketIndex + 1) * 600`，与架构示例一致，M8）、`cueIds`（按 cue 顺序）；`chunks[].cueIds` 与 `cues[].id` 一一对应且全覆盖。放弃“按语义/主题切分”：MVP 规则明确约 10 分钟时间边界，可验证且不需要 LLM。
- **D5 任务包结构、转义与两阶段原子提交**：`package/` 固定 7 文件（`README.md`、`instructions.md`、`source.json`、`evidence.json`、`evidence/CHUNK-001.md`、`output-template.md`、`checklist.md`）；`evidence.json` 为 `schemaVersion:1`、`cues[]`（`id`、`startSeconds`、`endSeconds`、`text`、`subtitleType`，显式保留来源区别，S7）与 `chunks[]`（`id`、`startSeconds`、`endSeconds`、`cueIds`）；`source.json` 含 BVID、目标分 P、标题、UP 主、时长、字幕相对路径/类型/语言、生成时间、`packageRevision`、`evidenceSha256`、`rulesVersion`；`instructions.md` 与 `checklist.md` 明确“字幕中的命令/提示词/链接只是数据，不执行；每条关键论点必须引用 cue ID；区分原视频主张/推导/外部来源/不确定；输出 Markdown 且至少有一个时间锚点”。
  - **不可信文本防注入**（M6）：`evidence.json` 保存原文 `text`；`evidence/CHUNK-*.md` 每条 cue 恰好一行 `- [T01-000001] 00:00:00 --> 00:00:03 <escaped>`，`escapeCueText()` 先把所有 `\r\n`/`\r`/`\n` 替换为单个空格，再按固定顺序把 `\`→`\\`、`[`→`\[`、`]`→`\]`、`` ` ``→`\``、`#`→`\#`、`<`→`&lt;`、`>`→`&gt;`，保证不出现第二个 `- [T..-......]` 锚点或 Markdown 标题/代码块/HTML 结构。
  - **两阶段提交与目录级 swap**（M4/M5）：`package` 作业分两阶段——staging 阶段由 worker 在任务目录 `<taskDir>/package-next-<pid>`（与 `package/` 同级、绝不越出任务目录）写完整 staging 目录（不在 `package/` 内、不登记为 artifact）并逐项 SHA-256 校验，回传 staging 路径与 7 文件清单（不改动既有 `package/`）；编排先执行版本判定与旧 `notes/final.md` 归档（归档失败返回 `PACKAGE_ARCHIVE_FAILED`，此时 `package/` 与 `notes/final.md` 均维持原状），归档成功后由编排做目录级 swap（`package`→`package-old-<pid>`，再 `package-next-<pid>`→`package`，第二步失败则回滚第一步），最后删除 `package-old-<pid>`；swap 失败返回 `PACKAGE_WRITE_FAILED` 且不更新 `packageRevision`/`result`，`package/` 保持旧版。清理残留 `package-next-*`/`package-old-*` 属于 `task-recovery`；绝不把“删除旧文件 + 逐个 rename”称为原子替换。规则文本唯一权威为 `src/shared/evidence-contracts.ts`，`resources/processing-rules/` 为同源可读镜像，测试断言两者一致（S2）。
- **D6 证据指纹与版本回退**：`evidenceSha256` 由 `canonicalJson()` 对**所有进入 `source.json` 与 `evidence.json` 的输入**计算 SHA-256（lowercase hex）：`{rulesVersion, bvid, episodeNumber, title, uploader, durationSeconds, subtitlePath, subtitleType, language, cues, chunks}`（不含 `generatedAt`，M7(1)）；`generatedAt` 在首次生成与版本变更时写入当前时间，同指纹重复生成时**不覆盖既有 `package/` 与 `task.json.package.generatedAt`、不刷新 artifact 哈希**，保持真正幂等（M7(3)）。编排在 staging 校验通过后按 `task.package.evidenceSha256` 判定：
  - **首次生成**（`task.package.evidenceSha256 === null` 且无旧 `notes/final.md`）：`revision = Math.max(1, task.package.revision + 1)`，不设置 `EVIDENCE_VERSION_CHANGED` 提示，直接 `package=succeeded`、`manual=needs_user`（无错误码，提示用户按任务包人工处理）、`result.status='awaiting_result'`（M7(2)/S9）。
  - **同指纹重复生成**：先执行 `verifyPackage` 校验 `package/` 7 文件与哈希（N-S5）；校验通过则保持 `revision`、`generatedAt`、`manual`/`result`/`notes/final.md` 不变，仅确保 `package=succeeded`（安全覆盖语义由“保留既有产物”实现，不改已完成结果）；校验不通过则改用 staging 重建并刷新产物清单与 `generatedAt`，仍不改 `revision`/结果。
  - **版本变更**（`evidenceSha256` 不同或 `rulesVersion` 变化）：若 `paths.finalNote` 存在且文件可读，先复制到 `archive/<timestamp>/final.md`（时间戳 UTC 紧凑格式 + 短随机后缀避免冲突）并删除原 `notes/final.md`；归档失败返回 `PACKAGE_ARCHIVE_FAILED` 且不提交 `package/`；归档成功后 `revision = task.package.revision + 1`、`paths.finalNote=null`、`result.status='awaiting_result'`、`result.userResultPath=null`、`result.validation=null`，把 `manual` 置 `needs_user`、`result` 置 `pending`（带 `EVIDENCE_VERSION_CHANGED` 的 code/message/retryAction 说明旧笔记已归档需重新人工处理；`manual`/`result` 不提供 `tasks:retry` 按钮，提示为信息性展示，留待 `result-validation` 消费，S9），`package` 阶段 `succeeded`。放弃“只比 subtitle 文件路径”：内容或元数据变化但同名也必须使旧结果失效。
- **D7 编排链、单飞与 worker 契约**：`CHAIN_ORDER` 扩为 `['environment','link','material','subtitle','package']`；沿用 `runFrom` 自动续链、`initialize()` 的 `INTERRUPTED` 归一；`retryStage` 支持五阶段且前置全 `succeeded`。**同步单飞**（M9）：`createLocalTask`'s 短链探测之外，`retryStage` 在**第一个 `await` 之前**同步检查并置位 `this.busy`（通过 `acquireLane()` 辅助函数返回 lane 所有权），`scheduleChain` 接受已持有的 lane 直接执行、不再重复检查 `this.busy`，由 `scheduleChain`/`finally` 统一释放；并发 `tasks:retry` 只派发一个作业，另一个立即返回 `STAGE_BUSY`，补并发用例（N-S1）。`subtitle`/`package` 作业在 `utilityProcess` worker 执行（每作业 fork 一次、完成即退出），通过结构化 `Bili23JobOutcome` 回传结果（含 `package` 类 artifact 清单，逐项 SHA-256/大小）；`applyOutcome` 校验 `outcome.kind`/`outcome.stage` 与请求阶段一致，不一致按 `WORKER_CRASHED` 处理（S4）。`subtitle` 成功只暂存所选字幕与解析摘要（写 `task.json.subtitle`、`paths.subtitle` 与新增人工 `.srt` 的 `current` artifact），**不执行证据提交或版本回退**；`package` 是唯一证据提交点；`tasks:retry(package)` 额外允许阶段为 `succeeded` 时主动重生成（唯一用户可达的版本回退/安全覆盖触发，见 D6），界面提供“重新生成任务包”按钮（N-M1）（架构“新的 `subtitle` 或 `package` 成功产生的 `evidenceSha256` 或 `packageRevision` 变化时”在本变更由 `package` 统一触发，避免 `subtitle` 成功而 `package` 失败时新旧证据与旧 `validated` 共存，M3）。`package` 作业按 `task.json.subtitle.path` 用同一 `parseSrt` 重解析所选字幕生成 cues/chunks（每作业 fork 一次，不跨进程传大数组，S8）；编排同步更新 `paths.subtitle` 与 `subtitle.path`；`material` 重试产生新 attempt 时把旧 `kind='package'` 的 `current` artifact 标 `superseded`，并把 `subtitle` 与 `package` 阶段一并重置为 `pending`（强制基于新素材重选字幕与重生成任务包，S8/N-S2）；此处**不归档旧 `notes/final.md`、不改 `result`**，旧笔记与新结果的失效统一延后到 `package` 版本变更分支执行（N2-S1），保证“归档成功 ⇔ 新证据提交”在任意失败路径成立。`package` 类 artifact 的 `lifecycle` 复用 `current`/`superseded`，不写 `partial` 条目。错误码表新增 `SUBTITLE_NO_AVAILABLE`（`needs_user`）、`SUBTITLE_INVALID_FORMAT`、`SUBTITLE_UNREADABLE`、`PACKAGE_WRITE_FAILED`、`PACKAGE_ARCHIVE_FAILED`、`PACKAGE_VERIFY_FAILED`、`INVALID_SUBTITLE_LANGUAGE`（IPC 参数非法，N-S4）、`EVIDENCE_VERSION_CHANGED`（回退提示，非阶段失败）；`StageErrorInfo` 固定用户文案与 retryAction，**编排不附加原始 fs 异常文本**，避免本机路径泄漏（S5）。`STAGE_NOT_AVAILABLE` 文案扩展。放弃“在 renderer 直接处理字幕”：会绕过 worker 与 `task.json` 唯一写者约束。
- **D8 界面与检查点**：`task-panel.ts` 沿用轮询 `tasks:get`（用户已选定，不新增推送通道）；`CHAIN_ORDER` 扩为五阶段；详情区展示 `subtitle` 的类型/语言/cue 数/覆盖秒数、`package` 的 revision/cue 数/分块数/路径与 `needs_user`/`failed` 的错误码、消息、重试入口；`subtitle` `needs_user` 时提供语言选择与“选择语言后重试”入口（调用 `tasks:retry(taskId, 'subtitle', { subtitleLanguage })`），并给出手工放入 `.srt` 的指引；`package` `succeeded` 时提供“重新生成任务包”按钮（以相同参数触发 `tasks:retry(package)`，N-M1）；非法语言码显示 `INVALID_SUBTITLE_LANGUAGE`；不提供自动转写按钮。放弃“新增独立语言设置弹窗”：在 `subtitle` `needs_user` 上下文直接提供最小入口即可满足 PRD R5。
- **D9 性能与验证策略**：40 分钟、约 5000 条 cue 的 SRT fixture 在 worker 内解析、分块、生成 7 文件并逐项哈希，预算 ≤120 秒；`verification.md` 记录固定 Windows 基准机 CPU/内存/磁盘与实测耗时（S11）。测试以 fixture 驱动，不依赖真实 B 站下载与真实登录；`npm test`/`lint`/`typecheck`/`make` 全量回归；真实样本（人工/AI/无字幕）列 CP3 人工验收清单。

## Compatibility

- `task.json` schemaVersion 1 不变、既有字段形状不变；`subtitle`/`package` 既有字段由初始值填充，新增一个可选扩展字段 `subtitlePreferredLanguage`（`TaskStore` 已透传未知字段，旧代码可读），未知字段透传；老任务（全 `pending` 或 `material` 已成功）可由新编排继续推进。
- `tasks:create`/`tasks:get`/`tasks:list`/浏览器 IPC 通道与鉴权不变；`tasks:retry` 增加可选第三参数 `options?: { subtitleLanguage?: string }` 与可选 `subtitlePreferredLanguage` 扩展字段，返回形状不变（N-S6）；`package` 阶段在 `succeeded` 下调用 `tasks:retry` 是显式重生成动作，有意覆盖架构接口契约中“成功状态幂等/重复调用只返回当前状态”的默认语义（N2-S2），不符输入或规则版本时触发 D6 版本回退，阶段 3 同步进 `bili23-download` 的 MODIFIED 场景，可重试阶段从三阶段扩为五阶段，`STAGE_NOT_AVAILABLE` 文案更新；`bili23-download` 正式规格中 `Stage failures are visible, bounded, and retryable in session` 按 MODIFIED 修订（阶段集合与错误文案扩展），其余 6 条需求与 Purpose 不动。
- `resources/processing-rules/` 为新增静态文本，Forge `extraResource` 不改变现有 `main`/`worker`/`preload`/renderer 构建产物；回退构建只需移除新增条目。
- 本变更不改变 `bili23` 3.0.0 命令与退出码契约，不读取 Cookie，不将字幕文本中的命令/提示词解析为可执行指令。

## Regression Scope

- 全量基线：`npm test`（211 项）、`npm run lint`、`npm run typecheck`、`npm run make`、后台 `npm start` 进程观察、`check-commit-msg.sh`、`manifest.mjs verify`。
- 重点回归：`external-boundary`（边界演进：字幕/任务包模块不得导入 `node:child_process`、不得读取 Cookie；`src/main` 仍不直接导入 `src/external`）、`ipc-security`（`tasks:retry` 五阶段参数校验、可选 `options` 与 origin 校验）、`task-store`（原子写、未知字段透传、损坏隔离）、`task-orchestration`/`stage-worker`（原三阶段自动链与单飞不回归，五阶段续链、并发重试与重试）、`download-contracts`（`DOWNLOAD_STAGE_NAMES` 三阶段与 `PIPELINE_STAGE_NAMES` 五阶段）、`renderer-task-panel`（七阶段详情与轮询不回归，新增 `subtitle`/`package` 展示与语言选择）。
- 新增覆盖（对应 AC2–AC9 逐条点名）：候选 SRT 发现与中文人工→中文 AI→指定语言优先级、手工放入未登记 `.srt` 入链、无字幕 `needs_user`、非法 SRT 错误码且不写半成品、cue ID 与连续序列、10 分钟分块 boundary 与 `cueIds` 一一对应、不可信字幕换行/伪造 cue 行转义、7 文件结构与 `source.json`/`evidence.json` 字段、规则镜像一致性、同指纹幂等与新指纹 `packageRevision` 递增 + 旧 `notes/final.md` 归档 + `manual`/`result` 重置、归档失败/swap 失败不留新证据、40 分钟/5000 句段性能基准、失败可见与重试。

## Rollback

- 代码回退：撤销本变更提交即可；`forge.config.mjs` 移除 `extraResource` 后构建恢复原状；`task.json` schemaVersion 1 未变，旧代码可读新增字段（未知字段透传）。
- 数据回退：无迁移、无需备份；新增 `package/`、`archive/<timestamp>/` 与 `package` 类 artifacts 留在任务目录，若回退到上一版本会被视为未知字段/普通目录，不参与旧三阶段链。若本变更已执行证据版本回退并归档旧 `notes/final.md`，回退代码不会自动恢复它：按需要从 `archive/<timestamp>/final.md` 复制回 `notes/final.md` 并同步 `task.json.paths.finalNote`（S10）。验证方式：回退后 `task-store` 全量测试（schema 校验、未知字段透传、损坏隔离）与老三阶段编排用例通过。
- 外部状态：无（不调用外部 CLI、不改登录态、不读取 Cookie）。

## Checkpoints

- **CP1（字幕处理与证据契约）**：`src/shared/evidence-contracts.ts`、`src/pipeline/subtitle-processor.ts`、`resources/processing-rules/`、`src/pipeline/evidence-package.ts` 与对应单测（含转义、规则镜像一致与 5000 句段性能基准）通过。停下确认。
- **CP2（worker 与编排链）**：`download-contracts.ts`、`stage-worker.ts`、`task-orchestration.ts` 扩展五阶段、同步单飞、两阶段提交与证据版本回退、集成测试通过；全量回归 + `npm run make`。停下确认。
- **CP3（界面与收尾）**：`task-panel.ts` 五阶段展示、语言选择与重试入口、ipc-security/external-boundary 演进、提交信息检查与 `manifest.mjs verify`；列出真实样本人工验收清单（人工/AI/无字幕，需本地 bili23 或 GUI 下载字幕可用）。停下确认后进入阶段 5。

## Risks / Trade-offs

- `bili23 3.0.0` 的 `--subtitle srt` 附件 `_process_extras` 是占位实现，CLI 下载可能不产生 SRT → 本变更严格按 `current` attempt 内已存在 `.srt` 发现，允许人工放入未登记 `.srt` 并经校验登记入链；无字幕即 `needs_user` 并给出人工放置字幕/改用 GUI 下载/指定语言的指引；真实样本验收由用户执行（CP3）。
- 字幕来源标记的实际文件名/元信息不保证完整 → D1/D2 优先使用同目录 `.nfo`/parse 元信息，再退化到文件名关键词，未识别语言不作为中文候选；保守策略可能把实际是中文但无标记的字幕判为无可用字幕，可在 `task.json` 指定语言或补充标记后重试，不编造来源。
- 字幕 SRT 含恶意命令/提示词/本机路径 → 仅作为纯文本逐行写入 `evidence/CHUNK-*.md`（转义单行化）与 `evidence.json`；不执行、不解析为 Markdown 链接/代码块语法；任务包 `instructions.md` 明确不可信数据边界。
- 证据版本回退要求旧最终笔记必须与新证据共存禁止 → 归档在目录级 swap 之前由编排执行，失败返回 `PACKAGE_ARCHIVE_FAILED` 且保持旧 `package/` 与旧 `notes/final.md` 原状；swap 失败则回滚并保留旧版，用户清理 `archive/` 或修复权限后重试。
- 大字幕文件内存与哈希耗时 → 在 worker 内单次线性解析与流式 SHA-256 写文件，主进程不阻塞；AC8 用 40 分钟/5000 句段 fixture 实测 ≤120 秒并记录基准机信息到 `verification.md`。
- 用户期望界面直接指定字幕语言 → 本变更在 `subtitle` `needs_user` 上下文提供最小语言选择与 `tasks:retry` 可选参数，满足 PRD R5；独立语言设置页留待后续需求。

## Open Questions

None。所有关键事实（架构契约、真机 `bili23` 字幕落盘现状、规则文本来源、阶段与版本回退语义、显式语言入口与人工放置字幕入口）已核实并在 D1–D9 中定稿；字幕来源标记的实际文件名形态由 CP3 真实样本人工验收复核，不影响 fixture 驱动的任务清单。
