# 验证记录：funasr-one-click-setup

基线提交：`dd12768`

## 任务验证

每完成一个任务时追加一行。只有验证通过后才记录，并随后把 `tasks.md` 勾选。

| 任务 | 运行的命令 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `python scripts/setup_funasr.py --help`；脚本无 Python 沙箱运行；`npx vitest run tests/integration/setup-funasr-script.test.ts` | 退出码 3 且输出固定文案；重跑就绪 venv 秒级跳过；6 用例通过 | 纯标准库脚本，参数 `--venv-dir`/`--python`/`--model`，退出码 0/1/2/3 |
| 1.2 | `npx vitest run tests/integration/setup-funasr-script.test.ts`；`npm run typecheck` | 6 用例全绿，typecheck 退 0 | 覆盖 venv 缺失创建、损坏重建、模型缓存跳过、逐行 stdout、kill 后重跑；`--python` override 为权威语义（不可用即退出 3，不回退） |
| 2.1 | `npm run typecheck`；`npx eslint src/shared/download-contracts.ts src/shared/evidence-contracts.ts src/worker/stage-worker.ts src/main/stage-job-runner.ts tests/unit/stage-worker-asr-setup.test.ts tests/unit/stage-job-runner.test.ts`；`npx vitest run tests/unit/stage-worker-asr-setup.test.ts tests/unit/stage-job-runner.test.ts tests/unit/stage-worker-asr-caption.test.ts tests/integration/funasr-transcription-flow.test.ts` | typecheck 退 0；eslint 退 0；4 文件 50 用例通过 | 契约新增 `asr-setup` job kind、`{ kind: 'asr-setup' }` outcome 与旁路日志事件 `Bili23SetupLogEvent`（不改动 `Bili23WorkerEvent` done 联合，避免破坏既有收窄）；worker 逐行转发 stdout 为 log 事件、退出码 0/3/其他映射成功/`FATAL_NO_PYTHON`/`FATAL_INSTALL_FAILED`、取消 `DOWNLOAD_CANCELLED`、超时 `FATAL_INSTALL_FAILED`；runner `asr-setup` 超时豁免、`onEvent` 日志旁路、取消走 worker cancel 消息 |
| 4.1 | `npm run typecheck`；`npx eslint src/renderer/task-panel.ts tests/unit/renderer-task-panel.test.ts`；`npx vitest run tests/unit/renderer-task-panel.test.ts` | typecheck 退 0；eslint 退 0；131 用例通过（新增 4 个） | `ASR_ENV_MISSING` 分支新增「一键安装环境」/「取消」按钮、逐行日志面板（保留 `setup_models.sh` 固定指引不消失）、运行中禁用「FunASR 转写」；`FATAL_NO_PYTHON` 显示「需先安装 Python 3.10+」+ 官方下载链接；`FATAL_INSTALL_FAILED` 固定失败文案且可重试；取消后可重试；成功后刷新详情/列表并点亮「FunASR 转写」但不自动转写；清理时解绑 `funasrSetupLog`/`funasrSetupDone` 订阅；无 preload API 时隐藏安装按钮 |
| 3.1 | `npm run typecheck`；`npx eslint src/shared/download-contracts.ts src/pipeline/funasr-caption-client.ts src/main/funasr-setup.ts src/main/ipc.ts src/preload/index.ts src/main/index.ts tests/integration/funasr-setup-ipc.test.ts tests/integration/ipc-security.test.ts`；`npx vitest run tests/integration/funasr-setup-ipc.test.ts tests/integration/ipc-security.test.ts tests/unit/funasr-caption-client.test.ts` | typecheck 退 0；eslint 退 0；3 文件 45 通过/1 跳过 | 新增 `FunAsrSetupController`（main 只编排不 spawn）：`funasr.setup.start` 立即返回 jobId（并发 `STAGE_BUSY`）、成功用 `runJob` 的 `onEvent` 旁路推 `funasr.setup.log`、终态推 `funasr.setup.done`、成功自动重探测并回报 `environmentReady`、`funasr.setup.cancel(jobId)` 走 runner 取消；preload 暴露 `funasrSetupStart/Cancel/Log/Done`，日志与终态订阅返回解绑函数；脚本路径/venv 目录由 `FunAsrCaptionClient` 的 `setupScriptPath`/`venvDir` 复用既有解析；`index.ts` 统一 `sendToRenderer`（browser:state 与 funasr 事件共用） |
