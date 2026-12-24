# Tasks

进度只认 `[x]`。每个任务一轮："先写会失败的测试 → 实现 → 运行 Verify → 记录 → 打勾 → 提交"。L3 检查点：CP1（任务组 1 结束）、CP2（任务组 2 结束）、CP3（任务组 4），到达时停下确认并记录代码恢复点。

## 1. 字幕与证据契约（CP1）

- [x] 1.1 证据契约、错误码表与规则镜像
  - Files: `src/shared/evidence-contracts.ts`、`resources/processing-rules/README.md`、`resources/processing-rules/instructions.md`、`resources/processing-rules/output-template.md`、`resources/processing-rules/checklist.md`、`forge.config.mjs`、`tests/unit/evidence-contracts.test.ts`
  - Steps: 先写失败测试（`PACKAGE_RULES_VERSION`、`PACKAGE_RULES_MIRROR` 四文件与 `resources/processing-rules/` 一致；`SUBTITLE_NO_AVAILABLE`/`SUBTITLE_INVALID_FORMAT`/`SUBTITLE_UNREADABLE`/`PACKAGE_WRITE_FAILED`/`PACKAGE_ARCHIVE_FAILED`/`PACKAGE_VERIFY_FAILED`/`INVALID_SUBTITLE_LANGUAGE`/`EVIDENCE_VERSION_CHANGED` 均存在且 message/retryAction 非空、不含绝对路径；`escapeCueText` 单行化与转义、无第二个 `- [T..-......]`；支持语言白名单）→ 实现纯函数与常量 → 运行 `npm test -- evidence-contracts`
  - Verify: `npm test -- evidence-contracts` 全通过；`npm run typecheck` 退 0

- [x] 1.2 字幕发现、选择与 SRT 解析
  - Files: `src/pipeline/subtitle-processor.ts`、`tests/unit/subtitle-processor.test.ts`
  - Steps: 先写失败测试（`discoverSubtitles` 只认 current attempt、路径包含性校验、清单一致与未登记人工 `.srt` 两类候选、SHA-256 计算；`selectSubtitle` 中文人工→中文 AI→指定语言人工→指定语言 AI→其他、码点序稳定、无候选 `SUBTITLE_NO_AVAILABLE`；`parseSrt` 时间行/多行/升序稳定排序/cue ID `T<ep2>-000001` 连续、`coveredSeconds`、非法与空 SRT `SUBTITLE_INVALID_FORMAT`；`buildEvidence` 600 秒非空桶与 `cueIds` 全覆盖）→ 实现 → 运行 `npm test -- subtitle-processor`
  - Verify: `npm test -- subtitle-processor` 全通过；`npm run typecheck` 退 0
  - Depends on: 1.1

- [x] 1.3 证据任务包生成、转义、指纹与性能基准
  - Files: `src/pipeline/evidence-package.ts`、`tests/unit/evidence-package.test.ts`、`tests/fixtures/srt/large-40min-5000cues.srt`
  - Steps: 先写失败测试（固定 7 文件、source.json/evidence.json 字段含 `subtitleType`、chunk Markdown 单行转义防伪造 cue 行、规则镜像一致、`computeEvidenceFingerprint` 覆盖 rulesVersion/元数据/cues/chunks 且不含 generatedAt、`verifyPackage` 逐项 SHA-256 与缺文件失败；40 分钟约 5000 句段 fixture 从文件可读到 staging 生成与校验 ≤120 秒）→ 实现 `buildPackage`/`verifyPackage`/`computeEvidenceFingerprint` → 运行 `npm test -- evidence-package`
  - Verify: `npm test -- evidence-package` 全通过；测试输出包含实测耗时；`npm run typecheck` 退 0
  - Depends on: 1.1, 1.2

## 2. Worker 与编排链（CP2）

- [x] 2.1 下载/流水线契约扩展
  - Files: `src/shared/download-contracts.ts`、`tests/unit/download-contracts.test.ts`
  - Steps: 先写失败测试（`DOWNLOAD_STAGE_NAMES` 保持三阶段、`PIPELINE_STAGE_NAMES` 为五阶段；`STAGE_NOT_AVAILABLE` 新文案；`StageErrorInfo` 别名与 `Bili23JobRequest`/`Bili23JobOutcome`/`Bili23WorkerEvent` 的 `subtitle`/`package` 分支形状）→ 实现 → 运行 `npm test -- download-contracts`
  - Verify: `npm test -- download-contracts` 全通过；`npm run typecheck` 退 0
  - Depends on: 1.1

- [x] 2.2 stage-worker 支持 subtitle/package 作业
  - Files: `src/worker/stage-worker.ts`、`tests/unit/stage-worker.test.ts`
  - Steps: 先写失败测试（`subtitle` 作业返回选中的字幕摘要、cue 数与覆盖秒数及人工 `.srt` artifact；无可用字幕返回 `SUBTITLE_NO_AVAILABLE`；非法 SRT 返回 `SUBTITLE_INVALID_FORMAT`；`package` 作业按 `subtitle.path` 重解析并写 `<taskDir>/package-next-<pid>` staging + 7 文件清单，不改动既有 `package/`；未知阶段仍 `STAGE_NOT_AVAILABLE`；`finished` 门闩与 exit 顺序不回归）→ 实现 → 运行 `npm test -- stage-worker`
  - Verify: `npm test -- stage-worker` 全通过；`npm run typecheck` 退 0
  - Depends on: 1.2, 1.3, 2.1

- [ ] 2.3 五阶段编排、同步单飞、两阶段提交与证据版本回退
  - Files: `src/main/task-orchestration.ts`、`tests/integration/subtitle-package-flow.test.ts`、`tests/integration/task-orchestration.test.ts`
  - Steps: 先写失败测试（`CHAIN_ORDER` 五阶段自动链与原三阶段不回归；`acquireLane()` 同步获取使并发重试仅派发一个作业；`retryStage` 校验 `options.subtitleLanguage` 白名单并写 `task.json.subtitlePreferredLanguage`；`package` `succeeded` 下显式重生成走 D6 首次/同指纹/版本变更三分支；同指纹先 `verifyPackage` 且保留 `generatedAt`/`revision`/结果；新指纹归档 `notes/final.md` 到 `archive/<timestamp>/`、清空 `paths.finalNote`、重置 `manual`/`result` 与 `result.status=awaiting_result`；归档失败 `PACKAGE_ARCHIVE_FAILED` 保持旧包与旧笔记；swap 失败回滚并 `PACKAGE_WRITE_FAILED`；`outcome.kind`/`outcome.stage` 不匹配按 `WORKER_CRASHED`；`material` 重试淘汰 `package` 类 `current` artifact、重置 `subtitle`/`package` 为 `pending` 且不归档笔记；错误文案不含本机路径）→ 实现 → 运行 `npm test -- subtitle-package-flow task-orchestration`
  - Verify: `npm test -- subtitle-package-flow task-orchestration` 全通过；全量 `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 退 0
  - Depends on: 2.1, 2.2

## 3. 契约边界与 IPC 安全

- [ ] 3.1 IPC 与 preload 支持可选语言参数
  - Files: `src/main/ipc.ts`、`src/preload/index.ts`、`tests/integration/ipc-security.test.ts`
  - Steps: 先写失败测试（`tasks:retry` 第三参数校验白名单与对象形态、非法语言返回 `INVALID_SUBTITLE_LANGUAGE`、origin 校验不回归、`subtitle`/`package` 纳入可重试阶段、`STAGE_NOT_AVAILABLE` 文案演进）→ 实现 → 运行 `npm test -- ipc-security`
  - Verify: `npm test -- ipc-security` 全通过；`npm run typecheck` 退 0
  - Depends on: 2.3

- [ ] 3.2 外部边界与存储守卫演进
  - Files: `tests/integration/external-boundary.test.ts`、`tests/integration/task-store.test.ts`
  - Steps: 先写失败测试（新增 `src/pipeline/subtitle-processor.ts`、`src/pipeline/evidence-package.ts`、`src/shared/evidence-contracts.ts` 均未导入 `node:child_process`、不读取 Cookie；`task.json` schemaVersion 1、未知字段含 `subtitlePreferredLanguage`/`subtitleTracks` 透传、损坏隔离与原子写不回归）→ 更新守卫列表与用例 → 运行 `npm test -- external-boundary task-store`
  - Verify: `npm test -- external-boundary task-store` 全通过
  - Depends on: 2.3

## 4. 界面与收尾（CP3）

- [ ] 4.1 任务面板五阶段与语言/重生成入口
  - Files: `src/renderer/task-panel.ts`、`tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败测试（`CHAIN_ORDER` 五阶段中文状态标签与 `startedAt`；详情区显示字幕类型/语言/cue 数/覆盖秒数与 package revision/分块数/路径；`subtitle` `needs_user` 显示错误码、语言选择器与重试入口、手工放置 `.srt` 指引；`package` `succeeded` 显示重新生成入口；`failed`/`needs_user` 错误区与 `STAGE_BUSY` 不回归；不出现自动转写按钮）→ 实现 → 运行 `npm test -- renderer-task-panel`
  - Verify: `npm test -- renderer-task-panel` 全通过；`npm run typecheck` 退 0
  - Depends on: 3.1

- [ ] 4.2 全量回归、规格一致性与人工验收清单
  - Files: `.viberigor/changes/subtitle-evidence-package/verification.md`
  - Steps: 运行 `npm test`、`npm run lint`、`npm run typecheck`、`npm run make`、后台 `npm start` 进程观察、`D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 963c788..HEAD`、`node .agents/skills/vr-onboard/scripts/manifest.mjs verify`；对照 `specs/subtitle-evidence-package/spec.md` 与 `specs/bili23-download/spec.md` 逐条核对；记录性能基准机 CPU/内存/磁盘与实测耗时；列出真实样本（人工/AI/无字幕）人工验收清单
  - Verify: 所有命令退出 0；`verification.md` 逐条给出 AC1–AC10 证据与未覆盖范围
  - Depends on: 4.1
