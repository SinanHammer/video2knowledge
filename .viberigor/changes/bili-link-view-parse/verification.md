# 验证记录：bili-link-view-parse

任务起点提交：0804656

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/bili-link-client.test.ts tests/unit/bili-login-client.test.ts tests/unit/download-contracts.test.ts`；`npm run typecheck`；`npm run lint` | 3 文件 58 通过；typecheck 退出 0；lint 退出 0 | 新增 `BiliLinkClient`（匿名 view + b23.tv HTTPS 重定向，含 45 秒总 deadline 与 5 跳限制）、`requestJson` 返回 `location`、更新 `LINK_PARSE_FAILED` 文案与 `probe-short-link` 可选 `episodeSpecified`；覆盖 AC1–AC6 相关单测 |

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
