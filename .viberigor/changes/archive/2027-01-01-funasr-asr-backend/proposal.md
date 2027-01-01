# Proposal

## Why

已确认的 PRD 原先规定「没有可用字幕时任务失败，不进行 ASR 转写」，因此大量无中文字幕的 B 站视频在第一版里会停在 `needs_user`（`SUBTITLE_NO_TRACKS` / `SUBTITLE_NO_AVAILABLE`），只能由用户手工寻找并放入 `.srt`。第一版已跑通，本变更在保留该主链路的前提下补充本地 FunASR（SenseVoice-Small）转写能力，让无字幕视频也能由用户主动生成带时间锚点的中文字幕并继续证据包与知识笔记流程。

## Classification

- **Type**: feature
- **Level**: L3（复杂度 C3、风险 R3）—— 跨主进程/renderer/worker/设置持久化/外部 Python 环境多个模块，改动 `subtitle` 阶段状态机、固定 IPC 白名单、`settings.json` 字符串字段与正式规格中「不执行 ASR」的约束，且引入外部模型推理进程与超时/错误边界。

## What Changes

1. **新增一次性 FunASR 环境安装脚本**（`scripts/setup_models.sh`，支持 `--with-funasr`）：使用 Python 3.10+ 创建独立 `.venv-funasr` 虚拟环境，安装 `funasr` 及其依赖，并准备 SenseVoice-Small 模型；Windows 下探测路径为 `.venv-funasr\Scripts\python.exe`（POSIX 为 `.venv-funasr/bin/python`）。脚本仅由用户手动执行，应用不自动安装依赖或下载模型。
2. **新增 FunASR CLI、环境探测与本地转写执行边界**：`scripts/asr_caption.py` 接受 `--video`、`--out-dir`、`--language`、`--asr-backend funasr`（及可选 `--model`），调用 SenseVoice-Small 生成合法 UTF-8 SRT，可被现有 `parseSrt` 解析；`src/pipeline/funasr-caption-client.ts` 只负责解析/探测 Python 可执行文件与脚本路径（不 spawn、不发网络），由 `src/main/index.ts` 注入任务编排；Python 子进程由 worker 的 `asr-caption` 作业独占 spawn（主进程不导入 `node:child_process`，不直接导入 `src/external`），600 秒超时或用户取消时杀子进程，不向 UI/任务记录透传 stdout/stderr。
3. **新增用户主动触发的 `subtitle` 阶段转写动作**：当 `subtitle` 为 `needs_user` 且错误码为 `SUBTITLE_NO_TRACKS` 或 `SUBTITLE_NO_AVAILABLE`（以及此前转写失败留下的 ASR 错误码或非法输出留下的 `SUBTITLE_INVALID_FORMAT`）时，任务详情展示「FunASR 转写」按钮；点击后经固定 IPC 通道 `tasks:transcribeAsr(taskId)` 与 preload 窄方法 `transcribeAsr` 调用 worker 对当前 attempt 的 `video.mp4` 转写，生成 `source/attempt-NNN/funasr-zh.srt` 并登记为 `current` 的 `subtitle` 产物，随后自动继续 `subtitle → package` 链（既有中文优先选择与证据包流程）。转写单飞（并发/占用返回 `STAGE_BUSY`）、可取消、不自动触发；转写结果视为不可信纯文本，不自动执行其中命令或提示词。
4. **环境与错误边界**：转写前探测 Python 可执行文件路径（设置项或默认 `.venv-funasr`）与 `scripts/asr_caption.py` 可用性；缺失返回 `ASR_ENV_MISSING`，视频缺失返回 `ASR_VIDEO_MISSING`，CLI 非零退出或 worker 崩溃返回 `ASR_FAILED`，超时返回 `ASR_TIMEOUT`，输出为空/SRT 非法不写半成品（非法 SRT 返回 `SUBTITLE_INVALID_FORMAT`）；失败后 `subtitle` 停留在 `needs_user`，错误只含固定错误码与不含本地绝对路径/原始 stderr 的指引，不写 `task.json` 半成品字幕、不生成 `package/`，用户仍可再次点击「FunASR 转写」或手工放 `.srt` 后重试。
5. **设置面板「进阶」页补充 3 个字符串字段（四处实现位置）**：`asrPythonPath`（FunASR 虚拟环境 Python 路径，空回退探测 `.venv-funasr`）、`asrModel`（空回退 `iic/SenseVoiceSmall`）、`asrLanguage`（转写语言，空回退 `zh`）。实现分布在 `src/shared/settings-schema.ts`（类型）、`src/pipeline/settings-store.ts`（归一/默认/保存校验与白名单）、`src/main/ipc.ts` 既有 `settings:update`（透传，不新增设置通道）、`src/renderer/settings-panel.ts`（进阶页输入与重置）。三者默认空字符串，写入 `settings.json` 时 `schemaVersion` 保持 1；旧文件缺三键加载为空串，旧版本读取含新键的文件时忽略未知字段（不依赖未知字段透传）。`settings:update` 对三者做字符串校验，非字符串返回 `INVALID_SETTING_VALUE` 且不写盘；「全部重置为默认」「重置本页为默认」同步覆盖。
6. **同步修订已确认的约束与文案**：更新 `prd.md`（含新增 R17）、`roadmap.md`、`.viberigor/rules/project.md`、`README.md`、`architecture.md`、`src/shared/evidence-contracts.ts` 与正式规格中「MVP 不执行 ASR 转写」「首版不得提前接入 Python/Whisper」的绝对表述，标明 FunASR 为可选、用户主动触发的本地转写后端，手工放 `.srt` 仍为首选路径，打包便携版不包含本地 FunASR 环境。

## Existing Behavior To Preserve

依据 `.viberigor/specs/subtitle-evidence-package/spec.md`、`.viberigor/specs/application-settings/spec.md` 及代码核实：

1. 字幕选择优先级保持 **中文人工 → 中文 AI → 指定语言人工 → 指定语言 AI → 其他**，同 rank 按文件名码点升序；`src/pipeline/subtitle-processor.ts` 的 `selectSubtitle` 不变，仅在 `inferLanguageAndType` 增加 `funasr` 文件名前缀识别为 AI（`funasr-zh.srt` 因文件名含 `zh` 且命中 `funasr` 被判为中文 AI，rank 1）。
2. `current` attempt 内递归发现 `.srt`、路径越界拒绝、登记产物 SHA-256 校验与用户手工放入未登记 `.srt` 的接受行为不变（规格「Candidate SRT discovery and subtitle selection」）。
3. `SUBTITLE_NO_TRACKS` 仍不渲染语言选择器、显示素材目录绝对路径；`SUBTITLE_NO_AVAILABLE` 仍渲染语言选择器；两者的 `retryAction` 仍恰好渲染一次（`src/renderer/task-panel.ts`、规格「Task detail displays subtitle and package state」）；两者同时新增「FunASR 转写」按钮，不自动触发。
4. SRT 解析（`HH:MM:SS,mmm --> HH:MM:SS,mmm`、cue ID `T<episode-pad2>-<seq-pad6>`）、600 秒证据分块、任务包目录生成流程与规则（由 `package` 阶段负责，本变更不改动）、`evidenceSha256`/`packageRevision` 版本回滚与两阶段目录 swap 全部不变。
5. `tasks:retry(taskId, stage, options?)` 单飞队列、`STAGE_BUSY`、`INVALID_SUBTITLE_LANGUAGE`、`settings:update` 拒绝 `autoDelete*` 与未知键、旧 `settings.json` 缺字段恢复默认与损坏/未来版本恢复均不变；`settings.json` 现有 store 不保留未知顶层字段，本变更不假设透传。
6. 外部 Python/FunASR 进程不接触 B 站 Cookie，不读取 `cookie.json`，不向远端发送视频或字幕内容；仍只在本地处理。打包便携包仅含 `.vite/` 与 `package.json`，本地 FunASR 环境不可用（探测返回 `ASR_ENV_MISSING`），仅源码/开发目录支持。

## Acceptance Criteria

1. 在 Windows 本机执行 `bash scripts/setup_models.sh --with-funasr` 后，`.venv-funasr\Scripts\python.exe -c "import funasr"` 退出码为 0，且 SenseVoice-Small 模型可被加载（POSIX 环境对应 `.venv-funasr/bin/python -c "import funasr"`）。
2. `python scripts/asr_caption.py --video <含中文语音样本> --out-dir <临时目录> --language zh --asr-backend funasr` 产出合法 `subtitles.srt`，其内容与样本中文语音相符且可被 `parseSrt` 解析出有序 cue。
3. 无 `.srt` 候选导致 `subtitle` 为 `needs_user` + `SUBTITLE_NO_TRACKS` 时，任务详情显示「FunASR 转写」按钮并保留素材目录绝对路径、不显示语言选择器；点击后在当前 attempt 生成 `funasr-zh.srt`、登记 `current` `subtitle` 产物，随后自动继续 `subtitle → package` 链并成功产出任务包（包含 `source.json` 等必需文件，`source.json` 引用 `funasr-zh.srt`）。
4. 有候选但语言不匹配导致 `SUBTITLE_NO_AVAILABLE` 时，语言选择器与手工放 `.srt` 指引保留，同时提供「FunASR 转写」按钮；转写成功后按既有中文优先规则选中 `funasr-zh.srt`（原非中文候选的 rank 低于中文 AI，故被选中）并继续出包。
5. 设置面板「进阶」页显示并可保存 `asrPythonPath`、`asrModel`、`asrLanguage`；`settings:get` 返回归一化默认空串；旧 `settings.json`（无这 3 键）加载后仍有效且保存后 `schemaVersion: 1`；非法非字符串值返回 `INVALID_SETTING_VALUE` 且不写盘；页面与全部重置均恢复空串。
6. 环境缺失（`asrPythonPath` 指向不存在文件或脚本缺失）、脚本非零退出、超时、输出为空或 SRT 格式非法时，返回稳定错误码与不含绝对路径/原始异常的指引，不写入 `task.json` 半成品字幕产物、不生成 `package/`，失败后 `subtitle` 保持 `needs_user`，用户仍可手工放 `.srt` 后重试成功。
7. 全量测试（`npm test`）、`npm run lint`、`npm run typecheck` 通过；新增测试覆盖设置字段、转写状态机、错误边界与 UI 按钮分支。

## Capabilities

### New Capabilities
- `funasr-transcription`: 用户主动触发时，由 worker 调用本机独立 FunASR 环境对当前 attempt 视频转写中文 SRT 并登记为可选字幕来源，且对缺失环境、超时、取消与非法输出给出可恢复反馈。

### Modified Capabilities
- `subtitle-evidence-package`: 修改「Candidate SRT discovery and subtitle selection」「Task detail displays subtitle and package state」中「不执行 ASR / 不提供自动转写」的绝对约束，改为允许由用户显式触发 FunASR 转写且不改变既有优先级与手工 `.srt` 路径。
- `application-settings`: 新增 `asrPythonPath`/`asrModel`/`asrLanguage` 三个字符串设置字段与「进阶」页表单，保持 `schemaVersion: 1`，旧文件缺字段加载为空串。
- `external-tool-paths`: 不单独修改；FunASR 路径由 `application-settings` 与 `funasr-transcription` 覆盖。

## Source

- 本需求来自用户口述与后续逐项澄清（见 `.viberigor/state/workflow-state.md` 执行段 49 事件历史），无外部需求文档；用户最初给出的参考命令为 `bash scripts/setup_models.sh --with-funasr`、`.venv-funasr/bin/python -c "import funasr"` 与 `scripts/asr_caption.py --video test.mp4 --out-dir ./output --language zh --asr-backend funasr`，核实这些文件在当前仓库与 git 历史中均不存在，故按本提案新建。

## Impact

- 直接改动：`src/shared/settings-schema.ts`、`src/pipeline/settings-store.ts`、`src/main/ipc.ts`、`src/renderer/settings-panel.ts`、`src/shared/evidence-contracts.ts`、`src/renderer/task-panel.ts`、`src/main/task-orchestration.ts`、`src/main/index.ts`、`src/preload/index.ts`、`src/main/stage-job-runner.ts`、`src/worker/stage-worker.ts`、`src/shared/download-contracts.ts`、`src/pipeline/subtitle-processor.ts`（选择优先级不变，名称分类把 `funasr` 前缀识别为 AI）；新增 `src/pipeline/funasr-caption-client.ts`、`scripts/setup_models.sh`、`scripts/asr_caption.py` 及对应单测/集成测试。
- 受牵动接口：固定 IPC 通道白名单新增 `tasks:transcribeAsr`，`tasks:retry` 行为不变，新增可选字符串设置字段写入 `settings.json`（`schemaVersion` 不变，旧文件兼容）。
- 外部依赖：Python 3.10+、FunASR、SenseVoice-Small 模型（首次由用户执行脚本下载）；运行期仅调用本机进程，不打包进 Electron zip，打包便携版不支持本地 FunASR。
- 文档回写：`prd.md`、`roadmap.md`、`.viberigor/rules/project.md`、`README.md`、`architecture.md` 与相关正式规格。
