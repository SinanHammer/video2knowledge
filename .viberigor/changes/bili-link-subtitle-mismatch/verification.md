# 验证记录：bili-link-subtitle-mismatch

任务起点提交：448c3a3

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/bili23-client.test.ts tests/unit/download-contracts.test.ts`；`npm run typecheck`；`npm run lint` | 2 文件 45 通过；typecheck/lint 退出 0 | 先写测试并见 5 项失败（合集选错 BV/标题、缺失输入 BV 未失败、非法字段错归 EPISODE_NOT_FOUND、短链多 BV 未失败、LINK_PARSE_FAILED 文案未含合集与完整链接）；实现共享 BVID 提取与按 BVID 匹配后通过。约束类既有 4 项（多 P p=2、短链单 BV number 匹配、越界、非合集顶层标题）先写时通过，备注确认无实现前失败。CP1 按用户授权自动确认。 |
| 2.1 | `npx vitest run tests/unit/bili-material-client.test.ts tests/unit/download-contracts.test.ts`；`npm run lint`；`npm run typecheck` | 2 文件 29 通过；lint/typecheck 退出 0 | 先写测试并见 9 项失败（7 项旧接口桩/无校验、2 项错误表/文案缺失）；实现共享 BVID 提取、WBI `player/wbi/v2` 请求与 `cid`/`bvid` 身份校验、`view` 可选 `bvid` 校验、错误码映射和 `SUBTITLE_MISMATCH` 后通过；旧接口不再请求，Cookie 仅发 API 主机。 |
| 2.2 | `npx vitest run tests/unit/bili-material-client.test.ts`；`npm run lint`；`npm run typecheck` | 23 通过；lint/typecheck 退出 0 | 先写测试并见 6 项失败（时长过短/过长、双轨第二轨失败、非法/空字幕体、非法轨道名/URL、字幕 CDN 网络失败）；实现 cue 提取/生成拆分、时长区间校验、全轨先校验后统一写盘与错误映射后通过。CP2 按用户授权自动确认。 |
| 3.1 | `npx vitest run tests/unit/stage-worker.test.ts tests/integration/task-orchestration.test.ts tests/unit/download-contracts.test.ts`；`npm test -- --maxWorkers=1 --testTimeout=30000`；`npm run lint`；`npm run typecheck` | 目标 3 文件 82 通过；全量 48 文件 595 通过 / 3 跳过；lint/typecheck 退出 0 | 补充 worker `SUBTITLE_MISMATCH` 失败事件与 `artifacts: []` 断言、编排 material 失败后阶段 `failed`/保留错误码/自动链不启动 `subtitle`/`package`/package 未生成或更新的断言；现有错误传播实现已满足，无生产代码改动。首次并行跑目标测试时既有元数据排队用例 `queues metadata after link succeeds...` 在 2s `waitFor` 超时，单独重跑与顺序重跑通过，记为环境波动。 |
| 4.1 | `git diff --check`；人工对照 `design.md` 与 `specs/bili23-download/spec.md` | 无输出；两份文档描述一致 | 已同步 `architecture.md` 与 `rules/project.md`：WBI 签名 `x/player/wbi/v2`、`data.cid`/`data.bvid` 严格校验、逐轨内容与时长校验、全轨通过后统一写 `.srt`/`video.nfo`、`SUBTITLE_MISMATCH` 失败语义；未改正式规格（阶段 6 同步）。 |

## 规格一致性

检查时间：2026-12-28　轮次：第 2 轮（W1 修复后复核）
改动范围：448c3a3..HEAD，共 14 个文件（第 1 轮范围为 448c3a3..6fb5730，第 1 轮 W1 已在阶段 5 修复）
检查方式：按规格一致性检查逐条对照

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 5 | 5 | 0 | 0 | 0 |
| 需求（新增、修改） | 3 | 3 | 0 | 0 | 0 |
| 需求（删除） | 0 | 0 | 0 | 0 | 0 |
| 需求（改名） | 0 | 0 | 0 | 0 | 0 |
| 场景 | 22 | 22 | 0 | 0 | 0 |
| 设计决定 | 7 | 7 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

### CRITICAL

无

### WARNING

无（第 1 轮 W1：播放器响应 `code=0` 但缺少 `data` 或 `data.cid` 时错误返回 `DOWNLOAD_FAILED`；本轮已在 `src/external/bili-material-client.ts:764-767` 统一改为 `SUBTITLE_MISMATCH`，并补充 `tests/unit/bili-material-client.test.ts` 的 `data: null` 与 `cid: null` 用例，处理提交见本轮修复提交。）

### SUGGESTION

无

### 未核实

无

### 结论

没有 CRITICAL；WARNING 0 个，SUGGESTION 0 个。本检查未运行测试，验收证据见本文件后续各节。

## 回归验证

失败项逐个对照测试基线，标明是新增还是历史遗留。

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|

没有运行的类别写明原因。

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|

## QA

## 验收条件

对应 `proposal.md` 的验收条件，逐条给出证据。

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|

## 未覆盖的范围

## 交付

变更说明：

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | | |
| PR | | |
| 合并 | | |
| 发布 | | |
| 发布后验证 | | |

本任务记下的范围外问题：
