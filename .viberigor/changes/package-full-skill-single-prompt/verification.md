# 验证记录：package-full-skill-single-prompt

任务起点提交：9fa08ca

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/evidence-contracts.test.ts tests/unit/portable-package-config.test.ts` | 2 文件 15 项通过（7+8） | 断言 `1.2.0`、14 个 Skill 路径与逐文件 SHA-256；先写失败测试 3 项失败后实现 |
| 1.2 | `npx vitest run tests/unit/app-resources.test.ts && npx eslint src/main/app-resources.ts tests/unit/app-resources.test.ts` | 7 项通过，eslint 退出 0 | 覆盖 18 文件清单、嵌套 Skill 文件缺失/为空只报相对路径；`.gitattributes` 固定 14 个 LF 文件不变换换行 |
| 2.1 | `npx vitest run tests/unit/evidence-package.test.ts tests/unit/evidence-contracts.test.ts tests/unit/app-resources.test.ts` | 3 文件 21 项通过，eslint 建议文件退出 0 | 新包含 14 个 Skill 文件且与 `resources/processing-rules` 逐字节一致、`1.2.0`、`verifyPackage` 拒绝 `evidence/`/`references/`/`scripts/` 多余文件；`stage-worker` 经 `buildPackage` 默认 `resolveDefaultSkillResourcesDir()` 取得资源目录（未改本就含其他未提交改动的 `stage-worker.ts`） |
| 2.2 | `npx vitest run tests/unit/package-prompt.test.ts && npx eslint src/main/package-prompt.ts tests/unit/package-prompt.test.ts` | 8 项通过，eslint 退出 0 | 先写失败测试 5 项失败后实现；单条启动指令 <1000 字符、任意 chunkIndex 与分块数返回同一提示词、仅读取 `evidence.json`/`source.json`、父标题条件不变 |
| 3.1 | `npx vitest run tests/unit/renderer-browser-panel.test.ts && npm run lint && npm run typecheck` | 36 项通过，lint 退出 0，tsc 退出 0；5 个相关单测文件 65 项通过 | 新 UI 仅「复制指令」「一键注入」，首次 `clear=false`、再次 `clear=true`；任务切换/卸载/浏览器目标切换忽略在途响应，无 1000ms 定时器；为让全量 lint 通过，仅格式化了他人未提交的 `tests/unit/renderer-task-panel.test.ts` 一行（未暂存） |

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
