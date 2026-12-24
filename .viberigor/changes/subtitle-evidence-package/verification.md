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

待阶段 5 填写。

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | npm run lint; npm run typecheck; node .agents/skills/vr-onboard/scripts/manifest.mjs verify | 全部退 0，12 个受管文件 `ok` | 无 | 无 |
| 单元 | npm test -- --maxWorkers=4 | 22 文件 244/244 通过（含原 211 项基线） | 无 | 无 |
| 集成 | npm test -- --maxWorkers=4 | 含 subtitle-package-flow 9/9、task-orchestration 24/24、ipc-security 10/10、external-boundary 3/3、task-store 6/6 | 无 | 无 |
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

## QA

待阶段 5 填写。

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| AC1 | `npm test -- --maxWorkers=4` 22 文件 244/244（含 211 项基线）；`npm run lint`/`npm run typecheck`/`npm run make` 退 0 | 通过（自动化） |
| AC2 | `subtitle-processor.test.ts` 4 条用例（中文人工优先、显式语言仅在无中文时生效、current attempt 发现与未登记 `.srt`、越界路径忽略）；`stage-worker-pipeline.test.ts` `returns SUBTITLE_NO_AVAILABLE when no SRT candidate exists`；`evidence-contracts.test.ts` 错误码与 `needsUser` | 通过（自动化）；真实样本待人工验收 |
| AC3 | `subtitle-processor.test.ts` `parses SRT into ordered cues with continuous cue IDs and coveredSeconds`、`sorts cues by start seconds while preserving file order on ties`、`rejects empty or malformed SRT with SUBTITLE_INVALID_FORMAT` | 通过（自动化） |
| AC4 | `subtitle-processor.test.ts` `builds non-empty 600-second evidence chunks with full cue coverage`；`evidence-package.test.ts` `generates seven fixed files with valid source/evidence JSON and verifies hashes` | 通过（自动化） |
| AC5 | `evidence-package.test.ts` `generates seven fixed files with valid source/evidence JSON and verifies hashes`、`fingerprint covers rules, metadata, cues and chunks but not generatedAt`；`evidence-contracts.test.ts` 规则镜像一致 | 通过（自动化） |
| AC6 | `evidence-package.test.ts` `renders untrusted cue lines as one escaped line per cue`；`evidence-contracts.test.ts` `escapeCueText` 转义与规则文案断言 | 通过（自动化） |
| AC7 | `subtitle-package-flow.test.ts` `keeps revision, generatedAt, final note and result unchanged on same fingerprint`、`archives final note and invalidates stale result on changed fingerprint`、`keeps old package and final note when archive fails`、`returns PACKAGE_WRITE_FAILED with rollback when swap fails` | 通过（自动化） |
| AC8 | 基准机 Intel Core i5-8365U（4 核 8 线程）/ 15.79 GB RAM / D 盘可用 59.58 GB；`npm test -- evidence-package --reporter=verbose` 输出 `[perf] 40min/5000cues parse+build+verify: 238ms`（≤120 秒） | 通过 |
| AC9 | `renderer-task-panel.test.ts` 错误码/消息/重试入口与 `STAGE_BUSY` 用例、`offers language selection and manual .srt guidance when subtitle needs_user`；`subtitle-package-flow.test.ts` `dispatches only one job under concurrent retry requests`、`treats mismatched outcome.kind/stage as WORKER_CRASHED`；`ipc-security.test.ts` 五阶段与 `INVALID_SUBTITLE_LANGUAGE` | 通过（自动化） |
| AC10 | 单元/集成测试清单见上：`evidence-contracts` 5、`subtitle-processor` 7、`evidence-package` 4、`download-contracts` 9、`stage-worker` 15、`stage-worker-pipeline` 3、`subtitle-package-flow` 9、`task-orchestration` 24、`ipc-security` 10、`external-boundary` 3、`task-store` 6、`renderer-task-panel` 14；真实样本人工验收清单见下 | 通过（自动化）；真实样本待人工验收 |

## 未覆盖的范围

待阶段 5 填写。

## 交付

变更说明：见 `proposal.md` 与 `design.md`。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | | |
| PR | 未执行（仅本地提交，需用户当次同意） | |
| 合并 | 未执行（仅本地提交，需用户当次同意） | |
| 发布 | 未执行（仅本地提交，需用户当次同意） | |
| 发布后验证 | 未执行 | |

本任务记下的范围外问题：无。
