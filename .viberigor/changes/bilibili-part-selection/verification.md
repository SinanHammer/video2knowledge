# 验证记录：B 站分 P 选择列表

任务起点提交：a1457e9

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/canonical-url.test.ts --testTimeout=30000`；`npm run typecheck` | 29 passed（29）；typecheck exit 0 | 实现前新增 11 个 `analyzeVideoInput` 用例均失败（`analyzeVideoInput is not a function`）；实现后全部通过，既有 `canonicalizeVideoInput` 18 项保持通过 |
| 1.2 | `npx vitest run tests/unit/task-schema.test.ts --testTimeout=30000`；`npm run typecheck` | 5 passed（5）；typecheck 在 1.4 夹具同步后 exit 0 | 新增 `toTaskSummary` 透出 `videoTitle` 用例，实现前失败（返回摘要缺 `videoTitle`）；“空白 `videoTitle` 省略”为约束测试，实现前已通过（未看到它失败）；`schemaVersion:1` 与 `PACKAGE_RULES_VERSION='1.1.0'` 保持不变；`TaskStore.createTask` 返回收窄为 `TaskStoreCreateResult`，`ipc.ts` 透传 `selection` |

## 规格一致性

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|

## QA

## 验收条件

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
