# Design

## Context

- 现有 FunASR 转写链路：renderer 点「FunASR 转写」→ main 的 `tasks:transcribeAsr`（`src/main/ipc.ts` L577）→ worker 内 `FunAsrCaptionClient`（`src/pipeline/funasr-caption-client.ts`）探测 `.venv-funasr` 的 python 与 `funasr` 包 → 缺失时返回 `ASR_ENV_MISSING`，renderer 只提示"环境未就绪"，用户只能照 `scripts/setup_models.sh` 的手动命令自己装。
- 规则 `.viberigor/rules/project.md` L44：FunASR 转写仅在用户主动点击时由 worker 调用本机独立 venv，且**不自动安装依赖或下载模型**——本设计新增的一键安装是用户显式点击的安装动作，探测/转写路径保持"绝不自动装"，两者不冲突。
- 归档知识 `.viberigor/changes/archive/2027-01-01-funasr-asr-backend/knowledge.md`：`src/external/` 客户端只由 worker 使用，main 不得 import `src/external/`、不得直接 spawn 转写子进程（既有先例：`stage-worker.ts` L137 起 spawn `asr_caption.py`、`bili23-login-worker.ts` 由 main 的 runner 层编排）。本次安装子进程沿用同一惯例：由 worker 拥有，main 只做编排与日志转发。
- 归档知识 `.viberigor/changes/archive/2027-01-01-bundle-funasr-scripts/knowledge.md`：`forge.config.mjs` 的 extraResources 按单文件条目打包（`scripts/asr_caption.py`、`scripts/setup_models.sh`），便携版根目录 = `path.dirname(resourcesPath)`；新脚本必须显式列入条目，且脚本内不能用相对仓库根的路径。
- worker 任务模式：`stage-job-runner.ts` fork `stage-worker.js`（utilityProcess），worker 回 `Bili23WorkerEvent`（done/ok/error）；`asr-caption` 已支持"长任务超时豁免 + 优雅 cancel"（runner L43–48、L206–224）。安装是同类长任务，复用该骨架。

## Goals / Non-Goals

**Goals:**

- 一键完成 venv + funasr 依赖 + 两个模型下载，全程在应用内可见进度、可取消、失败有可操作提示。
- 安装脚本幂等：环境已就绪时秒级通过，可重复执行不产生副作用。

**Non-Goals:**

- 不安装/不升级系统 Python；缺 Python 时只给明确指引（项目边界）。
- 不做云端 ASR 后端（百炼/火山）——独立变更。
- 不改动现有转写执行、探测逻辑与 `asrPythonPath` 设置项。

## Impact Analysis

- **Direct changes**: 新增 `scripts/setup_funasr.py`、worker 侧安装任务处理（stage-worker 新 job kind 或独立 setup worker）；修改 `src/main/ipc.ts`（`funasr.setup.start` / `funasr.setup.log` 事件 / `funasr.setup.cancel`）、`src/shared/download-contracts.ts`（job kind 与事件契约）、`src/preload/index.ts`、`src/renderer/task-panel.ts`（`ASR_ENV_MISSING` 分支加按钮与日志面板）、`forge.config.mjs`（extraResources 加 `scripts/setup_funasr.py`）。
- **Upstream / downstream and interfaces**: renderer 经 `window.api` 新通道触发；worker↔main 新增安装 job 契约；`funasr-asr-backend` 的"worker 独占转写执行"边界不变。
- **Existing data and state**: 写入 `.venv-funasr/`（可删目录）与用户 ModelScope/HF 模型缓存（`~/.cache/modelscope` 等，与转写共用，已存在则跳过）；不动项目内其他文件与任务产物。

## Decisions

1. **安装逻辑放纯标准库 Python 脚本 `scripts/setup_funasr.py`**，而不是在 TS 里逐个 spawn pip/huggingface-cli：
   - 放弃：main/worker 直接 spawn `python -m venv` → `pip install` → `python -m funasr` 一串进程。原因：进程链错误处理、Windows 路径、超时与取消都要在 TS 侧重造一遍；Python 脚本里用 `venv`/`subprocess` 模块天然可断点续跑、幂等判断（`venv 存在且可 import funasr` → 跳过安装），且与 `setup_models.sh` 的手动方案同源，用户手动排障时看到的命令与一键安装完全一致。
   - 脚本参数对齐 `setup_models.sh`：venv 目录、`funasr>=1.4.29,<2`、`iic/SenseVoiceSmall` + `fsmn-vad` 预热；每步向 stdout 打一行进度，退出码区分成功/失败/缺 Python。
2. **子进程由 worker 拥有，main 只编排**（对齐 knowledge.md 的 external 边界与 `stage-worker`/login worker 惯例）：
   - 放弃：main 直接 `utilityProcess`/`child_process` spawn python。原因：破坏"spawn 只在 worker"的既有约束，且 main 崩溃语义、取消与超时都要新写一套。
   - 具体形态二选一在任务清单中定：a) stage-worker 加 `asr-setup` job kind（复用 runner 的超时豁免与 cancel）；b) 独立 setup worker（仿 login worker 的 parentPort 转发）。倾向 a：安装与转写共用同一 worker 入口与 runner，日志事件走现有 message 通道透传到 renderer。
3. **IPC 契约**：`funasr.setup.start()` → 立即返回 jobId；安装日志经 `funasr.setup.log` 事件推 renderer（逐行）；`funasr.setup.cancel(jobId)` 终止子进程；完成后 renderer 自动重跑探测刷新状态。
   - 放弃：start 返回 Promise、装完才 resolve（安装可能 10+ 分钟）。原因：日志逐行推送需要事件通道，Promise 只能带终态；事件式与现有 stage 日志推送一致。
   - 放弃：main 轮询脚本输出文件。原因：延迟大、取消与"进程已死但文件没写"的竞态难处理。
4. **缺 Python 的边界**：脚本先探测系统 Python（`shutil.which('python3'/'python'/'py')` 且版本 ≥3.10），缺失时以特定退出码 + 固定文案结束；renderer 收到后显示"需先安装 Python 3.10+"与下载指引。
   - 放弃：TS 侧先探测再决定是否启动脚本。原因：探测逻辑重复两处；让脚本作为唯一事实源，退出码契约即可。
5. **成功后不自动开始转写**：只重跑探测、点亮「FunASR 转写」，由用户决定是否转写。
   - 放弃：装完直接接着转写。原因：一键安装的语义是"环境就绪"，自动转写会把安装耗时与转写耗时长叠加在一次等待里，且转写参数（如 asrPythonPath override 场景）应由用户确认后的操作触发。

## Compatibility

- 探测、转写执行、`asrPythonPath` 行为零改动；`setup_models.sh` 保留不动（手动排障路径）。
- 现有 `Bili23WorkerEvent` 契约只增不改：新增 job kind 与日志事件均为增量字段，旧 worker 二进制行为不变（同版本发布，无跨版本兼容窗口）。

## Regression Scope

- FunASR 转写主链路（probe → 转写 → 取消 → 超时）——worker 契约改动必测。
- 其他 stage job 的 runner 超时/取消路径——runner 共享代码。
- 便携版打包后 resources 结构（extraResources 新增条目）。
- 现有 `setup_models.sh` 相关测试与文档引用。

## Rollback

- 纯增量变更：回滚 = 还原 commit；`.venv-funasr` 与模型缓存为用户级资源，保留或删除均可，不影响应用。
- 安装脚本若引入坏环境（如中断的 pip 安装），重跑脚本或 `rm -rf .venv-funasr` 后重跑即可，无迁移。

## Risks / Trade-offs

- 安装体量大（torch 数 GB + 模型 ~1GB），用户机器磁盘/网络不足 → 日志逐行可见失败原因；取消后残留的半成品 venv 由脚本幂等逻辑在重跑时自愈（venv 损坏则删除重建）。
- pip 源在国内慢 → 脚本默认走 ModelScope 下载模型（国内快）；pip 是否配镜像由用户环境决定，脚本不强制（避免覆盖用户已有配置）。
- worker 长任务期间占住 stage-worker → 安装与转写共用 worker 时，运行中任务需排队或拒绝；UI 在安装期间禁用「开始转写」入口即可（低概率并发，不做多 worker）。
- Python 3.13+ 与 torch 兼容性风险 → 脚本只校验 ≥3.10 下限，不锁上限；失败文案提示用户换版本。

## Open Questions

- worker 形态最终选 a（stage-worker 加 job kind）还是 b（独立 setup worker）：实现阶段对照 `stage-worker.ts` 现有 job 分发结构定，最晚任务 3 开工前；不影响任务清单（任务按"worker 侧安装任务处理"整体列出）。
- 安装期间是否要进度百分比（下载 torch 的大小/速率）：看 `pip` 输出能否解析，做不了就只给行级日志；最晚任务 4（脚本实现）中定；不影响任务清单。
