# Design

## Context

用户已确认采用「打包脚本，不内置模型」：便携包应包含可手动执行的 FunASR 安装脚本与转写 CLI，但不内置 `.venv-funasr`、FunASR 依赖或模型权重。相关归档经验：

- `.viberigor/changes/archive/2027-01-01-funasr-asr-backend/knowledge.md`：FunASR 环境解析统一非空判定、错误文案只含固定错误码与无绝对路径指引、worker 独占 spawn Python；本次沿用这些边界，仅改打包后的脚本/默认环境位置。
- `.viberigor/changes/archive/2027-01-01-package-full-skill-single-prompt/knowledge.md`：打包资源通过 `extraResource` 显式列入并由启动校验/集成测试核对；本次沿用显式 `extraResource` 与便携包集成测试精确清单的方式。
- `.viberigor/changes/archive/2026-12-30-settings-enhancement/knowledge.md`：主进程资源路径解析集中在 `app-resources.ts` 并以 `isPackaged`/`resourcesPath`/`appPath` 注入便于单测；本次采用同样的纯函数路径解析思路。

现状核实：

- `forge.config.mjs` 的 `extraResource` 为 `['resources/processing-rules', 'resources/icon.ico']`；`@electron/packager` 将每个 `extraResource` 复制到 `resources/<basename>`，因此加入 `scripts/asr_caption.py` 与 `scripts/setup_models.sh` 会落到 `resources/asr_caption.py` 与 `resources/setup_models.sh`，无需新增构建脚本或改动 whitelist。
- `scripts/setup_models.sh` 以 `ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"` 计算根目录：源码下 `scripts/..` 为仓库根；便携版 `resources/setup_models.sh` 的 `..` 为解压后的便携目录根（`video2knowledge.exe` 所在目录），虚拟环境 `.venv-funasr` 创建在该目录。
- `src/main/index.ts` 当前打包时传 `projectRoot: ''` 且 `scriptPath: path.resolve(app.getAppPath(), 'scripts', 'asr_caption.py')`（打包后 `app.getAppPath()` 指向 `app.asar`，无 `scripts/`）；`FunAsrCaptionClient` 用 `projectRoot/.venv-funasr` 作为默认 Python 路径。
- 打包便携版 `process.resourcesPath` 为解压目录下的 `resources`，其父目录即便携目录根。

## Goals / Non-Goals

**Goals:**

- 便携版 zip 的 `resources/` 含 `asr_caption.py` 与 `setup_models.sh`，用户可在解压目录运行 `bash resources/setup_models.sh --with-funasr` 创建 `.venv-funasr`，再点击「FunASR 转写」使用。
- 打包模式 FunASR 客户端默认探测便携目录根 `.venv-funasr`，`asrPythonPath` 显式设置仍优先；缺环境返回 `ASR_ENV_MISSING`。
- 保持 zip 体积基本不变（仅新增两个小脚本），不增加 `.venv-funasr`/模型权重。

**Non-Goals:**

- 不内置 Python、FunASR 依赖、模型权重，不自动安装或下载模型。
- 不改变 worker `asr-caption` 作业、IPC、设置 schema、任务状态机、错误码语义与主进程安全边界。
- 不改动 `scripts/setup_models.sh` 的虚拟环境位置与依赖安装逻辑（仅按需同步使用说明文档）。

## Impact Analysis

- **Direct changes**:
  - `forge.config.mjs`：`extraResource` 追加 `'scripts/asr_caption.py'`、`'scripts/setup_models.sh'`。
  - `src/pipeline/funasr-caption-client.ts`：新增导出 `resolveFunAsrCaptionClientOptions({ isPackaged, resourcesPath, appPath })` 纯函数；打包模式返回 `{ projectRoot: path.dirname(resourcesPath), scriptPath: path.join(resourcesPath, 'asr_caption.py') }`，源码模式返回 `{ projectRoot: path.resolve(appPath), scriptPath: path.resolve(appPath, 'scripts', 'asr_caption.py') }`；更新 `resolveDefaultProjectRoot` 注释说明打包版由调用方传入资源解析结果。
  - `src/main/index.ts`：`new FunAsrCaptionClient(resolveFunAsrCaptionClientOptions({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath, appPath: app.getAppPath() }))`。
  - `src/shared/evidence-contracts.ts`：`ASR_ENV_MISSING.retryAction` 更新为同时覆盖源码与便携脚本路径的固定单行指引。
  - `src/renderer/settings-panel.ts`：FunASR Python 路径说明文案更新为「项目/便携目录内 `.venv-funasr`」。
  - `tests/unit/funasr-caption-client.test.ts`：新增开发/打包路径解析、便携目录 fake 环境探测、缺失返回 `ASR_ENV_MISSING` 且不泄露路径用例。
  - `tests/unit/evidence-contracts.test.ts`：补充 `ASR_ENV_MISSING` 指引包含两个脚本路径且保持脱敏单行。
  - `tests/unit/portable-package-config.test.ts`：更新 `extraResource` 精确断言。
  - `tests/integration/portable-package.test.ts`：zip 必需文件与 `resources/` 精确清单加入 `resources/asr_caption.py`、`resources/setup_models.sh`；断言无 `.venv-funasr`/模型、顶层 `scripts/` 禁止规则保持；解压后校验脚本存在且与仓库源文件逐字节一致。
  - 文档与正式规格：`README.md`、`.viberigor/rules/project.md`、`.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/artifacts/project/product/prd.md`、`.viberigor/specs/funasr-transcription/spec.md`、`.viberigor/specs/portable-package/spec.md`。
- **Upstream / downstream and interfaces**:
  - 不变：`FunAsrCaptionClient` 对外 `resolvePythonPath`/`probeEnvironment`/`scriptPath`、`FunAsrCaptionClientOptions` 形状、任务编排对 `asrClient` 的使用、worker `asr-caption` 作业契约、固定 IPC 白名单、`settings.json` v1。
  - 新增：`resolveFunAsrCaptionClientOptions` 导出（内部模块辅助函数，用于 `src/main/index.ts` 与单测）。
- **Existing data and state**:
  - 无 `settings.json`/`task.json` 数据变化；便携版旧 zip 无脚本时行为与原来一致（`ASR_ENV_MISSING`）。新 zip 解压后用户已有或新建的便携根 `.venv-funasr` 可直接被探测；若用户此前把 `.venv-funasr` 放在别处，可在设置中填 `asrPythonPath`。
  - 已生成的任务与字幕不受影响。

## Decisions

1. **直接通过 `extraResource` 复制脚本到 `resources/`**（放弃：新增 `resources/funasr/` 目录并在构建前拷贝脚本；放弃：把 `scripts/` 放进 app.asar）。理由：packager 原生支持文件级 `extraResource`，目标路径与 `setup_models.sh` 的 `..` 根计算天然匹配，且 `app.asar` 仍保持只含 `.vite/` 与 `package.json`，无需写构建前拷贝脚本或改 whitelist。
2. **新增纯函数 `resolveFunAsrCaptionClientOptions` 统一解析开发/打包路径**（放弃：在主进程内联三目或继续传空 `projectRoot`）。理由：主进程 `app`/`process.resourcesPath` 难以在普通单测直接构造，纯函数可覆盖开发/打包两种模式和便携目录 fake 环境探测；同时集中封装 `resourcesPath` → `scriptPath` 与默认 `.venv-funasr` 根的关系，避免再次出现脚本路径指向 `app.asar/scripts` 的错误。
3. **默认 `.venv-funasr` 定位到便携目录根（`path.dirname(resourcesPath)`）**（放弃：定位到 `resources/.venv-funasr`）。理由：与 `resources/setup_models.sh` 的 `ROOT_DIR` 一致，用户按文档在解压目录执行安装脚本后无需额外配置即可被应用发现，也符合「便携目录手动准备环境」的选择。
4. **`ASR_ENV_MISSING` 指引同时列出两种脚本路径**（放弃：只写 `scripts/setup_models.sh` 或只写 `resources/setup_models.sh`）。理由：同一固定错误码同时服务源码开发与便携包，列出两种相对路径不泄露绝对路径，用户可直接照做。

## Compatibility

- 源码/开发模式路径解析结果不变：`<appPath>/scripts/asr_caption.py` 与 `<appPath>/.venv-funasr`。
- 打包模式在未准备环境时仍返回 `ASR_ENV_MISSING`、保持 `subtitle` `needs_user`，手工 `.srt` 与重试可用；准备好便携根 `.venv-funasr` 后即可探测到脚本与 Python。
- `asrPythonPath` 非空覆盖和空白回退规则不变；POSIX 可执行位检查不变。
- 打包清单仍禁止顶层 `scripts/`、`.venv-funasr`、模型权重、源码/测试/文档/日志/用户数据；`resources/` 仅多出两个脚本文件。
- 旧版应用读取新 zip 无影响；新应用读取旧 zip（无脚本）仍返回 `ASR_ENV_MISSING`。

## Regression Scope

- FunASR 客户端路径解析、探测、错误文案；错误契约全部固定码脱敏断言；设置面板 FunASR 字段保存/重置/提示；任务编排与 worker `asr-caption` 成功/失败/超时/取消/重试用例保持通过。
- 打包配置单测（黑名单/白名单/extraResource）与便携包集成测试（zip 清单、asar 仅 `.vite/`+`package.json`、解压启动冒烟、处理规则与图标资源）。
- 外部边界：主进程不导入 `node:child_process`/`src/external/`，worker 仍为唯一 spawn FunASR Python 的位置；无 Cookie/视频/字网上传。

## Rollback

- 代码回退：撤销本变更提交即可恢复旧 `extraResource` 与旧 `projectRoot: ''`/`scriptPath` 行为；旧 zip 与源码开发路径不受影响。
- 便携包回退：删除 zip 中 `resources/asr_caption.py` 与 `resources/setup_models.sh` 即回到旧包内容；不影响已生成的 `.srt`/任务包。用户手动创建的 `.venv-funasr` 与模型缓存位于便携目录/用户缓存，不属于应用包，可自行删除。

## Risks / Trade-offs

- **用户将便携包解压到无写权限目录导致 `.venv-funasr` 创建失败** → 安装脚本显式报错，用户可将解压目录换到可写位置或在设置中指定 `asrPythonPath`。
- **用户把 `.venv-funasr` 放在源码目录习惯的位置而非便携目录根** → `ASR_ENV_MISSING` 指引与 README 明确写便携目录运行 `bash resources/setup_models.sh --with-funasr`（脚本自动创建便携根 `.venv-funasr`），并保留 `asrPythonPath` 覆盖。
- **Zip 体积变化** → 仅新增两个文本脚本（`asr_caption.py` 与 `setup_models.sh` 合计约 20 KB），zip 体积基本不变；集成测试检查无 `.venv-funasr`/模型。
- **打包后的脚本被误当 `scripts/` 目录禁止** → 集成测试按资源文件清单允许 `resources/asr_caption.py`、`resources/setup_models.sh`，仍禁止顶层 `scripts/` 路径段。

## Open Questions

None（用户已在打包方式选择中明确「打包脚本，不内置模型」）。
