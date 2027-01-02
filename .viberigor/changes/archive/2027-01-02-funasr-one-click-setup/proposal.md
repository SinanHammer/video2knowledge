# Proposal

## Why

当前本地 FunASR 转写环境缺失时，应用只返回 `ASR_ENV_MISSING` 和一条手动指引：用户需自行安装 Python 3.10+、在终端运行 `bash scripts/setup_models.sh --with-funasr`，等待创建 `.venv-funasr`、`pip install funasr`（含数 GB 的 torch 依赖）和模型下载。整条链路要求用户读指引、开终端、看懂英文报错，门槛高且中途无进度反馈。应用本身已有环境探测（`probe`）、根目录解析和系统 Python，缺的只是「点一下，应用代为执行安装并显示进度」的入口。一键安装把「环境缺失 → 用户放弃」的断点变成「点一下 → 进度可见 → 自动就绪」。

## Classification

- **Type**: feature
- **Level**: L2（复杂度 C2：新增 `scripts/setup_funasr.py`、IPC `funasr.setup.start`、preload 方法与渲染层按钮/进度面板，不改既有转写链路；风险 R2：子进程只在用户显式点击后启动，探测逻辑、`asrPythonPath` override、源码/便携根目录解析、`asr_caption.py` CLI 契约均不变，无数据迁移）

## What Changes

1. 新增 `scripts/setup_funasr.py`：纯标准库 Python 安装脚本，依次执行「创建 `.venv-funasr` → `pip install funasr>=1.4.29,<2` → 预热 SenseVoiceSmall 与 `fsmn-vad` 模型缓存」，每步输出一行进度，幂等可重跑（已存在的步骤跳过或复用），失败时以非零退出码结束并输出原因。
2. 主进程新增 IPC `funasr.setup.start`：以系统 Python 启动 `setup_funasr.py` 子进程，cwd 沿用现有源码/便携根目录解析；子进程 stdout/stderr 逐行推送到渲染层；支持取消（终止子进程）；结束时回报退出状态。
3. `src/renderer/task-panel.ts` 在 `ASR_ENV_MISSING` 分支新增「一键安装环境」按钮与进度日志面板：点击后展示逐行进度、可取消；安装成功后自动重新探测，探测通过则点亮「FunASR 转写」入口并刷新任务列表；失败时展示错误原因，保留既有手动指引文案。
4. 系统无 Python 或 Python 低于 3.10 时，安装入口给出明确提示「需先安装 Python 3.10+」，不代装 Python。
5. 更新 `funasr-transcription` 规格：将「The application MUST NOT automatically install dependencies or download models」改写为「探测与转写执行时不得自动安装；仅当用户显式点击一键安装后方可安装依赖与下载模型」，并新增一键安装场景（安装成功点亮、安装失败保留手动指引、安装中可取消、缺 Python 提示）。
6. `ASR_ENV_MISSING` 既有错误码、`retryAction` 手动指引文案、`setup_models.sh` 手动安装路径全部保留，一键安装是并行的另一条入口而非替代。

## Existing Behavior To Preserve

- 环境探测（`src/pipeline/funasr-caption-client.ts` 的 `probe`）逻辑、`ASR_ENV_MISSING`/`ASR_FAILED`/`ASR_TIMEOUT` 错误码与文案、转写执行链路（`asr_caption.py` CLI 参数契约）不变。
- `asrPythonPath` override 机制、源码目录与便携目录根目录解析、`.venv-funasr` 默认路径约定（Windows `.venv-funasr\Scripts\python.exe` / POSIX `.venv-funasr/bin/python`）不变。
- `bash scripts/setup_models.sh --with-funasr` 手动安装路径继续可用；便携构建仍不随包携带 `.venv-funasr` 与模型权重。
- 探测与转写执行过程本身绝不自动安装依赖或下载模型（规格既有约束的保留部分）。

## Acceptance Criteria

1. 在系统已装 Python 3.10+ 且无 `.venv-funasr` 的机器上：触发转写得到 `ASR_ENV_MISSING` 后点击「一键安装环境」，进度面板逐行输出安装日志；安装完成后应用自动重新探测，「FunASR 转写」入口点亮，可发起转写并生成可解析的 `subtitles.srt`。
2. 一键安装成功后再次点击，脚本幂等完成（已就绪步骤跳过），不报错、不重复下载模型。
3. 系统未安装 Python 时，点击一键安装得到明确提示「需先安装 Python 3.10+」，应用不尝试自动安装 Python，且保留手动指引。
4. 安装进行中用户点击取消，子进程被终止，UI 回到失败/可重试状态，应用不触发任何后续自动转写。
5. 安装失败（如网络失败）时，进度面板展示错误原因，`ASR_ENV_MISSING` 手动指引文案仍在，重新探测结果保持「环境缺失」，不进入错误就绪状态。
6. `npm test`、`npm run lint`、`npm run typecheck` 全部通过，新增测试覆盖 setup 脚本核心分支、IPC 启动/取消/日志推送与渲染层按钮行为。

## Capabilities

### New Capabilities
None

### Modified Capabilities
- `funasr-transcription`: 改写「FunASR transcription environment and CLI」中「MUST NOT automatically install dependencies or download models」条款为「探测与转写执行时不得自动安装；用户显式点击一键安装后方可执行安装与模型下载」，新增「用户通过应用一键安装 FunASR 环境」场景（含成功点亮、失败保留指引、可取消、缺 Python 提示）。

## Impact

- 直接改动：新增 `scripts/setup_funasr.py`、`tests/unit/setup_funasr.test.ts`；`src/main/ipc.ts`（注册 `funasr.setup.start`）、`src/preload/index.ts`（`startFunAsrSetup` / `onFunAsrSetupLog`）、`src/renderer/task-panel.ts`（`ASR_ENV_MISSING` 分支按钮与进度面板）；`tests/unit/funasr-caption-client.test.ts` 或新增 IPC 单测；`src/shared/evidence-contracts.ts` 视需要补充安装相关文案常量。
- 牵动：`ASR_ENV_MISSING` 分支的渲染层交互多一条按钮路径，既有「复制手动指引」路径不变；主进程多一条子进程管理路径（启动、逐行推送、取消），失败不影响既有转写失败路径。
- 资源占用：安装过程下载 torch 依赖数 GB 与约 1GB 模型，属用户主动触发的长耗时操作，进度面板需支持滚动与取消。
