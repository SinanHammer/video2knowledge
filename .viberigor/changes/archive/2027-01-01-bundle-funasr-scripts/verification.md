# Verification

任务起点提交：`772fe77`（阶段 1–3 规划产物提交，阶段 4 第一个任务提交之前）

## 任务验证

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/funasr-caption-client.test.ts tests/unit/evidence-contracts.test.ts tests/unit/renderer-settings-panel.test.ts` | 先失败 5 项（resolver 不存在、指引缺 `resources/setup_models.sh`/`asrPythonPath`、设置提示缺便携目录）；实现后 3 文件 28 passed / 1 skipped；阶段 5 补充打包态缺脚本用例并随全量回归通过 | 跳过项为既有 Windows POSIX 可执行位用例 |
| 1.2 | `npx vitest run tests/unit/portable-package-config.test.ts` | 先失败 1 项（`extraResource` 缺两个脚本）；实现后 8 passed | 白名单继续忽略 `/scripts/asr_caption.py` 与 `/scripts/setup_models.sh`（不进入 `app.asar`） |
| 1.3 | `$env:VIDEO2KNOWLEDGE_PACKAGING='1'; npx vitest run tests/integration/portable-package.test.ts --maxWorkers=1` | 3 passed / 1 skipped | 真实打包 zip 含 `resources/asr_caption.py`、`resources/setup_models.sh` 且与仓库源文件逐字节一致；`.venv-funasr`/模型权重/顶层 `scripts/` 不存在；`app.asar` 仍只含 `.vite/` 与 `package.json` |
| 2.1 | `npm run make`；检查 zip 大小/SHA-256、`resources` 下脚本哈希与 `out/video2knowledge-win32-x64` 顶层目录；修正脚本帮助文案后复跑 `npm run make` 与 `VIDEO2KNOWLEDGE_PACKAGING=1 npx vitest run tests/integration/portable-package.test.ts --maxWorkers=1` | 退出 0；最终 `video2knowledge-win32-x64-0.1.2.zip` 158,865,191 字节（旧包 158,810,381 字节，增加约 54.8 KB / 0.035%），SHA-256 `0cc322cf13ddfce8d7f8576e0b071dc5280e91b24cfda0268b907bcb009890f3`；`resources/asr_caption.py` 与 `resources/setup_models.sh` 哈希与仓库脚本一致；无 `.venv-funasr`/模型/顶层 `scripts`；便携集成复跑 3 passed / 1 skipped | 集成检查依赖的实现（`forge.config.mjs` 与主进程解析）已在任务 1.1/1.2 红灯验证；本任务负责构建与清单核对 |

## 规格一致性

对照 `tasks.md`、两份规格变更与 `772fe77` 以来代码/测试，CRITICAL 0 / WARNING 0 / SUGGESTION 0：

- `funasr-transcription` 修改需求「FunASR transcription environment and CLI」：`resolveFunAsrCaptionClientOptions` 在源码模式解析项目根 `scripts/asr_caption.py` 与 `.venv-funasr`，打包模式解析 `<resourcesPath>/asr_caption.py` 与便携目录根 `.venv-funasr`；`probeEnvironment` 缺失 Python 或脚本返回脱敏 `ASR_ENV_MISSING`；`retryAction` 同时列出 `scripts/setup_models.sh`、`resources/setup_models.sh` 与 `asrPythonPath`；打包 zip 实际包含两脚本且无环境/模型。规格变更场景（用户手动安装、缺失环境、便携未准备环境、便携已准备环境解析）均有实现与测试对应。
- `portable-package` 修改需求「Portable Windows zip contains only runtime files and static resources」：`extraResource` 精确包含四类资源，`app.asar` 白名单仍仅 `.vite/` 与 `package.json`，zip 保持无顶层 `scripts/`、`.venv-funasr`、模型权重、测试/文档/用户数据。
- 未发现实现偏离规格、规格遗漏实际交付行为或遗留「打包版不支持/无脚本」的正式规格/架构/规则/PRD/README 表述。

## 回归验证

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 静态检查（类型） | `npm run typecheck` | 退出 0 | `tsc --noEmit -p tsconfig.json` |
| 静态检查（Lint） | `npm run lint` | 退出 0 | `eslint .` |
| 单元与集成 | `npm test -- --maxWorkers=1 --testTimeout=30000` | 62 文件 987 passed / 4 skipped / 0 failed，133.38s | 较上次基线 986 项新增 1 条显式打包缺脚本用例；跳过 4 项为既有平台/真实打包门控用例，无新增失败 |
| 便携打包集成 | `$env:VIDEO2KNOWLEDGE_PACKAGING='1'; npx vitest run tests/integration/portable-package.test.ts --maxWorkers=1` | 3 passed / 1 skipped，93.51s | 含真实 `make`、解压、启动冒烟、脚本逐字节一致与禁用路径断言 |
| 构建打包 | `npm run make` | 退出 0 | 离线使用本机 Electron 缓存；最终 zip（含便携集成复跑 `make` 后的产物）158,865,191 字节，SHA-256 `0cc322cf13ddfce8d7f8576e0b071dc5280e91b24cfda0268b907bcb009890f3` |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 772fe77..HEAD` | 退出 0 | 阶段 5 修复提交按同格式提交，最终范围检查见执行记录 |
| 已知失败对照 | `.viberigor/artifacts/project/context/baseline.md` | 无历史失败 | 本次新增失败 0 |

CI 与远程 Hook：仓库无 GitHub Actions 工作流，本地提交信息 hook 已启用；未推送，无远程 CI 结果（推送需用户当次明确同意）。

## 审查

主执行者对任务起点 `772fe77` 至工作区的全部改动做只读代码审查：

| 级别 | 发现 | 处理 |
|---|---|---|
| SUGGESTION | `scripts/setup_models.sh` 与 `scripts/asr_caption.py` 的使用说明只写源码路径 `scripts/...`，在便携版 `resources/...` 中运行 `--help` 会误导用户 | 已修复：帮助与文档头部补充 repository/portable 两种相对路径，并在 `funasr-caption-cli.test.ts` 断言 `resources/setup_models.sh --with-funasr` |
| SUGGESTION | 打包模式缺少「`resources/asr_caption.py` 不存在」的显式用例（仅覆盖缺 Python） | 已补测：`funasr-caption-client.test.ts` 新增脱敏 `ASR_ENV_MISSING` 用例，随全量回归通过 |

结论：CRITICAL 0 / WARNING 0 / SUGGESTION 2（均已修复）。审查范围覆盖主进程解析、`FunAsrCaptionClient` 路径与错误边界、`extraResource`/asar 白名单、打包测试清单与文档同步；未发现主进程新增外部进程或凭据访问。

## QA

- 真实便携包产物：`npm run make` 生成的 zip 解压后 `resources/asr_caption.py` 与 `resources/setup_models.sh` 与仓库源文件逐字节一致；`portable-package` 集成用例实际解压并启动 `video2knowledge.exe` 冒烟通过（未出现启动阻塞/规则资源缺失）。
- 便携脚本实跑（不安装、不下载）：在 `out/video2knowledge-win32-x64` 解压目录执行 `bash resources/setup_models.sh --help`（退出 0，帮助列出 repository/portable 两种用法）与 `bash resources/setup_models.sh --with-funasr --dry-run`（退出 0，输出 `Using Python: python3.12`），确认未创建 `.venv-funasr`。
- 打包态环境解析：单测构造临时便携目录 `<root>/resources/asr_caption.py` 与 `<root>/.venv-funasr`，`isPackaged: true` 且 `asrPythonPath` 为空时 `probeEnvironment` 成功解析到便携根虚拟环境；缺 Python 或脚本均返回不含临时目录路径的 `ASR_ENV_MISSING`。
- 未做：真实桌面窗口点击「FunASR 转写」、真实安装 FunASR 依赖/模型与中文语音推理（本机未准备 `.venv-funasr` 与中文样本，属于用户手动验收范围）；未做真实浏览器相关路径（本变更不涉及界面布局）。

## 验收条件

| AC | 证据 | 结果 |
|---|---|---|
| 1. `extraResource` 显式包含四项 | `forge.config.mjs`；`portable-package-config.test.ts` 精确数组断言通过 | 通过 |
| 2. zip `resources/` 含两脚本且无环境/模型/顶层 `scripts/`；`app.asar` 仍只 `.vite/`+`package.json` | `portable-package.test.ts` 真实 zip 清单、asar 白名单与解压逐字节断言通过；最终 zip 清单核对无 `.venv-funasr`/模型/`scripts/` | 通过 |
| 3. 打包/源码路径解析正确 | `funasr-caption-client.test.ts` 开发与打包 resolver、fake 便携环境探测断言通过 | 通过 |
| 4. 便携目录 fake 环境探测成功，缺失 Python/脚本返回脱敏 `ASR_ENV_MISSING` | 3 条打包态客户端用例（成功、缺环境、缺脚本）在 987 项全量回归通过 | 通过 |
| 5. `retryAction` 单行固定文案含两脚本路径与 `asrPythonPath`、无绝对路径/异常 | `evidence-contracts.test.ts` 断言 + 跨错误码脱敏正则（无盘符/双反斜杠/Traceback/换行） | 通过 |
| 6. typecheck/lint/全量测试/make/便携集成通过，zip 体积基本一致且含脚本 | 上表命令均通过；最终 zip 158,865,191 字节较旧包 +54,810 字节（0.035%） | 通过 |

## 未覆盖的范围

- 真实 FunASR 依赖安装、SenseVoiceSmall/fsmn-vad 模型下载与中文语音转写仍需用户在具备 Python 3.10+ 与样本视频的本机手动执行；本次仅验证脚本随包、便携用法与路径探测，不自动安装或下载模型。
- 真实桌面窗口点击「FunASR 转写」及 worker/utilityProcess 与真实 Python 进程集成仍属人工 QA 待办（沿用既有测试桩覆盖）。
- 未验证无写权限目录解压后的安装脚本错误路径（脚本会报错，用户可换可写目录或设置 `asrPythonPath`），未改变安装逻辑。

## 交付

### 规格同步

- `.viberigor/specs/funasr-transcription/spec.md`：MODIFIED「FunASR transcription environment and CLI」整块替换为规格变更版本（新增便携路径、随包脚本与 `ASR_ENV_MISSING` 场景），正式规格 Purpose 保持原样。
- `.viberigor/specs/portable-package/spec.md`：MODIFIED「Portable Windows zip contains only runtime files and static resources」整块替换（`extraResource` 增 `resources/asr_caption.py`、`resources/setup_models.sh`，禁止项改 top-level `scripts/` 并增 `.venv-funasr` 与模型权重/缓存）。
- 同步报告：`funasr-transcription` 合并、`portable-package` 合并；两份均无阻塞/新增/退役；再次同步无变化（已一致）。
- 规格变更中的 `## ADDED Requirements` 为空占位，未参与同步。

### PRD 回写与项目文档同步

- `.viberigor/artifacts/project/product/prd.md` R17 与「来源」补 `bundle-funasr-scripts`，非目标/约束与依赖同步为「随包提供脚本、不内置 `.venv-funasr` 与模型权重」。
- `.viberigor/artifacts/project/architecture/architecture.md`、`product/roadmap.md`、`.viberigor/rules/project.md`、`README.md` 同步打包路径解析、脚本清单与使用说明。
- `scripts/setup_models.sh` 与 `scripts/asr_caption.py` 帮助/头部注释补充 repository 与 portable 两种用法。

### 变更说明（使用者可读）

- 便携版 zip（`out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.2.zip`，158,865,191 字节，SHA-256 `0cc322cf13ddfce8d7f8576e0b071dc5280e91b24cfda0268b907bcb009890f3`）现在在 `resources/` 下随包附带 `asr_caption.py` 与 `setup_models.sh`，可直接在便携目录准备本地 FunASR 环境，体积仅增约 54.8 KB。
- 使用方式：解压后在便携目录执行 `bash resources/setup_models.sh --with-funasr` 创建 `.venv-funasr` 并下载模型；随后启动 `video2knowledge.exe`，在无可用字幕的任务中点击「FunASR 转写」。程序仍不会自动安装依赖、下载模型或执行转写。
- 未准备环境时点击转写仍返回 `ASR_ENV_MISSING`，指引同时给出源码 `bash scripts/setup_models.sh --with-funasr`、便携 `bash resources/setup_models.sh --with-funasr` 与设置中的 `asrPythonPath`；手工放入 `.srt` 的路径不变。
- 升级注意：便携版仍不内置 `.venv-funasr` 与模型权重，包内没有顶层 `scripts/`；源码/开发模式行为不变。

### 提交与发布状态

| 步骤 | 状态 | 说明 |
|---|---|---|
| 提交 | 已完成（本地） | 阶段 5 修复提交与阶段 6 规格/文档提交在本地 `main`；`proposal.md`/`design.md` 等规划产物已于 `772fe77` 提交 |
| 推送 | 未做 | 未获用户当次明确同意 |
| PR | 未做 | 项目流程直接推送 `origin/main`，且未获用户当次明确同意 |
| CI 与审 | 未做 | 仓库无 GitHub Actions 工作流；本地提交信息检查已通过 |
| 合并 | 未做 | 未推送 |
| 发布 | 未做 | 未获用户当次明确同意；当前 zip 为本地产物，未上传 GitHub Release |

- 范围外问题：无待提交条目；本次未发现基线外缺陷。
