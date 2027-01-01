---
modules: [pipeline/funasr-caption-client, main/task-orchestration, main/stage-job-runner, worker/stage-worker, renderer/task-panel, renderer/settings-panel, shared/evidence-contracts]
tags: [funasr, asr, worker-spawn, ipc-boundary, timeout, atomic-write, retryable-error, source-attempt, settings-fields, exit-close-double-event]
problem_type: 增强
---

# 经验记录：funasr-asr-backend

## 现象

无字幕视频的 `subtitle` 阶段停在 `needs_user`（`SUBTITLE_NO_TRACKS` / `SUBTITLE_NO_AVAILABLE`），旧文案称「MVP 不执行 ASR 转写」，用户只能手工找 `.srt`。本变更在保留主链路与手工 `.srt` 路径的前提下，增加用户主动点击的本地 FunASR（SenseVoice-Small）转写按钮、设置面板进阶页三项 `asr*` 配置与 worker 独占的 Python CLI 调用。

## 根因与关键设计约束

- **执行边界**：主进程不得 `spawn` 外部进程，也不得 import `src/external/`。`FunAsrCaptionClient` 只做路径探测与非空回退（`probeEnvironment`、`resolvePythonPath`、`readonly scriptPath`），真正 `spawn` Python 只发生在 worker 的 `asr-caption` 作业；错误事件只返回固定错误码/文案，不透传绝对路径或 stderr，也不读取/透传 Cookie。
- **成品目录必须对应当前 source attempt**：编排层要在 `resolveSourceAttemptDir(task)` 得到的当前 source attempt 目录写 `funasr-zh.srt`，不能按 `subtitle` 阶段 attempt 号新建目录。曾用字幕阶段 attempt 号导致任务包阶段找不到字幕报 `PACKAGE_WRITE_FAILED`。
- **超时权威在 worker**：`stage-job-runner.ts` 对 `asr-caption` 返回 `null` 超时，由 worker 内 600 秒计时；超时杀子进程并返回 `ASR_TIMEOUT`。主进程只把 runner 的 `WORKER_TIMEOUT` 映射为 `ASR_TIMEOUT`、`WORKER_CRASHED` 映射为 `ASR_FAILED`，避免两层计时竞争。
- **退出事件只收尾一次**：Node 的 `exit` 与 `close` 对同一子进程会先后触发。`runAsrCaptionJob` 用 `finishing` 守卫（`timedOut || settled || finishing` 直接返回）保证 `finalizeAsrCaption` 只执行一次，避免共用临时文件 rename 竞争与误报 `ASR_FAILED`；`port` close 同时杀子进程。
- **失败后可重试的码清单**：`SUBTITLE_INVALID_FORMAT` 在错误表 `needsUser: false`，但转录非法/空 SRT 时编排把它强制留在 `needs_user`，因此它必须同时出现在 `ASR_RETRYABLE_SUBTITLE_CODES` 与任务详情按钮条件中，否则失败后按钮消失、用户无法再次转写。
- **单飞与 lane 释放顺序**：`transcribeWithAsr` 复用 `acquireLane()`/`activeLocks`/`activeRuns`/`onCancelReady`；并发或占用返回 `STAGE_BUSY`。成功路径必须在 `cleanup(false)` 后、`scheduleChain` 前显式 `releaseLane()`——如果 lane 未释放，后续 `subtitle → package` 阶段拿不到通道会报 `PACKAGE_WRITE_FAILED`。
- **设置字段回退与未知字段**：`asrPythonPath`/`asrModel`/`asrLanguage` 默认空串，空串用非空判定回退 `.venv-funasr`/`iic/SenseVoiceSmall`/`zh`，不能把空命令传给 `spawn`。`asrModel` 默认值必须与 `setup_models.sh` 使用的 ModelScope ID 一致（`iic/SenseVoiceSmall`），不要用无映射的裸名 `SenseVoiceSmall`。`settings-store.ts` 的实际实现不保留未知顶层字段，因此规格写「保留既有已知字段」，不要假设未知字段透传。
- **真实 SenseVoice 结果形状与离线约束**：VAD+SenseVoice 必须传 `output_timestamp=True`、`sentence_timestamp=True` 才得到 `sentence_info` 毫秒 `start`/`end`；回退解析顶层 `text` 的 `timestamp`/`timestamps` 边界，全零/零时长/无对齐结果显式失败，并用 `rich_transcription_postprocess` + 富标签正则清理文本。CLI 与 worker 均强制 `FUNASR_MODELSCOPE_LOCAL_ONLY=1` 且 `disable_update=True`，避免点击转写时在运行期下载/更新模型。
- **取消与超时的进程树**：主进程对 `asr-caption` 取消时先发 `{kind:'cancel', jobId}` 让 worker 杀 Python 子进程并清理临时文件，500ms 未收敛才兜底杀 worker；worker 收到 `cancel`/端口关闭都设置取消标记并杀子进程。child 0 退出进入 `finalizeAsrCaption` 前清除超时计时器，超时后迟到的 `close`/`exit` 因 `timedOut` 被忽略；编排层在取消窗口收到成功事件时删除未登记的 `funasr-zh.srt` 与 `.tmp-*` 临时文件。
- **产物命名决定字幕优先级**：转写产物固定为 `funasr-zh.srt`，按文件名分类为中文 AI（rank 1）；`asrLanguage` 只控制 CLI 的 `--language` 参数，不改变文件名与中文优先选择结果。

## 失败的尝试

- 删除成功路径的 `releaseLane()` 导致后续字幕→任务包阶段报 `PACKAGE_WRITE_FAILED`；恢复为 `cleanup(false)` 后、`scheduleChain` 前释放 lane。
- 用 `subtitle` 阶段 attempt 号决定 ASR 产物目录会让 `funasr-zh.srt` 落在错误目录，任务包找不到当前 attempt 的字幕；改为 `resolveSourceAttemptDir(task)`。
- 只监听 `exit` 或只监听 `close` 都会在另一种退出路径漏收尾；同时监听但不加 `finishing` 则触发双次 `finalizeAsrCaption`。
- 初版按钮码清单漏了 `SUBTITLE_INVALID_FORMAT`，非法 SRT 失败后需要「重试」才回到原状态、按钮才出现，违反「失败后仍可再次转写」；将其纳入可重试码与 UI 条件，并补测试。
- 既有名称分类只识别 `human|ai|auto|specified`，`funasr-zh.srt` 不含这些词，初始被归为 `subtitleType: null`（rank 5）而非规格声称的中文 AI rank 1；在 `inferLanguageAndType` 增加 `funasr` 前缀识别为 `ai`，并补候选分类断言与英语 SRT 共存端到端用例。

## 有效的做法

- 固定 IPC `tasks:transcribeAsr` + `src/preload/index.ts` 的窄方法 `transcribeAsr`；handler 复用 `trusted` + `withRootGuard` + `isValidTaskId`；preload 不暴露泛化调用。
- 转写成功后把旧 `current` `subtitle` 产物置 `superseded`，登记 `funasr-zh.srt` 为 `current` `subtitle` 产物（含 SHA-256），重置 `subtitle`/`package` 状态并 `scheduleChain`。
- 子进程 SRT 先写临时文件再 `rename` 成 `funasr-zh.srt`，失败清理临时文件；用既有 `parseSrt` 校验空/非法输出，失败不写半成品、不生成 `package/`。
- 测试：`stage-worker-asr-caption.test.ts` 用注入 fake child 覆盖退出/超时/取消/port close/双事件；`funasr-transcription-flow.test.ts` 用模拟 worker 覆盖成功/环境缺失/超时/崩溃/视频缺失/并发/手工 `.srt` 重试/非法 SRT 重试/取消/非空设置透传；jsdom 覆盖错误码与按钮显示。
- 追加测试断言 package 必需文件时用 `arrayContaining` 而不是固定长度，避免相邻变更扩充任务包文件集合时误伤。

## 验证证据

- 阶段 4/5 定向 12 个文件 231 passed；其中 `funasr-transcription-flow` 10、`stage-worker-asr-caption` 5、`funasr-caption-client` 5、`funasr-caption-cli` 4、`renderer-task-panel` 126、`ipc-security` 26、`stage-job-runner` 17。
- 2027-01-01 全量 `npm test`：62 文件 969 项 966 通过 / 3 跳过 / 0 失败；`npm run typecheck`、`npm run lint` 退出 0。
- 未执行真实 FunASR 安装/模型下载/真实中文语音推理（仓库无 `.venv-funasr`、`test.mp4`，默认 Python 3.8.10 不满足 3.10+），AC1/AC2 保留为用户手动验收项；打包便携版无本地环境返回 `ASR_ENV_MISSING`。

## 预防

- 外部进程的边界先定「谁 spawn、谁计时、谁杀子进程」，主进程只探测和转发；固定错误码/固定文案，禁止透传 stderr 与绝对路径。
- 子进程退出处理必须同时考虑 `exit` 与 `close`，加一次性收尾守卫；取消路径和端口关闭路径都要覆盖。
- 转写/人工放置的字幕必须落到任务当前 source attempt；编排层区分阶段 attempt 与 source attempt。
- 新增可重试错误码时，同时更新编排重试码集、UI 按钮/展示条件与两份相关规格，补「失败后按钮仍在并可再次提交」的端到端断言。
- 设置字段新增后验证：旧文件缺字段归一空串、非字符串拒绝、页面与全量重置、空串回退不把空字符串传给 `spawn`。
