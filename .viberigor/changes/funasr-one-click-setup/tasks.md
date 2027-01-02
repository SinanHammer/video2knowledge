# Tasks

## 1. 安装脚本 setup_funasr.py

- [x] 1.1 编写纯标准库安装脚本 `scripts/setup_funasr.py`
  - Files: `scripts/setup_funasr.py`
  - Steps: 探测系统 Python（`python3`/`python`/`py`，版本 ≥3.10，缺失时以固定退出码 3 + 固定文案结束）；在仓库/便携根目录创建 `.venv-funasr`（venv 已存在且可 `import funasr` 时跳过安装，损坏则删除重建）；`pip install funasr>=1.4.29,<2`；用 venv 的 python 预热 `iic/SenseVoiceSmall` 与 `fsmn-vad` 模型缓存（已存在则跳过）；每步向 stdout 打一行进度；参数对齐 `setup_models.sh`（`--venv-dir`、`--python`、`--model` 可覆盖，默认与转写一致）
  - Verify: `python scripts/setup_funasr.py --help` 正常；在缺 Python 3.10+ 的 PATH 下运行退出码 3 且输出固定文案（可用临时 PATH 沙箱模拟）；重跑一次对已就绪 venv 秒级跳过安装步骤
- [x] 1.2 脚本幂等与断点自愈测试
  - Files: `tests/integration/setup-funasr-script.test.ts`
  - Steps: 写集成测试：venv 缺失→创建；venv 存在但 `import funasr` 失败→删除重建；模型缓存存在→跳过下载；逐行 stdout 进度断言；取消（SIGTERM/kill）后重跑可从断点继续
  - Verify: `npx vitest run tests/integration/setup-funasr-script.test.ts` 全绿；失败用例在实现前先红
  - Depends on: 1.1

## 2. worker 侧安装任务处理

- [x] 2.1 新增 `asr-setup` job 契约与 worker 任务处理
  - Files: `src/shared/download-contracts.ts`、`src/worker/stage-worker.ts`、`src/main/stage-job-runner.ts`、`src/pipeline/funasr-caption-client.ts`（或新增 `src/pipeline/funasr-setup-client.ts`）
  - Steps: `download-contracts.ts` 增加 `asr-setup` job kind（参数：venv 目录、脚本路径、可选 `--python`/`--model` 覆盖）与逐行日志事件/终态 outcome（复用 `Bili23WorkerEvent` 的 message 透传机制）；stage-worker 增加 `asr-setup` 分支：spawn `setup_funasr.py`（系统 python，非 venv python），逐行转发 stdout 为日志事件，结束时按退出码映射终态（0 成功 / 3 缺 Python / 其他失败，失败不带原始 stderr，脱敏为固定文案）；cancel 时 kill 子进程树并回 `DOWNLOAD_CANCELLED`；runner 的超时豁免分支把 `asr-setup` 并入 `asr-caption` 同列
  - Verify: `npm run typecheck` 通过；现有 `tests/integration/funasr-transcription-flow.test.ts` 与 stage runner 相关测试全绿（契约只增不改）；新增 asr-setup 的 worker 级测试：成功映射、缺 Python 退出码 3 映射、kill 后返回 `DOWNLOAD_CANCELLED`
  - Depends on: 1.1

## 3. IPC 与 preload

- [x] 3.1 main 侧 `funasr.setup.*` 通道与 preload 暴露
  - Files: `src/main/ipc.ts`、`src/preload/index.ts`、`src/shared/`（如需事件契约类型）
  - Steps: main 注册 `funasr.setup.start`（trusted handler，返回 jobId；并发 start 返回 `STAGE_BUSY`）、`funasr.setup.log` 事件经 runner→main 转发给 renderer、`funasr.setup.cancel(jobId)`；成功后 main 自动重跑环境探测并把就绪状态发给 renderer；preload 的 `IpcRendererLike` + `createPreloadApi` 暴露 `funasrSetupStart/funasrSetupLog/funasrSetupCancel`，日志订阅返回解绑函数
  - Verify: `npm run typecheck` 通过；新增/扩展集成测试：start→log 事件→终态的完整 IPC 流、并发 start 得 `STAGE_BUSY`、cancel 得 `DOWNLOAD_CANCELLED`；`ipc-security` 相关测试仍绿
  - Depends on: 2.1

## 4. UI：ASR_ENV_MISSING 分支一键安装

- [x] 4.1 「一键安装环境」按钮与进度面板
  - Files: `src/renderer/task-panel.ts`
  - Steps: `ASR_ENV_MISSING` 分支（L3293 附近）加「一键安装环境」按钮与「取消」按钮；运行中渲染逐行日志面板（滚动、保留固定提示语不消失）；缺 Python（终态码 3）显示固定文案「需先安装 Python 3.10+」+ 官方下载链接；失败显示固定失败文案且保留原 `setup_models.sh` 手动指引，按钮可重试；成功后调用重探测、点亮「FunASR 转写」，不自动开始转写；安装运行中禁用「FunASR 转写」入口
  - Verify: `npm run typecheck` 通过；renderer 状态流转由集成测试断言（成功点亮/失败保留指引/取消后可重试/缺 Python 文案）；手动跑应用点击安装可观察到逐行日志
  - Depends on: 3.1

## 5. 打包

- [ ] 5.1 forge extraResources 增加 `setup_funasr.py`
  - Files: `forge.config.mjs`
  - Steps: extraResources 列表按既有单文件模式加 `scripts/setup_funasr.py`（打包后位于 `resources/setup_funasr.py`）；worker/main 的脚本路径解析复用 funasr-caption 的 resources 定位（不新增解析逻辑或抽出共享函数，以最小改动为准）
  - Verify: `npm run make` 退出 0；解包后 `resources/` 含 `setup_funasr.py`；扩展 `tests/integration/portable-package.test.ts` 断言清单含新脚本
  - Depends on: 1.1

## 6. 回归与收尾验证

- [ ] 6.1 全量回归
  - Files: （无新增）
  - Steps: `npm test`（全量）、`npm run typecheck`、`npm run lint`；逐任务 commit 提交信息检查；把各任务验证证据记入 `verification.md`
  - Verify: 三命令全部退出 0，测试无新增失败；`tasks.md` 全勾
  - Depends on: 1.2、2.1、3.1、4.1、5.1
