# 验证记录：package-full-skill-single-prompt

任务起点提交：9fa08ca

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/evidence-contracts.test.ts tests/unit/portable-package-config.test.ts` | 2 文件 15 项通过（7+8） | 断言 `1.2.0`、14 个 Skill 路径与逐文件 SHA-256；先写失败测试 3 项失败后实现 |
| 1.2 | `npx vitest run tests/unit/app-resources.test.ts && npx eslint src/main/app-resources.ts tests/unit/app-resources.test.ts` | 7 项通过，eslint 退出 0 | 覆盖 18 文件清单、嵌套 Skill 文件缺失/为空只报相对路径；`.gitattributes` 固定 14 个 LF 文件不变换换行 |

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
