# Tasks

## 1. 任务列表标题展示与自动回填

- [x] 1.1 补齐 renderer `TaskSummary` 类型、实现标题优先与 BV 回退渲染、窄侧栏单行省略样式与轮询刷新
  - Files: `src/renderer/task-panel.ts`, `src/renderer/styles.css`, `tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败测试（标题展示、长标题截断与 tooltip、空标题回退 BV+P、轮询触发刷新）→ 实现 → 运行检查
  - Verify: `npx vitest run tests/unit/renderer-task-panel.test.ts`、`npm run typecheck`

## 2. worker 作业有界失败与登录指引

- [x] 2.1 抽取 `createStageJobRunner` 并加入 fork/postMessage 异常兜底、短阶段超时、退出宽限期保护与计时器清理
  - Files: `src/main/stage-job-runner.ts`（新增）, `src/main/index.ts`, `src/shared/download-contracts.ts`
  - Steps: 新增 `WORKER_TIMEOUT` 错误码 → 抽取运行器并实现有界失败 → 替换 `index.ts` 调用 → 运行检查
  - Verify: `npx vitest run tests/unit/stage-job-runner.test.ts`、`npm run typecheck`

- [x] 2.2 环境探测增加 `config.json` 存在性检查并给出登录/初始化指引
  - Files: `src/external/bili23-client.ts`, `src/shared/download-contracts.ts`, `tests/unit/bili23-client.test.ts`, `tests/unit/download-contracts.test.ts`
  - Steps: 先写失败测试（config 缺失 → CONFIG_ERROR + login 指引；cookie 缺失 → CREDENTIALS_MISSING）→ 实现 → 运行检查
  - Verify: `npx vitest run tests/unit/bili23-client.test.ts tests/unit/download-contracts.test.ts`
  - Depends on: 2.1

## 3. 规格同步、验证与归档

- [x] 3.1 全量检查与规格同步、归档
  - Files: `.viberigor/specs/`, `.viberigor/changes/task-title-and-worker-timeout/`, `.viberigor/state/workflow-state.md`
  - Steps: `npm test` → `npm run lint` → `npm run typecheck` → `npm run make` → 同步规格 → 写 `verification.md`/`knowledge.md` → 归档
  - Verify: 全部命令通过，需求目录移入 archive
  - Depends on: 1.1, 2.1, 2.2
