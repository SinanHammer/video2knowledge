# Proposal

## Why

可选本地 FunASR 转写已实现并通过测试，但打包便携版只包含 `.vite/`、裁剪后的 `package.json` 与 `resources/processing-rules`，不包含 `scripts/asr_caption.py` 与 `scripts/setup_models.sh`。用户在便携包中点击「FunASR 转写」时即使本机已准备 Python/FunASR 环境，应用也没有可调用的转写脚本，安装脚本也不在包内，功能实际上只能在源码/开发目录使用。用户已选择「打包脚本，不内置模型」：随包分发脚本，Python 虚拟机与模型仍由用户在便携目录手动准备。

## Classification

- **Type**: feature
- **Level**: L2（C2/R2）— 改动打包资源清单、主进程脚本/默认环境路径解析与错误指引文案，涉及打包正式规格与便携版应用包内容；不改变 IPC、任务数据/状态机、持久化 schema 与外部进程执行边界。

## What Changes

1. **便携包随包分发 FunASR 脚本**：在 `forge.config.mjs` 的 `extraResource` 中增加 `scripts/asr_caption.py` 与 `scripts/setup_models.sh`，使打包 zip 的 `resources/` 下包含 `asr_caption.py` 与 `setup_models.sh`；`.venv-funasr`、FunASR 依赖与 SenseVoiceSmall/fsmn-vad 模型权重不进入应用包，`app.asar` 仍只含 `.vite/` 与 `package.json`。
2. **打包版从 `resources` 定位脚本与默认环境**：新增可单测的 FunASR 客户端路径解析函数；打包版 `scriptPath` 指向 `<resourcesPath>/asr_caption.py`，默认 `.venv-funasr` 指向便携目录根（`resourcesPath` 的上一级，即解压后 `video2knowledge.exe` 所在目录），与 `resources/setup_models.sh` 的 `ROOT_DIR` 计算一致；源码/开发目录保持项目根 `scripts/asr_caption.py` 与项目根 `.venv-funasr`。
3. **错误与设置提示同步**：`ASR_ENV_MISSING` 的固定 `retryAction` 提示源码目录运行 `bash scripts/setup_models.sh --with-funasr`、便携目录运行 `bash resources/setup_models.sh --with-funasr` 或设置 `asrPythonPath`；进阶设置页 Python 路径说明改为「项目/便携目录内 `.venv-funasr`」。
4. **测试与文档同步**：更新 FunASR 客户端单测、打包配置单测、便携包集成测试与 README/规则/架构/PRD/正式规格中「便携版不含脚本/本地环境」的表述为「随包含脚本，不含 `.venv-funasr` 与模型」。

## Existing Behavior To Preserve

- FunASR 仅由用户主动点击触发，由 worker 的 `asr-caption` 作业执行；主进程不 spawn 外部进程、不导入 `src/external/`，不自动安装依赖或下载模型，不上传 Cookie/视频/字幕。
- 源码/开发目录的默认路径（项目根 `scripts/asr_caption.py` 与 `.venv-funasr`）、`asrPythonPath` 非空覆盖优先、`.venv-funasr` 空回退、POSIX 可执行位检查与固定错误码/不含绝对路径的错误文案保持不变。
- `app.asar` 仍只含 `.vite/` 与裁剪 `package.json`；zip 不含 `scripts/` 目录、源码、测试、文档、日志、用户数据、任务目录、`settings.json`、`cookie.json`、`.venv-funasr` 或模型权重。
- 便携版未准备环境时仍返回 `ASR_ENV_MISSING`，手工放置 `.srt`、语言选择器与重试路径保持可用。

## Acceptance Criteria

1. `forge.config.mjs` 的 `extraResource` 显式包含 `resources/processing-rules`、`resources/icon.ico`、`scripts/asr_caption.py`、`scripts/setup_models.sh`。
2. 打包后 zip 的 `resources/` 包含 `asr_caption.py` 与 `setup_models.sh`，且不包含 `.venv-funasr`、模型权重或顶层 `scripts/` 目录；`app.asar` 仍只含 `.vite/` 与 `package.json`。
3. 打包模式（`isPackaged: true`）下 FunASR 客户端解析出 `scriptPath = <resourcesPath>/asr_caption.py`、默认 Python 路径为 `<便携目录>/.venv-funasr/Scripts/python.exe`（Windows）或 `bin/python`（POSIX）；源码模式仍解析项目根 `scripts/asr_caption.py` 与项目根 `.venv-funasr`。
4. 以临时便携目录构造 `resources/asr_caption.py` 与便携根 `.venv-funasr` 后，打包模式 `probeEnvironment` 在未设置 `asrPythonPath` 时返回 `{ ok: true, pythonPath: <便携根>/.venv-funasr/... }`；缺少 Python 或脚本时返回 `ASR_ENV_MISSING` 且文案不含绝对路径。
5. `ASR_ENV_MISSING` 的 `retryAction` 为单行固定文案，包含 `scripts/setup_models.sh`、`resources/setup_models.sh` 与 `asrPythonPath` 指引，不含 Windows 绝对路径、反斜杠或原始异常。
6. `npm run typecheck`、`npm run lint`、全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 通过；`npm run make` 与 `VIDEO2KNOWLEDGE_PACKAGING=1 npm test -- portable-package` 通过，新 zip 体积与旧包基本一致且含 FunASR 脚本。

## Affected Capabilities

- `funasr-transcription`（修改：便携版脚本位置与默认环境、缺失环境场景）
- `portable-package`（修改：zip 资源清单包含 FunASR 脚本且不含环境/模型）
- 关联文档同步：`prd.md`、`README.md`、`.viberigor/rules/project.md`、`.viberigor/artifacts/project/architecture/architecture.md`
