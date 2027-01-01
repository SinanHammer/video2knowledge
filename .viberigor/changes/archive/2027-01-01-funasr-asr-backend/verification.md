# Verification

- 任务起点提交：`9fa08ca`（执行段 51 开始前的最新提交）。
- 测试基线（开始时）：`npm test` 58 文件 945 项（942 通过 / 3 跳过 / 0 失败），`baseline.md` 基于 `a51555d`。
- 说明：开发期间同一工作区并行进行执行段 50（`package-full-skill-single-prompt`），其提交 `56e58d4..d64e2b3` 改动了任务包文件集合（7 → 21 文件）、提示词与浏览器面板，并把本变更对 `src/shared/evidence-contracts.ts`、`tests/unit/evidence-contracts.test.ts`、`tests/unit/renderer-browser-panel.test.ts` 的改动混入其提交；本变更其余改动单独提交。本文件的验收证据以本变更相关文件为准。

## 阶段 4 任务验证

| 任务 | 实际命令 | 结果 |
|---|---|---|
| 1.1 设置 schema/store 三字段 | `npx vitest run tests/unit/settings-schema.test.ts tests/unit/settings-store.test.ts` | 2 文件 12 passed（2 + 10） |
| 1.2 进阶设置页三输入与重置 | `npx vitest run tests/unit/renderer-settings-panel.test.ts` | 11 passed（审查后补模型占位与语言提示断言） |
| 1.3 设置 IPC 与 preload 兼容 | `npx vitest run tests/integration/settings-flow.test.ts tests/integration/ipc-security.test.ts` | 8 + 26 = 34 passed |
| 2.1 ASR 错误码与字幕提示文案 | `npx vitest run tests/unit/evidence-contracts.test.ts` | 7 passed（`ASR_FAILED` 重试指引补充语言允许值 `auto/zh/en/yue/ja/ko`） |
| 2.2 安装脚本与 CLI | `npx vitest run tests/unit/funasr-caption-cli.test.ts`；`python3.8 scripts/asr_caption.py --help` | 8 passed；Python 3.8.10 下 `--help` 退出 0（`PY38_HELP_OK`）；`--dry-run`/py launcher 选择测试通过 |
| 3.1 `FunAsrCaptionClient` 探测 | `npx vitest run tests/unit/funasr-caption-client.test.ts` | 8 项：7 passed / 1 skipped（POSIX 可执行位用例在 Windows 跳过）；补目录/非普通文件路径探测 |
| 3.2 worker `asr-caption` 作业与超时豁免 | `npx vitest run tests/unit/stage-worker-asr-caption.test.ts`；`npx vitest run tests/unit/stage-job-runner.test.ts` | 10 + 19 passed；覆盖取消消息、取消/超时后迟到 close、超时杀子进程、临时文件清理、stderr 不透传、默认模型 `iic/SenseVoiceSmall`、runner cancel 消息与 500ms 兜底 kill |
| 4.1 `transcribeWithAsr` 编排 | `npx vitest run tests/integration/funasr-transcription-flow.test.ts` | 12 passed（4.1 时 7 条，6.1 扩为 8 条，阶段 5 补 2 条，阶段 7 审查修复补取消窗口残留清理与英语 SRT 共存中文优先 2 条） |
| 4.2 固定 IPC 与 preload 窄方法 | `npx vitest run tests/integration/ipc-security.test.ts` | 26 passed |
| 5.1 任务详情「FunASR 转写」按钮与错误展示 | `npx vitest run tests/unit/renderer-task-panel.test.ts` | 127 passed（阶段 5 补 5 个可重试错误码按钮循环 1 条；阶段 7 补 reject 时固定 `ASR_FAILED` 且不泄露路径/Traceback 1 条） |
| 5.2 PRD/规则/README/架构/manifest | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify`；`rg -n "MVP 不执行 ASR 转写\|首版不得提前接入 Python/Whisper\|不执行 ASR" .viberigor/artifacts .viberigor/rules .viberigor/specs README.md src` | manifest 13/13 `ok`（`All managed files match the manifest.`）；`rg` 无匹配（退出 1） |
| 6.1 转写 → 字幕 → 任务包端到端 | `npx vitest run tests/integration/funasr-transcription-flow.test.ts`；`npx vitest run tests/integration/subtitle-package-flow.test.ts` | 12 passed；`subtitle-package-flow` 在 2027-01-01 16:19 全量复跑中通过（并行执行段 50 的 21 文件断言已随其提交 `d64e2b3` 更新）；本任务未单独提交阶段 4 代码，无法按“换回起点实现”方式验证集成检查；以转写成功/失败/手工 `.srt` 三条路径的端到端断言为依据 |
| 7.1 独立审查修复与归档前复检 | 定向 15 个相关测试文件；`npm run typecheck`；`npm run lint`；`npm test -- --maxWorkers=1 --testTimeout=30000` | 定向 272 passed / 1 skipped；typecheck、lint 退出 0；全量 62 文件 986 项 982 通过 / 4 跳过 / 0 失败（退出 0）；详见「审查」「回归验证」 |

说明：阶段 4 期间修复了 `transcribeWithAsr` 的 source attempt 目录 bug（ASR 产物落在 `resolveSourceAttemptDir(task)` 对应的当前 source attempt 目录，而不是按 `subtitle` 阶段 attempt 号新建目录）以及测试 harness 缺失 `scriptPath` 导致误报 `ASR_ENV_MISSING` 的问题；阶段 7 审查修复补齐 `funasr` 文件名前缀到 AI 字幕分类（`funasr-zh.srt` 实际为 `subtitleType: 'ai'`，rank 1），并同步 `tasks.md`、`design.md`、delta 规格、proposal 与正式规格。

## 规格一致性

检查时间：2027-01-01　轮次：第 2 轮（独立审查修复后复检）
改动范围：以 `9fa08ca` 为任务起点的工作区改动；本轮新增修改 `src/pipeline/subtitle-processor.ts`（名称分类识别 `funasr` 前缀为 AI）、`scripts/asr_caption.py`、`scripts/setup_models.sh`、`src/worker/stage-worker.ts`、`src/main/stage-job-runner.ts`、`src/main/task-orchestration.ts`、`src/pipeline/funasr-caption-client.ts`、`src/shared/evidence-contracts.ts`、`src/shared/download-contracts.ts`、`src/renderer/task-panel.ts`、`src/renderer/settings-panel.ts`、`README.md`、`.viberigor/artifacts/project/architecture/architecture.md` 与正式/归档规格中的默认模型 ID；排除并行执行段 50 提交的 `src/renderer/browser-panel.ts`、`src/renderer/styles.css`、`src/main/package-prompt.ts`、`src/pipeline/evidence-package.ts`、`src/main/app-resources.ts` 与 `resources/processing-rules/**`；`src/shared/evidence-contracts.ts`、`tests/unit/evidence-contracts.test.ts`、`tests/unit/renderer-browser-panel.test.ts` 的部分本变更片段已被并行提交带入。
检查方式：主执行者按 `vr-spec-verify` 逐条阅读对照（第 1 轮在共享工作区并行执行段 50 中进行；第 2 轮在独立子 agent 只读审查后复检）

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

无（第 1 轮发现的 1 项已修复，见下）：

- **C1** 需求「User-triggered FunASR transcription of a current attempt」场景「Transcription failure writes no partial artifacts and remains retryable」与需求「Task detail displays subtitle and package state」：非法/空 SRT 导致 `SUBTITLE_INVALID_FORMAT`，但初版 `ASR_RETRYABLE_SUBTITLE_CODES`（`src/main/task-orchestration.ts:189`）与任务详情按钮条件（`src/renderer/task-panel.ts:3288-3298`）未包含该码，失败后用户无法再次点击「FunASR 转写」，违反“button remains available for another attempt”
  - 位置：`src/main/task-orchestration.ts:189-197`、`src/renderer/task-panel.ts:3288-3298`、`tests/unit/renderer-task-panel.test.ts:2519`、`tests/integration/funasr-transcription-flow.test.ts:653`
  - 归因：实现 → 阶段 4
  - 修法：把 `SUBTITLE_INVALID_FORMAT` 加入 `ASR_RETRYABLE_SUBTITLE_CODES` 与按钮码清单，补 UI 按钮断言与非法 SRT 失败后可再次提交的集成用例，并同步两份 delta 规格的按钮码清单
  - 处理：已修复（加入重试码集与按钮条件、补测试与规格文案，随本变更提交；第 2 轮复检保持满足）

### WARNING

无（第 2 轮独立审查的 6 条 WARNING 均在归档前修复，详见「审查」；第 2 轮复检未发现新的规格偏差）

### SUGGESTION

- **S1** `proposal.md`、`design.md`、delta 规格与 `tasks.md` 中若干「固定 7 文件 `package/`」事实描述与并行提交 `214c320` 后的任务包（21 文件，含 v0.6 Skill 文件）不符
  - 位置：`proposal.md:28,36`、`design.md` Non-Goals、`specs/funasr-transcription/spec.md:31`、`tasks.md:84`
  - 修法：改为「任务包/必需文件（含 `source.json` 等）」并保留 `source.json` 引用断言，不改变任何决定
  - 处理：已改正（事实判断修正，不影响本变更任何设计决定与验收条件）
- 第 2 轮独立审查的 3 条 SUGGESTION 均已修复并补测试（详见「审查」）。

### 未核实

无

### 结论

没有 CRITICAL；WARNING 0 项，SUGGESTION 0 项未处理（C1 与 S1 已修复/改正，独立审查 #1–#10 全部处理完毕）。本检查不运行测试，验收证据见本文件后续各节。

## 回归验证

### 六类验证

| 类别 | 命令 | 结果 |
|---|---|---|
| 静态检查 | `npm run typecheck`；`npm run lint` | 均退出 0（`tsc --noEmit -p tsconfig.json`、`eslint .`） |
| 单元测试 | 定向 15 个本变更相关测试文件：`settings-schema`（2）、`settings-store`（10）、`renderer-settings-panel`（11）、`evidence-contracts`（7）、`funasr-caption-cli`（8）、`funasr-caption-client`（7 通过/1 跳过）、`stage-worker-asr-caption`（10）、`stage-job-runner`（19）、`renderer-task-panel`（127）、`subtitle-processor`（9）、`settings-flow`（8）、`ipc-security`（26）、`external-boundary`（11）、`renderer-app`（5）、`funasr-transcription-flow`（12） | 272 passed / 1 skipped / 0 failed |
| 集成测试 | `tests/integration/funasr-transcription-flow.test.ts`（12）、`settings-flow.test.ts`（8）、`ipc-security.test.ts`（26）、`external-boundary.test.ts`（11） | 57 passed |
| 兼容性回归 | `tests/unit/settings-store.test.ts`（旧文件缺三键归一空串/保存保留既有已知字段/重置）、`tests/unit/settings-schema.test.ts`、`tests/integration/settings-flow.test.ts`、`tests/integration/ipc-security.test.ts`、`tests/integration/external-boundary.test.ts`、`tests/unit/renderer-task-panel.test.ts`（旧 `SUBTITLE_NO_TRACKS`/`SUBTITLE_NO_AVAILABLE` 分派、语言选择器、素材目录路径、retryAction 恰好一次） | 全部通过；旧 `settings.json` 无迁移加载；打包便携版无环境返回 `ASR_ENV_MISSING`（`funasr-caption-client` 默认路径与 `main/index.ts` 注入受测）；主进程不导入 `../external/` 与 `node:child_process`（external-boundary D2 通过） |
| 端到端 | `tests/integration/funasr-transcription-flow.test.ts`（12 条：无字幕转写成功→字幕选择→出包、环境缺失、worker 超时/崩溃映射、视频缺失、并发 `STAGE_BUSY`、失败后手工 `.srt` 重试、非法 SRT 后可重试、取消、非空模型/语言透传、取消窗口残留 `funasr-zh.srt`/`.tmp-*` 清理、`SUBTITLE_NO_AVAILABLE` 下与英语 SRT 共存时中文优先选中 `funasr-zh.srt` 出包） | 12 passed（模拟 worker，无真实 FunASR 模型）；真实客户端到实际 Python/FunASR 进程的端到端未执行（无 `test.mp4` 与 `.venv-funasr`，见「未覆盖范围」） |
| 性能与安全 | `stage-job-runner.test.ts`（19，含 asr-caption 取消先发 cancel 消息、500ms 兜底杀 worker、settle 后清除兜底计时）、`stage-worker-asr-caption.test.ts`（10，含 600s 超时杀子进程、cancel 消息杀子进程、port close 杀子进程、取消/超时后迟到 close 不写产物、临时文件清理、stderr/stdout 不透传、exit/close 双事件只收尾一次）、`external-boundary.test.ts`、`funasr-transcription-flow.test.ts` 错误脱敏断言；`rg "child_process" src/main` | 通过；worker 独占 spawn，主进程不 spawn；错误事件只含固定错误码/文案/指引，无本地绝对路径与 stderr；不读取/透传 `cookie.json`；超时 600s 由 worker 计时并杀子进程；CLI 与 worker 强制 `FUNASR_MODELSCOPE_LOCAL_ONLY=1` 且 `disable_update=True`；`src/main` 无 `child_process` 导入 |

### 全量回归

- 2027-01-01 16:19 全量 `npm test -- --maxWorkers=1 --testTimeout=30000`：62 文件 986 项 982 通过 / 4 跳过 / 0 失败（退出 0）；4 跳过为 `portable-package` 默认跳过 3 项与 `funasr-caption-client` POSIX 可执行位用例 1 项（Windows）。较任务开始基线净增 41 项（含并行执行段 50 的测试与本变更审查修复新增测试），本任务相关 15 个文件 272 passed / 1 skipped。
- 已知失败（`baseline.md`）：`task-lock` R2 偶发、`task-management-flow`/`task-orchestration` 负载计时偶发，本轮全量与定向复跑未出现。
- 提交信息检查：阶段 7 归档前执行 `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 9fa08ca..<审查修复提交>`，退出 0；归档提交由本地 commit-msg hook 检查，最终范围复跑结果见最终交付记录（`git log --grep`）。
- 项目 Hook：`git config core.hooksPath` 为 `tools/git-hooks`，提交经 hook 检查；仓库无 GitHub Actions，CI 等价命令为本地 `typecheck`/`lint`/`test`。

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| [CRITICAL][引入] `src/worker/stage-worker.ts:179-205` `runAsrCaptionJob` 同时监听 `child.on('close', finish)` 与 `child.on('exit', finish)`，真实 Node 会先后触发两次，导致 `finalizeAsrCaption` 并发执行两次并共用 `funasr-zh.srt.tmp-${pid}`，存在 rename 竞争与误报 `ASR_FAILED`；依据：design 决策 3「worker 独占…原子写入 `funasr-zh.srt`」、spec 场景「Transcription failure writes no partial artifacts」 | 主执行者自查第 1 轮 #1 | 成立，已修复：加 `finishing` 守卫，`timedOut || settled || finishing` 直接返回，保证只收尾一次；测试 harness 对每次子进程退出同时触发 `exit` 与 `close`，并新增 port close 杀子进程用例；随本变更提交 |
| [WARNING][引入] `src/main/task-orchestration.ts:2486` 与 `src/renderer/task-panel.ts:3291-3297` 未把 `SUBTITLE_INVALID_FORMAT` 列入可重试码，失败后按钮消失；依据：spec 场景「Transcription failure writes no partial artifacts and remains retryable」 | 主执行者自查第 1 轮 #2 | 成立，已修复（同规格一致性 C1：加入重试码与按钮码，补 UI/集成测试与规格文案）；随本变更提交 |
| [SUGGESTION][引入] 文档中「固定 7 文件任务包」与并行提交 `214c320` 后实际 21 文件不一致；依据：产物未覆盖（并行改动引起的事实描述过期） | 主执行者自查第 1 轮 #3 | 已改正：proposal/design/funasr spec/tasks 改为「任务包/必需文件」，不改变决定 |
| [CRITICAL] `scripts/asr_caption.py` 只读 `item["start"]/["end"]` 且缺省 0，未启用 FunASR VAD/`output_timestamp`/`sentence_timestamp`，不处理 `sentence_info` 毫秒边界与 rich tags，真实 SenseVoice 输出会退化为 0 秒或带原始标签，stub 测试掩盖该问题 | 独立代码审查（子 agent，阶段 7）#1 | 成立，已修复：`AutoModel(model, vad_model="fsmn-vad", disable_update=True)`；`generate(input=..., output_timestamp=True, sentence_timestamp=True, language=...)`；`parse_segments` 支持 `sentence_info`（毫秒）与顶层 `text` + `timestamp`/`timestamps`（list 毫秒、dict 秒转毫秒）回退，拒绝零时长/缺失时间戳，全部无效则失败；`clean_text` 用 `rich_transcription_postprocess` + 富标签正则清理；测试改用真实 SenseVoice 结果形状 stub 并断言模型/generate 参数与离线环境变量 |
| [WARNING] 默认模型 ID 写成裸名 `SenseVoiceSmall`，与安装脚本使用的 ModelScope ID `iic/SenseVoiceSmall` 不一致，真实运行可能加载失败 | 独立代码审查 #2 | 成立，已修复：统一为 `iic/SenseVoiceSmall`（CLI、worker 回退、编排回退、设置占位/提示、`setup_models.sh` 预热、README、架构、正式规格与归档文档、集成测试）；`setup_models.sh` 同时预热 `fsmn-vad`；测试断言默认参数与设置文案 |
| [WARNING] 取消时主进程直接杀 utilityProcess worker，Python 子进程可能孤儿化；取消窗口可能残留 `funasr-zh.srt` 或 `.tmp-<pid>` | 独立代码审查 #3 | 成立，已修复：`StageWorkerChild.postMessage` 支持 `Bili23CancelJobMessage`；runner 对 `asr-caption` 取消先发 `{kind:'cancel', jobId}`，500ms 未收敛才杀 worker；worker 收到 cancel/端口关闭设置取消标记并 kill Python 子进程；finalize 在多处检查取消并清理 tmp/目标文件，`removeAsrTempFiles` 清理 `funasr-zh.srt.tmp-*`；编排层取消窗口收到成功事件时删除未登记目标与 tmp。补 runner 2 条、worker 3 条、编排 1 条测试 |
| [WARNING] 子进程 0 退出进入 `finalizeAsrCaption` 后超时计时器仍活跃，超时/finalize 竞态可能写出产物或残留临时文件 | 独立代码审查 #4 | 成立，已修复：`finish` 进入 finalize 前先 `clearTimeout(timer)`，`timedOut || settled || finishing` 丢弃超时后迟到的 `exit`/`close`；新增「timeout 后迟到成功 close 不写产物」与「取消后迟到成功 close 被丢弃」测试 |
| [WARNING] `setup_models.sh` 候选 `"py -3.12"` 被 `command -v`/`"$PYTHON_BIN"` 当单文件名，Windows 仅有 `py` launcher 时失败 | 独立代码审查 #5 | 成立，已修复：候选改为数组 `PYTHON_CMD=(py "-$version")`，`check_python_command` 以多参数调用；新增 Windows 假 `py` launcher 测试（仅接受 `-3.12`）验证选择结果 `Using Python: py -3.12` |
| [WARNING] `tests/unit/funasr-caption-cli.test.ts` 硬编码 `D:\Git\bin\sh.exe` 与 `python`，只测 `--help`，不可移植且掩盖真实结果形状 | 独立代码审查 #6 | 成立，已修复：动态探测 Python（含可执行文件路径/版本）与 bash/sh（PATH、Git 安装目录、环境变量），缺失时按 `describe.skipIf` 跳过；remove 硬编码路径；补真实 `sentence_info`/回退时间戳/零时长失败/空结果/`yue`/`--help`/`--dry-run`/py launcher 共 8 条测试 |
| [WARNING] `probeEnvironment` 仅 `fs.access` 不校验普通文件/可执行；CLI 未禁用运行期模型下载/更新，与「不自动下载模型」冲突 | 独立代码审查 #7 | 成立，已修复：`probeEnvironment` 用 `fs.stat().isFile()` 校验 Python 与脚本，POSIX 额外 `fs.access(X_OK)`；CLI 与 worker 强制 `FUNASR_MODELSCOPE_LOCAL_ONLY=1`、`disable_update=True`，`setup_models.sh` 预先预热模型与 VAD 缓存；补目录路径/脚本目录/POSIX 可执行位测试 |
| [SUGGESTION] `src/renderer/task-panel.ts` `callAsrTranscribe` catch 展示 `(error as Error).message`，可能向 UI 泄露本地路径或原始 stderr | 独立代码审查 #8 | 成立，已修复：catch 改固定文案 `转写失败: ASR_FAILED`；新增 renderer 测试确认 reject 含 `C:\secret\...Traceback` 时 UI 仅显示 `ASR_FAILED` 且不含路径/Traceback |
| [SUGGESTION] `asrLanguage` 任意字符串只退化为泛化 `ASR_FAILED`，缺少允许值提示/明确反馈 | 独立代码审查 #9 | 已改进：CLI 白名单 `auto|zh|en|yue|ja|ko`（非法值退出 2，stderr 不含路径），设置页语言字段提示允许值与非 `zh` 仍输出 `funasr-zh.srt` 的已知限制，`ASR_FAILED` 重试指引列出允许值；测试覆盖 `yue` 与非法语言退出 2 |
| [SUGGESTION] 临时文件清理、`SUBTITLE_NO_AVAILABLE` 下英语 SRT 共存时中文优先端到端、stderr 不透传断言可加强 | 独立代码审查 #10 | 已加强：worker 测试覆盖成功后清理陈旧 `.tmp-*`、失败/取消清理、stderr/stdout 不透传（含失败事件）；集成测试新增英语 SRT 共存转写后中文优先选中并出包、取消窗口残留清理；`subtitle-processor` 补 `funasr-zh.srt` 分类为 `zh` + `ai` 断言 |

门禁提示：独立审查 CRITICAL 1 条、WARNING 6 条、SUGGESTION 3 条全部处理并复验；自查 3 条（1 WARNING / 1 SUGGESTION 及 C1）均已处理。当前开放 CRITICAL 0、WARNING 0、SUGGESTION 0。

## QA

- 未做真实浏览器/真实桌面窗口验证（本环境无 GUI 自动化与真实 FunASR 环境；`test.mp4` 与 `.venv-funasr` 不存在）。
- 以端到端集成测试替代：`funasr-transcription-flow.test.ts` 12 条覆盖成功出包、环境缺失、超时/崩溃错误映射、视频缺失、并发占用、失败后手工 `.srt` 重试、非法 SRT 重试、取消、非空设置透传、取消窗口残留清理、英语 SRT 共存中文优先；jsdom DOM 测试覆盖 `SUBTITLE_NO_TRACKS`/`SUBTITLE_NO_AVAILABLE` 与 5 个 ASR 错误码的按钮/错误展示及 reject 脱敏（`renderer-task-panel` 127 passed）。
- 手工验收待用户执行：真实运行 `bash scripts/setup_models.sh --with-funasr`、`.venv-funasr\Scripts\python.exe -c "import funasr"`、用含中文语音的视频执行 `.venv-funasr\Scripts\python.exe scripts/asr_caption.py --video <video> --out-dir <dir> --language zh --asr-backend funasr` 检查 `subtitles.srt` 内容与 `parseSrt` 解析，并在桌面应用中走一次无字幕任务点击「FunASR 转写」出包。
- 无障碍：本变更仅新增三个文本输入与一个按钮（沿用既有 `fieldRow`/`stage-retry` 样式与原生控件），未做独立无障碍扫描。

## 验收条件逐条证据

| AC | 证据 |
|---|---|
| AC1 安装脚本创建 `.venv-funasr` 且可 `import funasr`、加载 SenseVoice-Small | 脚本 `scripts/setup_models.sh` 已实现 Python 3.10+ 检查、`py` launcher 数组调用、venv 创建、`funasr` 安装与 `iic/SenseVoiceSmall` + `fsmn-vad` 预热；`funasr-caption-cli.test.ts` 8 passed（含 `--help`/`--dry-run`/假 py launcher）；真实安装与模型加载需用户本机执行（无网络/模型缓存验证，未覆盖） |
| AC2 CLI 用中文样本产出合法 `subtitles.srt` | `scripts/asr_caption.py` 参数校验、UTF-8 SRT 生成、空/非法/零时长结果失败、真实 `sentence_info` 毫秒时间戳与富标签清理、回退 `timestamp` 解析由 `funasr-caption-cli.test.ts` 8 passed 以注入 stub 后端覆盖；Python 3.8.10 下 `--help` 通过；真实中文语音样本与真实模型推理未执行（无 `test.mp4` 与 `.venv-funasr`，未覆盖） |
| AC3 `SUBTITLE_NO_TRACKS` 面板显示按钮、无语言选择器、路径保留；点击生成 `funasr-zh.srt` 登记 `current` 并继续出包且 `source.json` 引用它 | `renderer-task-panel.test.ts` 127 passed（按钮、路径、无选择器、reject 脱敏）；`funasr-transcription-flow.test.ts` 端到端断言 `current` artifact、`subtitle`/`package` succeeded、`source.json` 引用 `funasr-zh.srt` |
| AC4 `SUBTITLE_NO_AVAILABLE` 保留语言选择器/手工指引，同时有按钮；转写后按中文优先选中 `funasr-zh.srt` 出包 | `renderer-task-panel.test.ts` 语言选择器与按钮断言；`funasr-transcription-flow.test.ts` 新增「英语 SRT 共存」端到端用例断言 `funasr-zh.srt` 被选中并出包；`subtitle-processor.test.ts` 断言 `funasr-zh.srt` 分类为 `zh` + `ai`（rank 1） |
| AC5 进阶设置保存/默认空串/旧文件兼容/非字符串拒绝/页面与全量重置 | `settings-schema` 2 + `settings-store` 10 + `renderer-settings-panel` 11 + `settings-flow` 8 + `ipc-security` 26 passed；设置页模型占位 `iic/SenseVoiceSmall`、语言允许值提示有断言 |
| AC6 环境缺失/非零退出/超时/空或非法 SRT 返回稳定错误、不写半成品与 `package/`、保持 `needs_user`、可手工 `.srt` 重试 | `funasr-transcription-flow` 12 passed（`ASR_ENV_MISSING`、`ASR_TIMEOUT`、`ASR_FAILED`、`ASR_VIDEO_MISSING`、`SUBTITLE_INVALID_FORMAT` 重试、`DOWNLOAD_CANCELLED`、取消窗口残留清理、手工 `.srt` 重试）；`stage-worker-asr-caption` 10 passed（非法 SRT 无残留、非零退出、超时、取消、port close、迟到 close、临时文件清理、stderr 不透传）；runner 19 passed（cancel 消息/兜底 kill）；错误文案不含绝对路径/stderr 断言 |
| AC7 全量测试、lint、typecheck 通过且新增测试覆盖各层 | `npm run typecheck` 退出 0、`npm run lint` 退出 0；本变更相关 15 文件 272 passed / 1 skipped；全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 62 文件 986 项 982 通过 / 4 跳过 / 0 失败（退出 0，见「全量回归」）；manifest 13/13 `ok` |

## 未覆盖范围

- AC1/AC2 的真实 `scripts/setup_models.sh --with-funasr` 安装、`.venv-funasr\Scripts\python.exe -c "import funasr"`、SenseVoice-Small 模型下载与真实中文语音转写（仓库无 `.venv-funasr`/`test.mp4`；Git Bash 默认 `python` 为 pyenv 3.8.10，Node 测试动态探测到 Anaconda Python 3.12，但未用于真实模型推理；需用户提供样本并手动执行安装脚本）。
- 真实 FunASR 输出形状仅由注入 stub 按官方 `sentence_info`/`output_timestamp`/`sentence_timestamp` 约定覆盖，未在本机加载真实 SenseVoice 权重验证。
- 真实桌面应用 GUI 点击「FunASR 转写」与真实 worker 进程/utilityProcess 集成（仅由模拟 worker 的集成测试与 jsdom DOM 测试覆盖；worker 侧 Python spawn 由注入 fake child 的单测覆盖）。
- 打包便携版在真实 Windows 环境的打包运行验证（现有 portable-package 门控测试默认跳过）。
- 未做真实浏览器读屏/键盘与真实桌面窗口视觉走查；独立代码审查已完成（见「审查」）。

## 交付

- 规格同步（阶段 6，提交 `a6c23a9`）：
  - 新建 `.viberigor/specs/funasr-transcription/spec.md`：新增 `FunASR transcription environment and CLI`、`User-triggered FunASR transcription of a current attempt`、`FunASR settings in the advanced page` 3 条需求；`Purpose` 取自 delta `funasr-transcription/spec.md` 原文。
  - 合并 `.viberigor/specs/application-settings/spec.md`：`Auto-delete settings by product type` 整块替换，追加 `FunASR advanced settings are saved and reset` 场景及三个 `asr*` 字段说明；保留正式规格自有 Purpose。
  - 合并 `.viberigor/specs/subtitle-evidence-package/spec.md`：`Candidate SRT discovery and subtitle selection` 与 `Task detail displays subtitle and package state` 整块替换，移除「不执行 ASR / 不提供自动转写」绝对约束，加入 FunASR 按钮/错误码与手工 `.srt` 路径保留。
  - 自检：三份正式规格无 `ADDED/MODIFIED/REMOVED/RENAMED Requirements` 标题，每条需求含 SHALL/MUST 与至少一个含 WHEN/GIVEN + THEN 的场景，无同名需求；复判 3 个能力均为「已同步」。未改动其他正式规格。
  - `prd.md` 回写：R16 补进阶页 FunASR 字段，新增 R17（可选本地 FunASR 转写），同步主流程「字幕缺失」、约束与「不做什么」描述，与正式规格同一次提交。
  - 阶段 7 审查修复同步：正式与归档 `funasr-transcription` 规格默认模型改为 `iic/SenseVoiceSmall`；不改变规格需求/场景语义；README、架构、proposal/design/knowledge 同步模型 ID、离线约束、取消/超时与 `funasr` 分类说明。
- 变更说明：新增用户主动触发的本地 FunASR（SenseVoice-Small）转写：`scripts/setup_models.sh --with-funasr`、`scripts/asr_caption.py`（真实 SenseVoice `sentence_info`/时间戳/富标签解析与离线模式）、`FunAsrCaptionClient` 探测（普通文件/可执行位）、worker 独占 `asr-caption` 作业与 600 秒超时/取消消息/原子写入/临时文件清理、编排 `transcribeWithAsr`（固定 IPC `tasks:transcribeAsr`，产物 `funasr-zh.srt` 登记 `current` 并识别为中文 AI 后继续字幕→证据包）、设置面板进阶页三项 `asr*` 字符串字段（含允许值提示）与相关错误码/UI 按钮/固定错误文案；PRD、架构、规则、README 与正式规格同步更新。
- 提交：阶段 5 修复、任务证据与实现 `d5436db`（39 文件）；阶段 6 规格同步与 PRD 回写 `a6c23a9`（6 文件）；独立审查修复提交见 `git log --grep="修复 FunASR 独立审查"`（提交信息与实际哈希以 `git log` 为准）；阶段 7 归档提交见 `git log --grep="归档 funasr-asr-backend"`。提交信息检查 `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 9fa08ca..<审查修复提交>` 退出 0；阶段 7 归档提交由本地 commit-msg hook 检查，最终整段范围复跑结果见最终交付记录。
- `tasks.md` 全勾；`verification.md` 已写入阶段 4 任务验证、第 2 轮规格一致性、六类回归、自查与独立审查处理表、QA、AC 证据、未覆盖范围与本交付节。
- 推送 / PR / 合并 / 发布：未做（用户未在本会话明确同意推送、开 PR、合并或发布）。
- 范围外问题：本任务未新增；执行段 50 的未提交改动已在并行提交 `d64e2b3` 中更新其测试并随全量复跑通过。
