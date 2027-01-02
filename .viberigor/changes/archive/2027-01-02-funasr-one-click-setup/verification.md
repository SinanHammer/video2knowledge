# 验证记录：funasr-one-click-setup

基线提交：`dd12768`

## 任务验证

每完成一个任务时追加一行。只有验证通过后才记录，并随后把 `tasks.md` 勾选。

| 任务 | 运行的命令 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `python scripts/setup_funasr.py --help`；脚本无 Python 沙箱运行；`npx vitest run tests/integration/setup-funasr-script.test.ts` | 退出码 3 且输出固定文案；重跑就绪 venv 秒级跳过；6 用例通过 | 纯标准库脚本，参数 `--venv-dir`/`--python`/`--model`，退出码 0/1/2/3 |
| 1.2 | `npx vitest run tests/integration/setup-funasr-script.test.ts`；`npm run typecheck` | 6 用例全绿，typecheck 退 0 | 覆盖 venv 缺失创建、损坏重建、模型缓存跳过、逐行 stdout、kill 后重跑；`--python` override 为权威语义（不可用即退出 3，不回退） |
| 2.1 | `npm run typecheck`；`npx eslint src/shared/download-contracts.ts src/shared/evidence-contracts.ts src/worker/stage-worker.ts src/main/stage-job-runner.ts tests/unit/stage-worker-asr-setup.test.ts tests/unit/stage-job-runner.test.ts`；`npx vitest run tests/unit/stage-worker-asr-setup.test.ts tests/unit/stage-job-runner.test.ts tests/unit/stage-worker-asr-caption.test.ts tests/integration/funasr-transcription-flow.test.ts` | typecheck 退 0；eslint 退 0；4 文件 50 用例通过 | 契约新增 `asr-setup` job kind、`{ kind: 'asr-setup' }` outcome 与旁路日志事件 `Bili23SetupLogEvent`（不改动 `Bili23WorkerEvent` done 联合，避免破坏既有收窄）；worker 逐行转发 stdout 为 log 事件、退出码 0/3/其他映射成功/`FATAL_NO_PYTHON`/`FATAL_INSTALL_FAILED`、取消 `DOWNLOAD_CANCELLED`、超时 `FATAL_INSTALL_FAILED`；runner `asr-setup` 超时豁免、`onEvent` 日志旁路、取消走 worker cancel 消息 |
| 5.1 | `npx eslint forge.config.mjs tests/unit/portable-package-config.test.ts tests/integration/portable-package.test.ts tests/integration/setup-funasr-script.test.ts`；`npx vitest run tests/unit/portable-package-config.test.ts`；`npm run make` | eslint 退 0；8 用例通过；make 退 0；`out/video2knowledge-win32-x64/resources/setup_funasr.py` 存在；`out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.3.zip` 含 `resources\setup_funasr.py` | `forge.config.mjs` 的 `extraResource` 按既有单文件模式追加 `scripts/setup_funasr.py`；`portable-package-config.test.ts` 断言清单含新脚本；`portable-package.test.ts` 的 requiredFiles 与逐文件比对清单加入 `setup_funasr.py`；顺带修正 `setup-funasr-script.test.ts` 与便携测试的 CRLF lint 报错 |

## 规格一致性

对照 `proposal.md`、`design.md`、`specs/funasr-transcription/spec.md` 与正式规格检查实现：

- 任务清单 6 组任务全部完成并勾选：脚本、worker 任务、IPC/preload、UI、打包、回归。
- MODIFIED 需求（`FunASR transcription environment and CLI`）已同步：新增用户显式一键安装为例外；便携包随包 `setup_funasr.py`；`setup_models.sh` 手动路径保留。
- ADDED 需求（`User-triggered one-click FunASR environment setup`）4 个场景均有实现与测试证据：成功（日志+重探测+不自动转写）、失败（固定失败文案+保留 `setup_models.sh` 指引+可重试）、取消（杀子进程+`DOWNLOAD_CANCELLED`+可重试）、缺系统 Python（退出码 3→`FATAL_NO_PYTHON`+固定「需先安装 Python 3.10+」+官方下载链接，不创建 venv）。
- 既有探测逻辑、`asrPythonPath` override、源码/便携根目录解析、`asr_caption.py` CLI 契约均未改动；runner 对 `asr-setup` 与 `asr-caption` 同样豁免短阶段超时；main 不 spawn 安装子进程（只 `runJob` 编排与 `sendToRenderer` 转发）。
- 结论：0 CRITICAL / 0 WARNING / 0 SUGGESTION。

## 回归与审查

- 全量回归：`npm test` → 65 文件 1021 passed / 4 skipped / 0 failed；`npm run lint` 退 0；`npm run typecheck` 退 0；`npm run make` 退 0（zip 内含 `resources/setup_funasr.py`）。
- 提交信息检查：`tools/check-commit-msg.sh --range dd12768..HEAD` 退 0。
- 只读自查：检查 worker 退出码映射（0/3/其他/取消/超时）、日志逐行转发（无 stderr 泄漏）、runner 日志旁路不改变 `Bili23WorkerEvent` done 联合（避免破坏既有收窄）、controller 并发 `STAGE_BUSY`/取消 `STAGE_NOT_RUNNING`/成功后重探测、UI 状态机（运行中禁用转写、成功后隐藏安装按钮且仅刷新不自动转写、失败保留指引可重试、清理时解绑订阅）；未发现阻断问题。
- 受管工程文件：`node .agents/skills/vr-onboard/scripts/manifest.mjs verify` 13/13 `ok`（同步规格与 PRD/README/架构/规则后重记 `architecture.md` 与 `rules/project.md` 哈希）。

## QA 与验收条件

- AC1（真实系统 Python 3.10+ 下点击一键安装成功并转写）：自动化覆盖日志流/成功终态/重探测/不自动转写（`funasr-setup-ipc`、`renderer-task-panel`、`stage-worker-asr-setup`、`stage-job-runner`）；**真实桌面窗口点击安装并下载 torch/模型与真实转写未做人工 QA**（本机无 `.venv-funasr`、无中文语音样本），需用户在联网环境本地执行。
- AC2（重跑幂等）：`tests/integration/setup-funasr-script.test.ts` 6 用例覆盖 venv 就绪跳过、损坏重建、模型缓存跳过、kill 后重跑。
- AC3（无 Python 固定提示+不代装）：脚本 exit 3 + 固定文案；worker 映射 `FATAL_NO_PYTHON`；UI 固定「需先安装 Python 3.10+」+ 官方下载链接；未调用任何系统 Python 安装命令。
- AC4（取消与界面状态）：worker/runner 取消测试返回 `DOWNLOAD_CANCELLED`；UI 取消后显示可重试；成功/失败均不调用 `transcribeAsr`（无自动转写）。
- AC5（失败可恢复）：`FATAL_INSTALL_FAILED` 固定文案、保留 `setup_models.sh` 指引、按钮可重试；环境仍缺失。
- AC6（全量命令）：`npm test` / `npm run lint` / `npm run typecheck` 全部退 0（65 文件 1021 passed/4 skipped）。

## 交付状态

- 未推送、未开 PR、未合并、未发布（未获用户当次明确同意）。
- 阶段 6 已同步正式规格 `.viberigor/specs/funasr-transcription/spec.md`、PRD R17 与约束、README、架构与项目规则；阶段 7 归档至 `.viberigor/changes/archive/2027-01-02-funasr-one-click-setup/` 并更新 `baseline.md`。
| 4.1 | `npm run typecheck`；`npx eslint src/renderer/task-panel.ts tests/unit/renderer-task-panel.test.ts`；`npx vitest run tests/unit/renderer-task-panel.test.ts` | typecheck 退 0；eslint 退 0；131 用例通过（新增 4 个） | `ASR_ENV_MISSING` 分支新增「一键安装环境」/「取消」按钮、逐行日志面板（保留 `setup_models.sh` 固定指引不消失）、运行中禁用「FunASR 转写」；`FATAL_NO_PYTHON` 显示「需先安装 Python 3.10+」+ 官方下载链接；`FATAL_INSTALL_FAILED` 固定失败文案且可重试；取消后可重试；成功后刷新详情/列表并点亮「FunASR 转写」但不自动转写；清理时解绑 `funasrSetupLog`/`funasrSetupDone` 订阅；无 preload API 时隐藏安装按钮 |
| 3.1 | `npm run typecheck`；`npx eslint src/shared/download-contracts.ts src/pipeline/funasr-caption-client.ts src/main/funasr-setup.ts src/main/ipc.ts src/preload/index.ts src/main/index.ts tests/integration/funasr-setup-ipc.test.ts tests/integration/ipc-security.test.ts`；`npx vitest run tests/integration/funasr-setup-ipc.test.ts tests/integration/ipc-security.test.ts tests/unit/funasr-caption-client.test.ts` | typecheck 退 0；eslint 退 0；3 文件 45 通过/1 跳过 | 新增 `FunAsrSetupController`（main 只编排不 spawn）：`funasr.setup.start` 立即返回 jobId（并发 `STAGE_BUSY`）、成功用 `runJob` 的 `onEvent` 旁路推 `funasr.setup.log`、终态推 `funasr.setup.done`、成功自动重探测并回报 `environmentReady`、`funasr.setup.cancel(jobId)` 走 runner 取消；preload 暴露 `funasrSetupStart/Cancel/Log/Done`，日志与终态订阅返回解绑函数；脚本路径/venv 目录由 `FunAsrCaptionClient` 的 `setupScriptPath`/`venvDir` 复用既有解析；`index.ts` 统一 `sendToRenderer`（browser:state 与 funasr 事件共用） |
