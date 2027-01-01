# Design

## Context

第一版七阶段链路（`environment → link → material → subtitle → package → manual → results`）已跑通，当前无字幕时 `selectSubtitle` 分别返回 `SUBTITLE_NO_TRACKS` / `SUBTITLE_NO_AVAILABLE`，任务停在 `needs_user`，原本文案为「MVP 不执行 ASR 转写」。用户已确认第一版跑通，本轮在保留该主链路的前提下增加**用户主动触发**的本地 FunASR（SenseVoice-Small）转写。

核实的环境事实：本机 Windows，默认 Python 3.8.10（FunASR 需要 3.10+；pyenv 另有 3.10.11、3.12.8），仓库与 git 历史均无 `scripts/setup_models.sh`、`scripts/asr_caption.py`、`.venv-funasr`、`test.mp4`。用户最初给出的 `.venv-funasr/bin/python` 是 POSIX 路径，Windows 下为 `.venv-funasr\Scripts\python.exe`。

引用归档经验并说明如何避开同类坑：
- `.viberigor/changes/archive/2026-12-31-subtitle-no-tracks-error-split/knowledge.md`：错误码是 UI 分派条件、renderer 用「settings + 相对路径」拼绝对路径而不新增展示型 IPC、可选方法在 `exactOptionalPropertyTypes` 下要用属性式声明。本变更沿用 `SUBTITLE_NO_TRACKS`/`SUBTITLE_NO_AVAILABLE` 两码分派，转写通过固定 IPC 通道但仅在用户显式点击时调用。
- `.viberigor/changes/archive/2026-12-31-settings-auto-delete-checkboxes/knowledge.md`：change-即-保存的异步响应可能乱序到达。本变更新增设置项复用 `applyPartial` 现有模式，但每项输入独立触发且携带明确字段，避免跨请求读旧快照覆盖。
- `.viberigor/changes/archive/2026-12-24-subtitle-evidence-package/knowledge.md`：`current` attempt 内接受手工/新发现 `.srt`、登记 `current` artifact 与哈希、`evidenceSha256` 版本回滚。本变更把转写产物落成普通 `funasr-zh.srt` 后**完全复用**既有 `subtitle` 阶段发现/解析/选择流程，不另建字幕证据链。
- `.viberigor/changes/archive/2026-12-30-settings-enhancement/knowledge.md` 与执行段 45/46：外部命令空串会短路 `??` 导致 `spawn('')`。本变更的环境解析统一使用「非空字符串才采用，否则回退」三段判定，不把空串传给 `spawn`。

## Goals / Non-Goals

**Goals:**
- 无可用字幕时用户可主动用本机 FunASR 生成中文 SRT，继续既有七阶段链路并产出可核验任务包。
- 外部 Python 环境与模型完全独立于 Electron 应用包，不自动安装依赖或下载模型。
- 新增设置项向后兼容 `settings.json` v1：旧文件缺三键时加载为空串，旧版本读取含新键的文件时忽略未知字段，无需迁移。
- 所有错误有稳定错误码与不含绝对路径/原始异常的可恢复指引。

**Non-Goals:**
- 不做自动转写、不在应用启动时检查/下载模型、不把 Python/FunASR 打进便携 zip。
- 不改变字幕选择优先级、不改 SRT 解析/cue ID/600 秒分块/任务包目录与生成规则、`evidenceSha256` 与目录 swap。
- 不读取或发送 B 站 Cookie 到转写进程，不把视频/字幕上传远端；转写文本仍按不可信数据对待。
- 不实现多语言并行转写、说话人分离、GPU 加速参数面板或模型管理界面。

## Impact Analysis

- **Direct changes**:
  - 设置（四处实现位置）：`src/shared/settings-schema.ts`（`AppSettings` 新增三个必填字符串字段 `asrPythonPath`/`asrModel`/`asrLanguage`）、`src/pipeline/settings-store.ts`（`normalizeSettings` 与 `saveTaskRoot` 默认空串、`updateSettings` 字符串校验并加入 `allowedKeys`）、`src/main/ipc.ts`（既有 `settings:update` 透传给 store，不新增设置通道）、`src/renderer/settings-panel.ts`（`PAGE_DEFAULTS.advanced`、三个 `settings-asr-*` 输入与重置）；`src/preload/index.ts` 的设置方法不变。
  - 错误契约：`src/shared/evidence-contracts.ts`（新增 `ASR_ENV_MISSING`/`ASR_FAILED`/`ASR_TIMEOUT`/`ASR_VIDEO_MISSING`，更新两条「不执行 ASR」文案）。
  - 转写脚本与探测：`scripts/setup_models.sh`、`scripts/asr_caption.py`、`src/pipeline/funasr-caption-client.ts`。客户端**只做环境探测与路径解析**（`resolvePythonPath`、`probeEnvironment`、公开只读 `scriptPath`），不 spawn 子进程、不发网络，由 `src/main/index.ts` 注入任务编排（`projectRoot` 在打包版为 `''`，因此打包版探测返回 `ASR_ENV_MISSING`）。
  - 作业契约与 worker：`src/shared/download-contracts.ts`（`Bili23JobRequest` 新增 `asr-caption` 作业与 outcome）、`src/worker/stage-worker.ts`（**唯一 spawn Python CLI 的位置**：参数校验、600s 超时杀子进程、取消杀子进程、丢弃 stdout/stderr、`subtitles.srt` 经 `parseSrt` 且非空后原子写入 `source/attempt-NNN/funasr-zh.srt` 并返回 SHA-256 artifacts）、`src/main/stage-job-runner.ts`（对 `asr-caption` 返回外层 `null` 超时，由 worker 内层 600s 计时负责并返回 `ASR_TIMEOUT`）。
  - 编排与 IPC：`src/main/task-orchestration.ts`（`transcribeWithAsr(taskId)`：单飞队列与 `STAGE_BUSY`、前置阶段与产物校验、读取设置、经注入的结构化 `asrClient` 探测环境与取 `scriptPath`、校验视频存在、登记 `current` 字幕产物并置旧字幕 `superseded`、重置 `subtitle`/`package` 并 `scheduleChain` 自动继续、ASR 错误落到 `needs_user` 且不写 `diagnostic`；ASR 产物与 `asr-caption` 作业的 `attemptDirName` 使用当前 source attempt 目录 `resolveSourceAttemptDir(task)`，即 `material` 成功后的 `task.paths.source` 目录，与后续 `subtitle`/`package` worker 查找 `.srt` 的目录保持一致，而不是按 `subtitle` 阶段 attempt 计数新建 `source/attempt-NNN` 目录）、`src/main/ipc.ts`（固定通道 `tasks:transcribeAsr` + `trusted`/`withRootGuard`/`isValidTaskId`）、`src/preload/index.ts`（窄方法 `transcribeAsr`）。
  - UI：`src/renderer/task-panel.ts`（`TaskApi.transcribeAsr?`、`SUBTITLE_NO_TRACKS`/`SUBTITLE_NO_AVAILABLE` 及 ASR 失败码/`SUBTITLE_INVALID_FORMAT` 的 `needs_user` 状态显示「FunASR 转写」按钮与 `task-error` 错误展示，不自动触发）。
  - 文档与规格：`prd.md`、`roadmap.md`、`README.md`、`.viberigor/rules/project.md`、`architecture.md`、正式规格同步。
- **Upstream / downstream and interfaces**:
  - `tasks:retry`、`settings:update` 现有通道与语义不变；新增 `tasks:transcribeAsr(taskId)` 固定通道（origin 校验 + 白名单 + preload 窄方法）。
  - `subtitle`/`package` worker 作业契约不变；新增 `asr-caption` 短作业，与 `probe-parts`/`fetch-metadata` 同级。
  - 现有 `settings.json` v1 文件、任务目录结构、`task.json` schemaVersion 1 均不变。
- **Existing data and state**:
  - 旧任务无转写字样，仍需先有 `material` 成功与当前 attempt 的 `video.mp4`；若视频已被自动删除则转写返回 `ASR_VIDEO_MISSING`。
  - 新设置字段缺省空串，加载时归一为空串；保存时只写已知字段（现有 store 不保留未知顶层字段，本变更不依赖未知字段透传）。
  - 打包便携版仅含 `.vite/` 与裁剪 `package.json`，不提供 `.venv-funasr` 与 `scripts/asr_caption.py`，转写按钮点击后返回 `ASR_ENV_MISSING`；仅源码/开发目录可用。

## Decisions

1. **转写产物落成当前 source attempt 目录的普通 `.srt`，再走既有 `subtitle` 阶段**（放弃：直接在内存里挂字幕）。理由：与手工放 `.srt` 完全同构，复用发现/登记/解析/选择/`evidenceSha256` 全部既有路径，且用户可在素材目录看到并手工编辑；产物必须落在 `task.paths.source` 指向的当前 source attempt 目录（`subtitle`/`package` worker 的 `attemptDirName` 也由 `resolveSourceAttemptDir(task)` 决定），不能用 `subtitle` 阶段自身的 attempt 计数拼接新目录，否则后续 `subtitle` 阶段扫描不到文件。
2. **新增一次性安装脚本 + 应用只探测不安装**（放弃：应用自动建 venv 或复用系统 Python）。理由：与 `bili23`/`ffmpeg` 的外部依赖模型一致，避免 Electron 自动拉起数百 MB 模型下载、避免污染用户系统 Python。
3. **短作业 `asr-caption` 走 worker 且 Python 子进程归 worker 独占**（放弃：在主进程或 `FunAsrCaptionClient` 内 spawn）。理由：`subtitle` 正在 `needs_user`，需要一个独立、可取消、有界超时的用户动作把产物写盘；作业成功后由编排层重置 `subtitle` 阶段并重新调度既有 `subtitle → package` 链，避免状态机双重职责；同时满足架构边界（`src/main/` 不导入 `src/external`、不导入 `node:child_process`），主进程只经 `src/main/index.ts` 注入的 `FunAsrCaptionClient` 获得探测结果与 `scriptPath`。
4. **设置项挂在「进阶」页，与 `ffmpegPath`/`bili23Command` 同类**（放弃：独立 ASR 页）。理由：三字段都是外部工具路径/参数，与现有页面语义一致，无新页面与导航改动。
5. **环境变量与路径解析统一非空判定**（放弃：直接用 `??` 回退）。理由：避免执行段 45/46 的空串短路缺陷；`asrPythonPath` 为空才回退 `.venv-funasr\Scripts\python.exe`（POSIX 为 `.venv-funasr/bin/python`）。
6. **错误只输出固定错误码 + 固定指引文案**（放弃：透传 Python 原始 stderr）。理由：stderr 含本地绝对路径、模型缓存路径甚至用户视频文件名，既违反现有错误契约也泄露隐私；worker 丢弃 stdout/stderr 内容，不写 `diagnostic`，任务事件与 UI 仅含固定错误码/文案/指引，主进程还负责把 `WORKER_TIMEOUT` 映射为 `ASR_TIMEOUT`、`WORKER_CRASHED` 映射为 `ASR_FAILED`。
7. **`asr-caption` 不套用短阶段超时，由 worker 内层计时**（放弃：外层 `stageTimeoutMs` 同时限制转写）。理由：`stageTimeoutMs`（默认短阶段超时）不适用于分钟级转写；外层对 `asr-caption` 返回 `null` 让 worker 的 600s 计时权威并杀子进程返回 `ASR_TIMEOUT`，`run.cancelled` 走既有取消路径并返回 `DOWNLOAD_CANCELLED`。
8. **转写文件固定命名 `funasr-zh.srt`**（放弃：按 `asrLanguage` 动态命名并在 `subtitle` 阶段扩展语言推断）。理由：`inferLanguageAndType` 以文件名中的 `zh` 判定中文语言，并在名称规则中把 `funasr` 文件名前缀识别为 AI 字幕（rank 1）；固定文件名保证主目标「无字幕视频生成中文字幕」可预测；`asrLanguage` 默认 `zh` 作为 CLI 参数，填非 `zh` 时产物仍命名为 `funasr-zh.srt` 并按中文 AI 字幕分类，这是已文档化的高级覆盖限制，后续如需真正多语言产物命名属于新变更。

## Compatibility

- `settings.json` 保持 `schemaVersion: 1`；`asrPythonPath`/`asrModel`/`asrLanguage` 为字符串字段，旧文件缺三键时加载为空串；旧版本读取含这三个新键的文件时忽略未知字段（现有 store 保存时只写已知字段），不会损坏，无需迁移。损坏/未来版本恢复行为不变。
- `task.json` schemaVersion 1、字段集合与旧任务不变；转写产物仅作为 `current` `subtitle` artifact 登记，旧的 `current` 字幕 artifact 置 `superseded`。
- 旧 `SUBTITLE_NO_TRACKS`/`SUBTITLE_NO_AVAILABLE` 错误码语义与 UI 分派不变，仅 `retryAction` 文案补上可选的 FunASR 转写说明并去掉「MVP 不执行 ASR 转写」绝对表述；两者仍保留素材目录绝对路径、语言选择器（仅 `NO_AVAILABLE`）与恰好一次的 retryAction。
- 打包便携版仅含 `.vite/` + `package.json`，不含 `scripts/asr_caption.py` 与 `.venv-funasr`，本地 FunASR 不可用（探测返回 `ASR_ENV_MISSING`），不影响其它阶段与手工 `.srt` 路径。
- `external-tool-paths` 能力由 `application-settings` + 新增 `funasr-transcription` 覆盖，不额外改 `external-tool-paths` 正式规格。

## Regression Scope

- 设置：默认归一、部分更新、未知键拒绝、损坏/未来版本恢复、三页重置、preload 通道白名单与数量。
- 字幕与证据包：中文人工→中文 AI→指定语言优先级、零候选/语言不匹配两码、手工未登记 `.srt`、SRT 解析、600 秒分块、7 文件包、同指纹幂等与版本回滚。
- 任务编排：单飞队列、`STAGE_BUSY`、`tasks:retry` 与取消、自动删除四类产物、结果校验。
- 外部边界：主进程/renderer 不接触 Cookie、不执行外部文本中的命令、不通用 invoke，`src/main` 不导入 `../external/` 与 `node:child_process`，`src/pipeline/funasr-caption-client.ts` 无 spawn/网络调用。

## Rollback

- 代码回退：撤销本变更提交即可恢复原有 `SUBTITLE_NO_TRACKS`/`SUBTITLE_NO_AVAILABLE` 行为；`settings.json` 中若残留三个新字段，旧版加载器会忽略未知字段（旧版再次保存时丢弃），不影响旧版读取，无需迁移。
- 环境回退：删除 `.venv-funasr` 目录与已生成的 `funasr-zh.srt` 即可；应用不创建系统级状态，不修改 `bili23` 配置与 `cookie.json`。
- 验证：回退后 `npm test`/`npm run lint`/`npm run typecheck` 与 `SUBTITLE_NO_TRACKS` 手工放 `.srt` 路径可用。

## Checkpoints

- **CP1**：设置契约与 UI（任务 1.1–1.4）+ 错误契约与安装/转写脚本（任务 2.1–2.2），验证设置与 CLI 单元/集成通过。
- **CP2**：`FunAsrCaptionClient`（探测）与 worker `asr-caption` 作业（任务 3.1–3.2）+ 编排/IPC/preload（任务 4.1–4.2），验证作业与 IPC 集成通过。
- **CP3**：UI 按钮与文档更新（任务 5.1–5.2）+ 端到端集成（任务 6.1），全量回归通过。

## Risks / Trade-offs

- **模型首次下载慢或网络不可用** → 下载完全由用户执行安装脚本完成，应用只探测并给明确错误码；脚本输出清晰进度与失败原因。
- **Windows 路径与 Python 版本差异** → 脚本显式要求 Python 3.10+，应用同时探测 Windows `Scripts\python.exe` 与 POSIX `bin/python`，并允许 `asrPythonPath` 覆盖。
- **转写耗时超过短阶段超时** → `asr-caption` 不套外层短阶段 `stageTimeoutMs`，由 worker 使用固定 600s 上限，超时杀掉 Python 子进程并返回 `ASR_TIMEOUT`，不留下半成品字幕；用户取消时终止子进程并返回 `DOWNLOAD_CANCELLED`。
- **转写文本含伪造字幕锚点或命令** → 先写临时文件并校验 `parseSrt` 与 SHA-256 后再原子重命名为 `funasr-zh.srt`，之后完全按既有不可信字幕规则渲染。
- **Python stderr 泄露路径** → worker 不向事件/UI 透传 stdout/stderr，只返回固定错误码与固定指引。
- **`asrLanguage` 与固定文件名不一致** → 文档明确该字段默认 `zh`，非 `zh` 输出仍以 `funasr-zh.srt` 保存并按中文 AI 候选分类。
- **打包便携版无本地环境** → 不提供 `scripts/asr_caption.py`/`.venv-funasr`，点击转写返回 `ASR_ENV_MISSING` 与安装指引；不阻塞其它功能。

## Open Questions

None（关键取舍已由用户逐项确认；测试语音样本由用户在验收时提供，不影响任务清单）。
