---
modules: [worker, main, preload, renderer, packaging]
tags: [funasr, setup, ipc, worker, stream-log, python-venv]
problem_type: 架构
---

# 经验记录：funasr-one-click-setup

## 现象

FunASR 转写环境缺失时，任务详情只显示 `ASR_ENV_MISSING` 和手动运行 `setup_models.sh --with-funasr` 的指引；用户需要在终端联网安装数 GB 的 torch 与模型，安装进度不可见、不可取消。

## 根因

安装逻辑只存在于 shell 脚本，应用内没有等价的可观测安装任务；而既有 worker 契约 `Bili23WorkerEvent` 只承载单一终态 `done` 事件，runner Promise 只 resolve 一次，无法顺带转发逐行进度。

## 失败的尝试

- 直接把 log 事件并入 `Bili23WorkerEvent` 联合：导致 `task-orchestration.ts`、测试等 34+ 处依赖 `kind === 'done'` 收窄的代码全部编译失败；改为独立的 `Bili23SetupLogEvent` 旁路类型后零破坏。
- 在 main 直接 spawn `setup_funasr.py`：违反“外部进程只由 worker spawn、主进程不导入 child_process”的既有边界。

## 有效的方案

- 纯标准库 `scripts/setup_funasr.py` 负责幂等安装（`import funasr` 就绪判定、损坏 venv 重建、模型缓存已存在跳过）与固定退出码 0/1/2/3；`--python` 显式传入时权威短路（不可用直接退 3，不回退）。
- stage-worker 新增 `asr-setup` job：以系统 Python 候选（显式 `pythonPath` 时仅用该解释器）spawn 脚本，stdout 按行发 `Bili23SetupLogEvent` 旁路消息，退出码 0→`{ kind:'asr-setup' }`、3→`FATAL_NO_PYTHON`、其他/超时→`FATAL_INSTALL_FAILED`、取消→`DOWNLOAD_CANCELLED`；runner 对 `asr-setup` 豁免短阶段超时，新增 `controls.onEvent` 接收旁路日志，取消仍走 worker `cancel` 消息。
- main 侧 `FunAsrSetupController` 只编排不 spawn：`funasr.setup.start` 立即返回 jobId（并发 `STAGE_BUSY`），日志与终态经 `sendToRenderer` 推 `funasr.setup.log` / `funasr.setup.done`，成功后自动重探测回报 `environmentReady`；preload 暴露四个窄方法且订阅返回解绑函数。
- UI 在 `ASR_ENV_MISSING` 处提供一键安装/取消、逐行日志面板与固定文案（缺 Python 固定提示+下载链接、失败保留 `setup_models.sh` 指引可重试、运行中禁用转写、成功仅刷新不自动转写）。
- `FunAsrCaptionClient` 增加 `setupScriptPath`/`venvDir` getter 复用既有源码/便携路径解析，无需新解析逻辑。

## 验证证据

- `tests/unit/stage-worker-asr-setup.test.ts`（成功/exit 3/失败/取消/超时/显式 pythonPath 权威）、`tests/unit/stage-job-runner.test.ts`（超时豁免、log 旁路、cancel 消息）、`tests/integration/funasr-setup-ipc.test.ts`（start→log→done、并发 `STAGE_BUSY`、取消、缺 Python、成功后探测失败）、`tests/integration/setup-funasr-script.test.ts`（幂等 6 用例）、`tests/unit/renderer-task-panel.test.ts`（新增 4 个 DOM 用例）、`ipc-security`（通道/方法白名单与 origin 校验）。
- 全量 `npm test` 65 文件 1021 passed / 4 skipped；`npm run typecheck`、`npm run lint`、`npm run make` 退 0；zip 内含 `resources/setup_funasr.py`。

## 预防

- 给只认 `done` 的既有 worker 事件流加快进度通道时，优先用独立事件类型 + runner `onEvent` 旁路，不要改既有事件联合，避免大面积破坏调用方收窄。
- 安装类长任务沿用 `asr-caption` 的取消与超时豁免骨架，并在测试里严禁触发真实安装分支。
- 真实 FunASR 环境安装/模型下载/真实转写仍需联网环境人工验收，自动化仅覆盖协议与状态机。
