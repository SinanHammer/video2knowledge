# 验证记录：subtitle-evidence-package

任务起点提交：963c788

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | npm test -- evidence-contracts; npm run typecheck | 5/5 通过；typecheck 退 0 | 规则镜像与资源文件一致、错误码文案无本机路径、转义与哈希稳定 |
| 1.2 | npm test -- subtitle-processor | 7/7 通过 | 发现/选择/解析/分块/路径包含性/清单哈希 |
| 1.3 | npm test -- evidence-package; npm run lint; npm run typecheck | 4/4 通过；238ms（40 分钟/5000 句段 ≤120 秒） | 7 文件、指纹、转义、verifyPackage 与性能基准 |
| 2.1 | npm test -- download-contracts; npm run typecheck | 9/9 通过 | 三阶段/五阶段常量与 STAGE_NOT_AVAILABLE 文案 |
| 2.2 | npm test -- stage-worker; npm run lint; npm run typecheck | 15/15 通过 | 新增 subtitle/package 作业与 staging 不改动既有 package/ |
| 2.3 | npm test -- subtitle-package-flow task-orchestration; npm test --maxWorkers=4; npm run lint; npm run typecheck; npm run make | 33/33 通过；全量 239/239 通过；lint/typecheck/make 退 0 | 五阶段链、同步单飞、三分支提交与版本回退、归档/swap 失败回滚 |
| 3.1 | npm test -- ipc-security; npm run lint; npm run typecheck | 10/10 通过 | `tasks:retry` 可选 `options` 白名单校验、preload 透传、origin 校验不回归 |
| 3.2 | npm test -- external-boundary task-store; npm run lint; npm run typecheck | 14/14 通过 | 字幕/任务包模块无进程与 Cookie 访问；schemaVersion 1 与未知字段透传不回归 |
| 4.1 | npm test -- renderer-task-panel; npm run lint; npm run typecheck; npm run make | 14/14 通过；lint/typecheck/make 退 0 | 五阶段中文状态/startedAt、字幕与任务包详情、语言选择器与 `.srt` 指引、重新生成入口 |
| 4.2 | npm test -- --maxWorkers=4; npm test -- evidence-package --reporter=verbose; npm run lint; npm run typecheck; npm run make; npm start; D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 963c788..HEAD; node .agents/skills/vr-onboard/scripts/manifest.mjs verify | 244/244 通过；238ms；lint/typecheck/make/start/commit-msg/manifest 退 0 | 211 项基线不回归；CP3 停下确认并记录代码恢复点 |

## 规格一致性

- 需求覆盖：`subtitle-evidence-package`（8 条 ADD）与 `bili23-download`（1 条 MODIFIED）逐条映射到 `tasks.md` 1.1–4.2 与对应测试；正式规格已同步，无 TBD Purpose、无遗漏需求、无同名需求。
- 规格一致性检查与独立代码审查发现的 CRITICAL/WARNING 已逐条核实并修复（见「审查」节），对应回归用例已补齐；最终全量 `npm test -- --maxWorkers=4` 22 文件 252/252 通过。
- CRITICAL：无（已消除）。


## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | npm run lint; npm run typecheck; node .agents/skills/vr-onboard/scripts/manifest.mjs verify | 全部退 0，12 个受管文件 `ok` | 无 | 无 |
| 单元 | npm test -- --maxWorkers=4 | 22 文件 252/252 通过（含原 211 项基线） | 无 | 无 |
| 集成 | npm test -- --maxWorkers=4 | 含 subtitle-package-flow 12/12、task-orchestration 24/24、ipc-security 10/10、external-boundary 3/3、task-store 6/6 | 无 | 无 |
| 兼容性回归 | npm test -- external-boundary task-store ipc-security task-orchestration | 全部通过；schemaVersion 1、未知字段透传、origin 校验、三阶段链与单飞不回归 | 无 | 无 |
| 端到端 | npm run make; npm start | zip 构建成功；Electron 主窗口 `video2knowledge` 正常启动并退出，无未捕获异常 | 无 | 旧 Electron 弃用提示 `webContents.canGoBack/canGoForward` 属历史遗留 |
| 性能与安全 | npm test -- evidence-package --reporter=verbose; npm test -- external-boundary | 40 分钟/5000 句段解析+构建+校验 238ms（≤120 秒）；字幕/任务包模块无进程与 Cookie 访问；不可信 cue 文本单行转义 | 无 | 无 |
| 提交信息 | D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 963c788..HEAD | 退出 0 | 无 | 无 |

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| M1–M9、S1–S11 | 阶段 2 独立工程评审第 1 轮 | 全部采纳并按推荐方案修订 `design.md` |
| N-M1、N-M2、N-S1–N-S6 | 阶段 2 独立工程评审第 2 轮 | 全部消除并修订 |
| N2-S1–N2-S4 | 阶段 2 定向复查 | 已收敛进 `design.md` 与阶段 3 规格变更 |
| 阶段 5 规格一致性检查 C1（`verifyPackage` 未对照期望 SHA-256 清单） | 独立只读子 agent | 已修复：`verifyPackage` 支持 `expectedFiles` 逐项比对 `sizeBytes`/`sha256`，编排同指纹分支传入 `result.files`，worker staging 落盘后回读校验；补 `detects tampered package contents against the expected SHA-256 manifest` 与编排篡改重建用例 |
| 阶段 5 独立代码审查 C1（`subtitle`/`package` 重试与 `stage.attempt` 目录耦合） | 独立只读子 agent | 已修复：`subtitle`/`package` 目录从当前素材 attempt（`paths.source`/artifacts）推导，`stage.attempt` 仅作执行次数；补 `reuses the current source attempt directory on subtitle and package retries` 用例 |
| 阶段 5 独立代码审查 C2（首次提交 swap 前写 `task.package` 导致脏状态持久化） | 独立只读子 agent | 已修复：首次提交仅在 swap 成功后写入 `revision`/`generatedAt`/`evidenceSha256`，并清空 `result.userResultPath`/`validation`；补首次提交 swap 失败用例 |
| 阶段 5 独立代码审查 C3（语言/类型推断混淆 `.nfo` 与全部 `subtitleTracks`） | 独立只读子 agent | 已修复：逐候选按词边界匹配对应 track 与文件名，`.nfo` 不再混入；补 `infers language and type per candidate without leaking .nfo or track haystacks` 用例 |
| 阶段 5 独立代码审查 C4（同指纹重生成无法发现内容篡改） | 独立只读子 agent | 已修复：同 `verifyPackage` C1 修复，篡改时改用 staging 重建并刷新 `generatedAt`；补编排篡改重建用例 |
| 阶段 5 独立代码审查 W1/W2/W3/W4/W5/W6/W7/W8/W9 | 独立只读子 agent | 已修复：W1 `applyOutcome` 校验 `subtitle`/`package` 载荷并补 `rejects malformed package outcome payload as WORKER_CRASHED`；W2 编排经 `Bili23JobRequest` 下发权威 `packageRevision`/`packageGeneratedAt`；W3 字幕 artifact 按 path 去重；W4 swap 失败时恢复已归档笔记；W5 worker 外层异常捕获映射稳定错误码并补 `maps unreadable task.json to a stable error without crashing`；W6 `pendingChains` 队列化；W7 swap 注入点改为仅第二步失败并断言回滚后无 `package-old-*`；W8 `SubtitleCue.subtitleType` 与 `source.json` 允许 `null`；W9 跳过不可读未登记 `.srt` 并补用例 |
| 阶段 5 规格一致性 W4/W5 与建议项 | 独立只读子 agent | 已修复：重建分支 swap 失败返回 `PACKAGE_WRITE_FAILED`；补 `SUBTITLE_INVALID_FORMAT` 与 `finished` 门闩 worker 用例；`options.subtitleLanguage` 仅对 `subtitle` 阶段解释；`ipc.ts` 仅对 `subtitle` 阶段解析 `options` |

## QA

按用户实际会走的路径检查（自动化与构建/启动层覆盖，真实 GUI 与真实样本由人工验收清单承担）：

| 路径 | 检查方式 | 结果 |
|---|---|---|
| 五阶段中文状态与 `startedAt`、字幕/任务包详情、语言选择器、`.srt` 指引、重新生成入口 | `renderer-task-panel.test.ts` 14/14（jsdom） | 通过 |
| 无可用字幕 → `needs_user` / `SUBTITLE_NO_AVAILABLE` → 手工放 `.srt` 或选语言重试 → 解析 → 生成 `package/` | `subtitle-processor` 9/9、`stage-worker-pipeline` 5/5、`subtitle-package-flow` 12/12、`ipc-security` 10/10 | 通过 |
| 同指纹幂等、新指纹归档旧笔记与版本回退、归档/swap 失败回滚、篡改证据重建 | `subtitle-package-flow` 12/12、`evidence-package` 5/5 | 通过 |
| 不可信 cue 文本（换行/伪造 cue 行/Markdown 标题与代码块） | `evidence-package.test.ts` `renders untrusted cue lines as one escaped line per cue`、`evidence-contracts.test.ts` | 通过 |
| 生产构建与启动 | `npm run make`、`npm start`（主窗口 `video2knowledge` 正常启动并退出，无未捕获异常） | 通过 |
| 真实浏览器人工上传/粘贴与真实 `bili23` 样本（人工/AI/无字幕） | 人工验收清单（见下） | 待用户本地执行 |

### 无障碍

任务面板使用原生 `button`/`input`/`select`、`role="alert"` 错误区、中文文案与状态标签；本变更非界面无障碍专项，未跑 `vr-accessibility`。

## 人工验收清单（CP3）

自动化验证全部以 fixture 与 fake 注入完成，不依赖真实 B 站下载、真实登录态或真实网页 AI 操作。以下项目必须由用户在本地 `bili23 3.0.0` 配置可用后人工确认：

1. **前置条件**：先跑通 `bili23 --version`、`bili23 --no-color config path`、`bili23 --no-color parse "<canonicalUrl>" --json`；2026-12-23 本机探测中 `parse` 因本地 config 缺 WBI key 退出 4，需先修复本地配置。
2. **中文人工字幕样本**：对含中文人工 `.srt` 的单分 P 视频创建任务，确认 `subtitle` 选中 `human`/`zh`，任务详情显示字幕类型/语言/句段数/覆盖秒数，`package/` 恰含 7 文件且 `evidence/CHUNK-001.md` 每行一个 cue ID，`source.json` 含 `packageRevision`/`evidenceSha256`/`rulesVersion`。
3. **中文 AI 字幕样本**：对仅有中文 AI `.srt` 的视频创建任务，确认选中 `ai`/`zh`；若同时存在中文人工与中文 AI，确认人工优先。
4. **显式语言与手工放入 `.srt`**：对无中文字幕但有英文 `.srt` 的视频，先在 `subtitle` `needs_user` 时确认错误码 `SUBTITLE_NO_AVAILABLE`、手工放置 `.srt` 指引与语言选择器；选择 `en` 后重试，确认 `task.json.subtitlePreferredLanguage='en'` 并选中英文人工字幕；或把 `.srt` 手工放入 `source/attempt-001/` 后直接重试，确认未登记文件经 SHA-256 校验后登记为 `current` `subtitle` artifact。
5. **无字幕样本**：对无 `.srt` 的视频创建任务，确认停在 `needs_user` + `SUBTITLE_NO_AVAILABLE`，不生成 `package/`，不出现自动转写按钮。
6. **重新生成与版本回退**：`package` 成功后在任务详情点击“重新生成任务包”；同输入同规则时确认 `revision`/`generatedAt`/`notes/final.md` 不变；换字幕或改规则文本后确认 `packageRevision` 递增、旧 `notes/final.md` 移到 `archive/<timestamp>/`、`paths.finalNote` 清空、`manual`/`result` 重置并显示 `EVIDENCE_VERSION_CHANGED`。
7. **不可信字幕文本**：在手工 `.srt` 中放入换行伪造 cue 行与命令/提示词文本，确认 `evidence/CHUNK-*.md` 仍为单行转义、无第二个 cue 锚点，且应用未执行其中任何命令。
8. **浏览器交付**：在内置浏览器登录 DeepSeek/元宝，按 `package/instructions.md` 上传或粘贴任务包，确认输出中每个关键论点引用 cue ID 且至少有一个时间锚点；不自动抓取网页结果、不读取 Cookie。

**未覆盖范围**：真实 GUI 人工操作与真实样本未由 Agent 执行；ASR 转写、关键帧抽取、网页自动 adapter、合集批量与应用崩溃后跨重启自动恢复不在本变更范围。

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| AC1 | `npm test -- --maxWorkers=4` 22 文件 252/252（含 211 项基线）；`npm run lint`/`npm run typecheck`/`npm run make` 退 0 | 通过（自动化） |
| AC2 | `subtitle-processor.test.ts` 6 条用例（中文人工优先、显式语言仅在无中文时生效、current attempt 发现与未登记 `.srt`、越界路径忽略、逐候选推断、不可读候选跳过）；`stage-worker-pipeline.test.ts` `returns SUBTITLE_NO_AVAILABLE when no SRT candidate exists`；`evidence-contracts.test.ts` 错误码与 `needsUser` | 通过（自动化）；真实样本待人工验收 |
| AC3 | `subtitle-processor.test.ts` `parses SRT into ordered cues with continuous cue IDs and coveredSeconds`、`sorts cues by start seconds while preserving file order on ties`、`rejects empty or malformed SRT with SUBTITLE_INVALID_FORMAT`；`stage-worker-pipeline.test.ts` `returns SUBTITLE_INVALID_FORMAT for a malformed SRT and exits once` | 通过（自动化） |
| AC4 | `subtitle-processor.test.ts` `builds non-empty 600-second evidence chunks with full cue coverage`；`evidence-package.test.ts` `generates seven fixed files with valid source/evidence JSON and verifies hashes` | 通过（自动化） |
| AC5 | `evidence-package.test.ts` `generates seven fixed files with valid source/evidence JSON and verifies hashes`、`fingerprint covers rules, metadata, cues and chunks but not generatedAt`、`detects tampered package contents against the expected SHA-256 manifest`；`evidence-contracts.test.ts` 规则镜像一致 | 通过（自动化） |
| AC6 | `evidence-package.test.ts` `renders untrusted cue lines as one escaped line per cue`；`evidence-contracts.test.ts` `escapeCueText` 转义与规则文案断言 | 通过（自动化） |
| AC7 | `subtitle-package-flow.test.ts` `keeps revision, generatedAt, final note and result unchanged on same fingerprint`、`archives final note and invalidates stale result on changed fingerprint`、`keeps old package and final note when archive fails`、`returns PACKAGE_WRITE_FAILED with rollback when swap fails`、`detects tampered package contents on same-fingerprint regeneration` | 通过（自动化） |
| AC8 | 基准机 Intel Core i5-8365U（4 核 8 线程）/ 15.79 GB RAM / D 盘可用 59.58 GB；`npm test -- evidence-package --reporter=verbose` 输出 `[perf] 40min/5000cues parse+build+verify: 238ms`（≤120 秒） | 通过 |
| AC9 | `renderer-task-panel.test.ts` 错误码/消息/重试入口与 `STAGE_BUSY` 用例、`offers language selection and manual .srt guidance when subtitle needs_user`；`subtitle-package-flow.test.ts` `dispatches only one job under concurrent retry requests`、`treats mismatched outcome.kind/stage as WORKER_CRASHED`、`rejects malformed package outcome payload as WORKER_CRASHED`；`ipc-security.test.ts` 五阶段与 `INVALID_SUBTITLE_LANGUAGE` | 通过（自动化） |
| AC10 | 单元/集成测试清单见上：`evidence-contracts` 5、`subtitle-processor` 9、`evidence-package` 5、`download-contracts` 9、`stage-worker` 15、`stage-worker-pipeline` 5、`subtitle-package-flow` 12、`task-orchestration` 24、`ipc-security` 10、`external-boundary` 3、`task-store` 6、`renderer-task-panel` 14；真实样本人工验收清单见下 | 通过（自动化）；真实样本待人工验收 |

## 未覆盖的范围

- 真实 `bili23` 下载字幕与真实网页 AI 人工操作未由 Agent 执行；见上节“人工验收清单（CP3）”8 项，需本地 `bili23 3.0.0` 配置可用后人工确认。
- 第 3 个变更 CP3 真机依赖 WARNING（短链 `p` 与 episode `bvid` 取值事实 D8；编排→worker→真实 `bili23` CLI 与 GUI 跨层链路）仍未关闭，见 `.viberigor/changes/archive/2026-12-24-bili23-link-download/verification.md`。
- `browser-workspace` 真实 GUI 验收（DeepSeek/元宝登录态保留/清除后失效、resize 贴合、U2/U3）仍待用户执行。
- 本变更不实现 ASR 转写、关键帧抽取、网页自动 adapter、合集批量、应用崩溃锁恢复与结果校验（分别留待后续变更或首版之外）。

## 交付

变更说明：见 `proposal.md` 与 `design.md`。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已完成（阶段 6） | 新建 `.viberigor/specs/subtitle-evidence-package/spec.md`（8 条新增需求），合并 `.viberigor/specs/bili23-download/spec.md` 的 `Stage failures are visible, bounded, and retryable in session`；逐条自检通过 |
| 变更说明 | 已完成 | 接入 `subtitle` 与 `package` 两阶段：在 `current` attempt 内发现并按中文人工→中文 AI→指定语言优先级选择 SRT，解析为带 cue ID 的有序句段与 600 秒证据分块，以两阶段目录 swap 生成固定 7 文件 `package/`；按 `evidenceSha256`/`packageRevision` 管理重复生成与旧最终笔记归档失效；无可用字幕停在 `needs_user` 并给出手工放置 `.srt`/语言选择指引，不执行 ASR。升级注意：`task.json` schemaVersion 1 不变，新增 `subtitle`/`package` 真实字段与可选 `subtitlePreferredLanguage` 按未知字段透传；`tasks:retry(package)` 在成功态下为显式重生成动作；`resources/processing-rules/` 已加入 Forge 打包资源。需本地 `bili23 3.0.0` 配置可用后完成人工验收清单 8 项 |
| PR | 未执行（仅本地提交，需用户当次同意） | |
| 合并 | 未执行（仅本地提交，需用户当次同意） | |
| 发布 | 未执行（仅本地提交，需用户当次同意） | |
| 发布后验证 | 未执行 | |

本任务记下的范围外问题：无。
