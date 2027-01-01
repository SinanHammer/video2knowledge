# Verification

- 任务起点提交：`9fa08ca`（执行段 51 开始前的最新提交）。
- 测试基线：`npm test` 58 文件 945 项（942 通过 / 3 跳过 / 0 失败），`baseline.md` 基于 `a51555d`。
- 说明：开发期间同一工作区并行进行执行段 50（`package-full-skill-single-prompt`），其提交 `56e58d4..8eef6bc` 改动了任务包文件集合（7 → 21 文件）、提示词与浏览器面板，并把本变更对 `src/shared/evidence-contracts.ts`、`tests/unit/evidence-contracts.test.ts`、`tests/unit/renderer-browser-panel.test.ts` 的改动混入其提交；本变更其余改动单独提交。本文件的验收证据以本变更相关文件为准，并行未完成改动导致的失败单独列出。

## 阶段 4 任务验证

| 任务 | 实际命令 | 结果 |
|---|---|---|
| 1.1 设置 schema/store 三字段 | `npx vitest run tests/unit/settings-schema.test.ts tests/unit/settings-store.test.ts` | 2 文件 12 passed（2 + 10） |
| 1.2 进阶设置页三输入与重置 | `npx vitest run tests/unit/renderer-settings-panel.test.ts` | 11 passed |
| 1.3 设置 IPC 与 preload 兼容 | `npx vitest run tests/integration/settings-flow.test.ts tests/integration/ipc-security.test.ts` | 8 + 26 = 34 passed（4.2 后 `ipc-security` 扩为 26） |
| 2.1 ASR 错误码与字幕提示文案 | `npx vitest run tests/unit/evidence-contracts.test.ts` | 7 passed（本任务相关错误码/文案断言全过；文件另含并行提交 `ebdd197` 增加的 2 条 Skill 资源用例） |
| 2.2 安装脚本与 CLI | `npx vitest run tests/unit/funasr-caption-cli.test.ts`；`& 'D:\Git\bin\sh.exe' -c 'bash scripts/setup_models.sh --help'` | 4 passed；脚本 help 退出 0 且无网络安装 |
| 3.1 `FunAsrCaptionClient` 探测 | `npx vitest run tests/unit/funasr-caption-client.test.ts` | 5 passed |
| 3.2 worker `asr-caption` 作业与超时豁免 | `npx vitest run tests/unit/stage-worker-asr-caption.test.ts`；`npx vitest run tests/unit/stage-job-runner.test.ts`；`npx vitest run tests/unit/stage-worker-pipeline.test.ts` | 5 + 17 passed（`stage-worker-pipeline` 任务完成时 5 passed；阶段 5 复跑因并行提交 `214c320` 把任务包从 7 文件改为 21 文件而旧断言失败，属范围外） |
| 4.1 `transcribeWithAsr` 编排 | `npx vitest run tests/integration/funasr-transcription-flow.test.ts` | 10 passed（4.1 时 7 条，6.1 扩为 8 条，阶段 5 补非法格式重试与取消两条） |
| 4.2 固定 IPC 与 preload 窄方法 | `npx vitest run tests/integration/ipc-security.test.ts` | 26 passed |
| 5.1 任务详情「FunASR 转写」按钮与错误展示 | `npx vitest run tests/unit/renderer-task-panel.test.ts` | 126 passed（阶段 5 补 5 个可重试错误码的按钮循环用例 1 条） |
| 5.2 PRD/规则/README/架构/manifest | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify`；`rg -n "MVP 不执行 ASR 转写\|首版不得提前接入 Python/Whisper\|不执行 ASR" .viberigor/artifacts .viberigor/rules .viberigor/specs README.md src` | manifest 13/13 `ok`（`All managed files match the manifest.`）；`rg` 无匹配（退出 1） |
| 6.1 转写 → 字幕 → 任务包端到端 | `npx vitest run tests/integration/funasr-transcription-flow.test.ts`；`npx vitest run tests/integration/subtitle-package-flow.test.ts` | 10 passed；`subtitle-package-flow` 任务完成时 12 passed，阶段 5 复跑因并行 `214c320` 任务包 21 文件断言过期失败（范围外）。本任务未单独提交阶段 4 代码，无法按“换回起点实现”方式验证集成检查；以转写成功/失败/手工 `.srt` 三条路径的端到端断言为依据 |

说明：阶段 4 期间修复了 `transcribeWithAsr` 的 source attempt 目录 bug（ASR 产物落在 `resolveSourceAttemptDir(task)` 对应的当前 source attempt 目录，而不是按 `subtitle` 阶段 attempt 号新建目录）以及测试 harness 缺失 `scriptPath` 导致误报 `ASR_ENV_MISSING` 的问题；`tasks.md`、`design.md`、delta 规格与 proposal 已同步。

## 规格一致性

检查时间：2027-01-01　轮次：第 1 轮（含本轮修复复检）
改动范围：以 `9fa08ca` 为任务起点的工作区改动，本变更相关 24 个文件（排除并行执行段 50 提交的 `src/renderer/browser-panel.ts`、`src/renderer/styles.css`、`src/main/package-prompt.ts`、`src/pipeline/evidence-package.ts`、`src/main/app-resources.ts` 与 `resources/processing-rules/**`；`src/shared/evidence-contracts.ts`、`tests/unit/evidence-contracts.test.ts`、`tests/unit/renderer-browser-panel.test.ts` 的本变更片段已被并行提交带入）
检查方式：主执行者按 `vr-spec-verify` 逐条阅读对照（共享工作区并行执行段 50 正在进行，未启动独立只读环境复核）

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 12 | 12 | 0 | 0 | 0 |
| 需求（新增、修改） | 6 | 6 | 0 | 0 | 0 |
| 需求（删除） | 0 | 0 | 0 | 0（无删除需求） | 0 |
| 需求（改名） | 0 | 0 | 0 | 0（无改名需求） | 0 |
| 场景 | 30 | 30 | 0 | 0 | 0 |
| 设计决定 | 8 | 8 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

### CRITICAL

无（初检发现 1 项已在复检前修复，见下）：

- **C1** 需求「User-triggered FunASR transcription of a current attempt」场景「Transcription failure writes no partial artifacts and remains retryable」与需求「Task detail displays subtitle and package state」：非法/空 SRT 导致 `SUBTITLE_INVALID_FORMAT`，但初版 `ASR_RETRYABLE_SUBTITLE_CODES`（`src/main/task-orchestration.ts:189`）与任务详情按钮条件（`src/renderer/task-panel.ts:3288-3298`）未包含该码，失败后用户无法再次点击「FunASR 转写」，违反“button remains available for another attempt”
  - 位置：`src/main/task-orchestration.ts:189-197`、`src/renderer/task-panel.ts:3288-3298`、`tests/unit/renderer-task-panel.test.ts:2519`、`tests/integration/funasr-transcription-flow.test.ts:653`
  - 归因：实现 → 阶段 4
  - 修法：把 `SUBTITLE_INVALID_FORMAT` 加入 `ASR_RETRYABLE_SUBTITLE_CODES` 与按钮码清单，补 UI 按钮断言与非法 SRT 失败后可再次提交的集成用例，并同步两份 delta 规格的按钮码清单
  - 处理：已修复（加入重试码集与按钮条件、补测试与规格文案，随本变更提交）

### WARNING

无

### SUGGESTION

- **S1** `proposal.md`、`design.md`、delta 规格与 `tasks.md` 中若干「固定 7 文件 `package/`」事实描述与并行提交 `214c320` 后的任务包（21 文件，含 v0.6 Skill 文件）不符
  - 位置：`proposal.md:28,36`、`design.md` Non-Goals、`specs/funasr-transcription/spec.md:31`、`tasks.md:84`
  - 修法：改为「任务包/必需文件（含 `source.json` 等）」并保留 `source.json` 引用断言，不改变任何决定
  - 处理：已改正（事实判断修正，不影响本变更任何设计决定与验收条件）

### 未核实

无

### 结论

没有 CRITICAL；WARNING 0 项，SUGGESTION 0 项未处理（S1 已改正）。本检查未运行测试，验收证据见本文件后续各节。

## 回归验证

### 六类验证

| 类别 | 命令 | 结果 |
|---|---|---|
| 静态检查 | `npm run typecheck`；`npm run lint` | 均退出 0（`tsc --noEmit -p tsconfig.json`、`eslint .`） |
| 单元测试 | 本变更定向 12 个测试文件：`settings-schema`、`settings-store`、`renderer-settings-panel`、`evidence-contracts`、`funasr-caption-cli`、`funasr-caption-client`、`stage-worker-asr-caption`、`stage-job-runner`、`renderer-task-panel`、`settings-flow`、`ipc-security`、`external-boundary` + `renderer-app` | 12 个本变更相关文件 231 passed；`external-boundary` + `renderer-app` 16 passed；无失败 |
| 集成测试 | `tests/integration/funasr-transcription-flow.test.ts`（10）、`settings-flow.test.ts`（8）、`ipc-security.test.ts`（26） | 44 passed |
| 兼容性回归 | `tests/unit/settings-store.test.ts`（旧文件缺三键归一空串/保存保留既有已知字段/重置）、`tests/unit/settings-schema.test.ts`、`tests/integration/settings-flow.test.ts`、`tests/integration/ipc-security.test.ts`、`tests/integration/external-boundary.test.ts`、`tests/unit/renderer-task-panel.test.ts`（旧 `SUBTITLE_NO_TRACKS`/`SUBTITLE_NO_AVAILABLE` 分派、语言选择器、素材目录路径、retryAction 恰好一次） | 全部通过；旧 `settings.json` 无迁移加载；打包便携版无环境返回 `ASR_ENV_MISSING`（`funasr-caption-client` 默认路径与 `main/index.ts` 注入受测）；主进程不导入 `../external/` 与 `node:child_process`（external-boundary D2 通过） |
| 端到端 | `tests/integration/funasr-transcription-flow.test.ts`（10 条：无字幕转写成功→字幕选择→出包、环境缺失、worker 超时/崩溃映射、视频缺失、并发 `STAGE_BUSY`、失败后手工 `.srt` 重试、非法 SRT 后可重试、取消、非空模型/语言透传） | 10 passed（模拟 worker，无真实 FunASR 模型）；真实客户端到实际 Python/FunASR 进程的端到端未执行（无 `test.mp4` 与 `.venv-funasr`，见「未覆盖范围」） |
| 性能与安全 | `stage-job-runner.test.ts`（17）、`stage-worker-asr-caption.test.ts`（5，含 600s 超时杀子进程、port close 杀子进程、exit/close 双事件只收尾一次）、`external-boundary.test.ts`、`funasr-transcription-flow.test.ts` 错误脱敏断言；`rg "child_process" src/main` | 通过；worker 独占 spawn，主进程不 spawn；错误事件只含固定错误码/文案/指引，无本地绝对路径与 stderr；不读取/透传 `cookie.json`；超时 600s 由 worker 计时并杀子进程；`src/main` 无 `child_process` 导入 |

### 全量回归

- 本变更相关文件全量结果见上；阶段 5 复跑时并行执行段 50 正在进行中的提交曾造成 4 个范围外用例失败（任务包文件数 7 → 21 的旧断言与单条启动指令相关的集成断言）：`tests/integration/package-prompt-ipc.test.ts`、`tests/integration/result-validation-flow.test.ts`、`tests/integration/subtitle-package-flow.test.ts`、`tests/unit/stage-worker-pipeline.test.ts`。并行执行段 50 随后在工作区更新了这些测试文件，2027-01-01 16:01 复跑全量 `npm test`：62 文件 969 项 966 通过 / 3 跳过 / 0 失败（退出 0），本任务相关 231 项全部通过；并行改动尚未提交，不改变本任务验收结论。
- 已知失败（`baseline.md`）：`task-lock` R2 偶发、`task-management-flow`/`task-orchestration` 负载计时偶发，本轮全量与定向复跑未出现。
- 提交信息检查：执行 `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 9fa08ca..HEAD`，退出 0（结果见「交付」）。
- 项目 Hook：`git config core.hooksPath` 为 `tools/git-hooks`，提交经 hook 检查；仓库无 GitHub Actions，CI 等价命令为本地 `typecheck`/`lint`/`test`。

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| [CRITICAL][引入] `src/worker/stage-worker.ts:179-205` `runAsrCaptionJob` 同时监听 `child.on('close', finish)` 与 `child.on('exit', finish)`，真实 Node 会先后触发两次，导致 `finalizeAsrCaption` 并发执行两次并共用 `funasr-zh.srt.tmp-${pid}`，存在 rename 竞争与误报 `ASR_FAILED`；依据：design 决策 3「worker 独占…原子写入 `funasr-zh.srt`」、spec 场景「Transcription failure writes no partial artifacts」 | 主执行者自查（共享工作区并行执行段 50，未做独立审查）第 1 轮 #1 | 成立，已修复：加 `finishing` 守卫，`timedOut || settled || finishing` 直接返回，保证只收尾一次；测试 harness 对每次子进程退出同时触发 `exit` 与 `close`，并新增 port close 杀子进程用例（stage-worker-asr-caption 5 passed）；随本变更提交 |
| [WARNING][引入] `src/main/task-orchestration.ts:2486` 与 `src/renderer/task-panel.ts:3291-3297` 未把 `SUBTITLE_INVALID_FORMAT` 列入可重试码，失败后按钮消失；依据：spec 场景「Transcription failure writes no partial artifacts and remains retryable」 | 主执行者自查第 1 轮 #2 | 成立，已修复（同规格一致性 C1：加入重试码与按钮码，补 UI/集成测试与规格文案）；随本变更提交 |
| [SUGGESTION][引入] 文档中「固定 7 文件任务包」与并行提交 `214c320` 后实际 21 文件不一致；依据：产物未覆盖（并行改动引起的事实描述过期） | 主执行者自查第 1 轮 #3 | 已改正：proposal/design/funasr spec/tasks 改为「任务包/必需文件」，不改变决定；随本变更提交 |

门禁提示：CRITICAL 0 条（1 条已修复）、WARNING 0 条（1 条已修复）、SUGGESTION 1 条已改正。未做独立审查的原因：共享工作区并行执行段 50 的提交与本变更文件交错，无法提供互不相关的提交范围给只读审查者；按主执行者自查并在阶段小结中注明。

## QA

- 未做真实浏览器/真实桌面窗口验证（本环境无 GUI 自动化与真实 FunASR 环境；`test.mp4` 与 `.venv-funasr` 不存在）。
- 以端到端集成测试替代：`funasr-transcription-flow.test.ts` 10 条覆盖成功出包、环境缺失、超时/崩溃错误映射、视频缺失、并发占用、失败后手工 `.srt` 重试、非法 SRT 重试、取消、非空设置透传；jsdom DOM 测试覆盖 `SUBTITLE_NO_TRACKS`/`SUBTITLE_NO_AVAILABLE` 与 5 个 ASR 错误码的按钮/错误展示（`renderer-task-panel` 126 passed）。
- 手工验收待用户执行：真实运行 `bash scripts/setup_models.sh --with-funasr`、`.venv-funasr\Scripts\python.exe -c "import funasr"`、用含中文语音的视频执行 `python scripts/asr_caption.py --video <video> --out-dir <dir> --language zh --asr-backend funasr` 检查 `subtitles.srt` 内容与 `parseSrt` 解析，并在桌面应用中走一次无字幕任务点击「FunASR 转写」出包。
- 无障碍：本变更仅新增三个文本输入与一个按钮（沿用既有 `fieldRow`/`stage-retry` 样式与原生控件），未做独立无障碍扫描。

## 验收条件逐条证据

| AC | 证据 |
|---|---|
| AC1 安装脚本创建 `.venv-funasr` 且可 `import funasr`、加载 SenseVoice-Small | 脚本 `scripts/setup_models.sh` 已实现 Python 3.10+ 检查、venv 创建、`funasr` 安装与 SenseVoice-Small 下载；`--help` 通过（4 passed 中 1 条）。真实安装与模型加载需用户本机执行（无网络/模型缓存验证，未覆盖） |
| AC2 CLI 用中文样本产出合法 `subtitles.srt` | `scripts/asr_caption.py` 参数校验、UTF-8 SRT 生成、空结果失败由 `funasr-caption-cli.test.ts` 4 passed 以注入 stub 后端覆盖；真实中文语音样本与真实模型推理未执行（无 `test.mp4` 与 `.venv-funasr`，未覆盖） |
| AC3 `SUBTITLE_NO_TRACKS` 面板显示按钮、无语言选择器、路径保留；点击生成 `funasr-zh.srt` 登记 `current` 并继续出包且 `source.json` 引用它 | `renderer-task-panel.test.ts` 126 passed（按钮、路径、无选择器）；`funasr-transcription-flow.test.ts:326` 端到端断言 `current` artifact、`subtitle`/`package` succeeded、`source.json` 引用 `funasr-zh.srt` |
| AC4 `SUBTITLE_NO_AVAILABLE` 保留语言选择器/手工指引，同时有按钮；转写后按中文优先选中 `funasr-zh.srt` 出包 | `renderer-task-panel.test.ts` 语言选择器与按钮断言；`funasr-transcription-flow.test.ts` 成功链与 `selectSubtitle` 中文 AI rank 1 决策（`subtitle-processor.test.ts` 既有优先级用例） |
| AC5 进阶设置保存/默认空串/旧文件兼容/非字符串拒绝/页面与全量重置 | `settings-schema` 2 + `settings-store` 10 + `renderer-settings-panel` 11 + `settings-flow` 8 + `ipc-security` 26 passed |
| AC6 环境缺失/非零退出/超时/空或非法 SRT 返回稳定错误、不写半成品与 `package/`、保持 `needs_user`、可手工 `.srt` 重试 | `funasr-transcription-flow` 10 passed（`ASR_ENV_MISSING`、`ASR_TIMEOUT`、`ASR_FAILED`、`ASR_VIDEO_MISSING`、`SUBTITLE_INVALID_FORMAT` 重试、`DOWNLOAD_CANCELLED`、手工 `.srt` 重试）；`stage-worker-asr-caption` 5 passed（非法 SRT 无残留、非零退出、超时、port close）；错误文案不含绝对路径/stderr 断言 |
| AC7 全量测试、lint、typecheck 通过且新增测试覆盖各层 | `npm run typecheck` 退出 0、`npm run lint` 退出 0；本变更相关 12 文件 231 passed + `external-boundary`/`renderer-app` 16 passed；全量 `npm test` 62 文件 969 项 966 通过 / 3 跳过 / 0 失败（退出 0，见「全量回归」，其中并行执行段 50 的工作区改动尚未提交） |

## 未覆盖范围

- AC1/AC2 的真实 `scripts/setup_models.sh --with-funasr` 安装、`.venv-funasr\Scripts\python.exe -c "import funasr"`、SenseVoice-Small 模型下载与真实中文语音转写（本机默认 Python 3.8.10 不满足 3.10+，仓库无 `.venv-funasr`/`test.mp4`；需用户提供样本并手动执行安装脚本）。
- 真实桌面应用 GUI 点击「FunASR 转写」与真实 worker 进程/utilityProcess 集成（仅由模拟 worker 的集成测试与 jsdom DOM 测试覆盖；worker 侧 Python spawn 由注入 fake child 的单测覆盖）。
- 打包便携版在真实 Windows 环境的打包运行验证（现有 portable-package 门控测试默认跳过，且并行任务包改动正在调整）。
- 独立代码审查与真实浏览器验证未做（原因见「审查」「QA」）。

## 交付

- 规格同步（阶段 6）：
  - 新建 `.viberigor/specs/funasr-transcription/spec.md`：新增 `FunASR transcription environment and CLI`、`User-triggered FunASR transcription of a current attempt`、`FunASR settings in the advanced page` 3 条需求；`Purpose` 取自 delta `funasr-transcription/spec.md`（本轮补齐）原文。
  - 合并 `.viberigor/specs/application-settings/spec.md`：`Auto-delete settings by product type` 整块替换，追加 `FunASR advanced settings are saved and reset` 场景及三个 `asr*` 字段说明；该正式规格原有 `Purpose` 已忽略（按合并规则保留正式规格自有 Purpose）。
  - 合并 `.viberigor/specs/subtitle-evidence-package/spec.md`：`Candidate SRT discovery and subtitle selection` 与 `Task detail displays subtitle and package state` 整块替换，移除「不执行 ASR / 不提供自动转写」绝对约束，加入 FunASR 按钮/错误码与手工 `.srt` 路径保留；该正式规格原有 `Purpose` 已忽略。
  - 自检：三份正式规格无 `ADDED/MODIFIED/REMOVED/RENAMED Requirements` 标题，每条需求含 SHALL/MUST 与至少一个含 WHEN/GIVEN + THEN 的场景，无同名需求；复判 3 个能力均为「已同步」。未改动其他正式规格。
  - `prd.md` 回写：R16 补进阶页 FunASR 字段，新增 R17（可选本地 FunASR 转写），同步主流程「字幕缺失」、约束与「不做什么」描述，与正式规格同一次提交。
  - `tasks.md` 全勾；`verification.md` 写入阶段 4 任务验证、规格一致性、六类回归、审查、QA、AC 证据、未覆盖范围与本交付节。
- 变更说明：新增用户主动触发的本地 FunASR（SenseVoice-Small）转写：`scripts/setup_models.sh --with-funasr`、`scripts/asr_caption.py`、`FunAsrCaptionClient` 探测、worker 独占 `asr-caption` 作业与 600 秒超时/取消/原子写入、编排 `transcribeWithAsr`（固定 IPC `tasks:transcribeAsr`，产物 `funasr-zh.srt` 登记 `current` 后继续字幕→证据包）、设置面板进阶页三项 `asr*` 字符串字段与相关错误码/UI 按钮/提示文案；PRD、架构、规则、README 与正式规格同步更新。
- 提交：阶段 5 修复、任务证据与实现 `d5436db`（39 文件）；阶段 6 规格同步与 PRD 回写提交见 `git log --grep="同步 FunASR"`；阶段 7 归档提交见 `git log --grep="归档 funasr-asr-backend"`。提交信息检查 `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 9fa08ca..HEAD` 在最终提交前复跑，已对 `9fa08ca..d5436db` 运行并退出 0。
- 推送 / PR / 合并 / 发布：未做（用户未在本会话明确同意推送、开 PR、合并或发布）。
- 范围外问题：本任务未新增；回归中并行执行段 50 未提交改动曾造成的 4 个失败已在其更新测试后随全量复跑转为通过（详见「全量回归」）。
