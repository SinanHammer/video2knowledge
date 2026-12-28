# 验证记录：bili-link-view-parse

任务起点提交：0804656

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/bili-link-client.test.ts tests/unit/bili-login-client.test.ts tests/unit/download-contracts.test.ts`；`npm run typecheck`；`npm run lint` | 3 文件 58 通过；typecheck 退出 0；lint 退出 0 | 新增 `BiliLinkClient`（匿名 view + b23.tv HTTPS 重定向，含 45 秒总 deadline 与 5 跳限制）、`requestJson` 返回 `location`、更新 `LINK_PARSE_FAILED` 文案与 `probe-short-link` 可选 `episodeSpecified`；覆盖 AC1–AC6 相关单测；提交 `4987906` |
| 1.2 | `npx vitest run tests/unit/bili23-client.test.ts tests/unit/stage-worker.test.ts tests/integration/task-orchestration.test.ts tests/integration/external-boundary.test.ts tests/unit/stage-job-runner.test.ts`；`npm run typecheck`；`npm run lint` | 5 文件 113 通过；typecheck 退出 0；lint 退出 0 | 删除 `Bili23Client.parseLink`/`syncWbiKeys` 与 WBI 同步依赖；worker 的 link/probe-short-link 改接 `BiliLinkClient`，`StageWorkerClient` 增加 `probeShortLink`；编排层透传 `episodeSpecified` 并使用探测返回的 `episodeNumber` 拼规范 URL；测试先失败后修复通过；提交 `5b7d852`（检查点 2） |
| 1.3 | `rg -n "parseLink\|bili23 parse\|同步 WBI\|b23\\.tv.*bili23\|WBI key sync" src .viberigor/artifacts/project/architecture/architecture.md .viberigor/rules/project.md .viberigor/specs`；`npm run typecheck`；`npm run lint`；`node .agents/skills/vr-onboard/scripts/manifest.mjs record/verify` | `src`、架构与规则无旧的 link/短链/WBI 同步约定（命中项均为同时提及 `b23.tv`/`bili23` 的新约定表述；`.viberigor/specs` 的旧需求留阶段 6 同步）；typecheck/lint 退出 0；manifest 13/13 `ok` | 更新 `architecture.md` 技术栈、下载适配职责/符号、新建任务与规范化数据流、`bili23` 命令行契约、不保证范围及测试策略，明确 material 阶段 WBI/Cookie 边界与 link/短链错误语义；更新 `rules/project.md` 外部接口约束并重记两项受管哈希；提交 `18cb362` |
| 2.1 | `npx vitest run tests/unit/bili-link-client.test.ts tests/unit/stage-worker.test.ts tests/integration/task-orchestration.test.ts tests/integration/external-boundary.test.ts`；真实匿名 `view` 请求与 `b23.tv` 重定向；临时 live Vitest 冒烟（跑完删除，未入库）；`rg -n "parseLink\|bili23[^\n]*parse\|parse[^\n]*bili23\|probe-short-link" src` | 定向 4 文件 111 通过；真实接口均 HTTP 200、业务码 0 且字段合法：`BV1E7wtzaEdq` 单 P 1951s（cid 36694721904，无 ugc_season）、`BV1KSKwzJEEV` 2021s（view `pages` 长度 1、有 ugc_season）、`BV1QnPszSEq5` 1684s（view `pages` 长度 1、有 ugc_season）；真实 `b23.tv/BV1E7wtzaEdq` 302 到完整视频 URL，`b23.tv/BV1KSKwzJEEV?p=1` 302 到无 `p` 的完整视频 URL；live `BiliLinkClient.parseVideoLink`/`probeShortLink` 2 用例通过；源码检索无 `parseLink`/link 路径 `bili23 parse` 调用（仅保留 `probe-short-link` 作业与契约） | 真实匿名接口与短链冒烟通过（未打印 Cookie）；说明：`BV1KSKwzJEEV`/`BV1QnPszSEq5` 当前 `view` 均返回单 P `pages` 并带 `ugc_season`，其自身标题/UP 主/时长与解析结果一致 |

## 规格一致性

待阶段 5 填写。

## 回归验证

待阶段 5 填写。

## 审查

待阶段 5 填写。

## QA

待阶段 5 填写。

## 验收条件

待阶段 5 填写。

## 未覆盖的范围

待阶段 5 填写。

## 交付

变更说明：待阶段 6 填写。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 待阶段 6 | |
| PR | 未做 | 需用户当次明确同意 |
| 合并 | 未做 | 需用户当次明确同意 |
| 发布 | 未做 | 需用户当次明确同意 |
| 发布后验证 | 未做 | 需用户当次明确同意 |

本任务记下的范围外问题：待阶段 6 回写 `I-002`。
