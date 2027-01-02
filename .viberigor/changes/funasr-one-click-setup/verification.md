# 验证记录：funasr-one-click-setup

基线提交：`dd12768`

## 任务验证

每完成一个任务时追加一行。只有验证通过后才记录，并随后把 `tasks.md` 勾选。

| 任务 | 运行的命令 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `python scripts/setup_funasr.py --help`；脚本无 Python 沙箱运行；`npx vitest run tests/integration/setup-funasr-script.test.ts` | 退出码 3 且输出固定文案；重跑就绪 venv 秒级跳过；6 用例通过 | 纯标准库脚本，参数 `--venv-dir`/`--python`/`--model`，退出码 0/1/2/3 |
| 1.2 | `npx vitest run tests/integration/setup-funasr-script.test.ts`；`npm run typecheck` | 6 用例全绿，typecheck 退 0 | 覆盖 venv 缺失创建、损坏重建、模型缓存跳过、逐行 stdout、kill 后重跑；`--python` override 为权威语义（不可用即退出 3，不回退） |
| 2.1 | `npm run typecheck`；`npx eslint src/shared/download-contracts.ts src/shared/evidence-contracts.ts src/worker/stage-worker.ts src/main/stage-job-runner.ts tests/unit/stage-worker-asr-setup.test.ts tests/unit/stage-job-runner.test.ts`；`npx vitest run tests/unit/stage-worker-asr-setup.test.ts tests/unit/stage-job-runner.test.ts tests/unit/stage-worker-asr-caption.test.ts tests/integration/funasr-transcription-flow.test.ts` | typecheck 退 0；eslint 退 0；4 文件 50 用例通过 | 契约新增 `asr-setup` job kind、`{ kind: 'asr-setup' }` outcome 与旁路日志事件 `Bili23SetupLogEvent`（不改动 `Bili23WorkerEvent` done 联合，避免破坏既有收窄）；worker 逐行转发 stdout 为 log 事件、退出码 0/3/其他映射成功/`FATAL_NO_PYTHON`/`FATAL_INSTALL_FAILED`、取消 `DOWNLOAD_CANCELLED`、超时 `FATAL_INSTALL_FAILED`；runner `asr-setup` 超时豁免、`onEvent` 日志旁路、取消走 worker cancel 消息 |
