# Verification

## 任务验证

| 任务 | 命令与结果 | 日期 |
|---|---|---|
| 1.1 恢复错误码表与 `TaskArtifact.lifecycle` 扩展 | `npx vitest run tests/unit/recovery-contracts.test.ts`：2/2 通过（先失败后通过）；`npm run typecheck` 退 0 | 2026-12-24 |
| 1.2 任务锁模块 `task-lock.ts` | `npx vitest run tests/unit/task-lock.test.ts`：13/13 通过（先失败后通过）；`npm run typecheck` 退 0 | 2026-12-24 |
| 1.3 编排：`initialize` 无主锁归一化、取锁/释放、`cancelStage` 与 `deleteVideo` | `npx vitest run tests/integration/task-recovery-flow.test.ts`：13/13 通过（先失败 7 项后通过）；`npx vitest run tests/integration/task-orchestration.test.ts tests/integration/subtitle-package-flow.test.ts tests/integration/result-validation-flow.test.ts`：48/48 通过（为旧 fake 补齐真实产物与哈希以符合 D6 前驱校验）；`npm run typecheck` 退 0；改动文件 `npx eslint` 退 0；全量 `npm test -- --maxWorkers=4` 306/306 通过（278 基线 + 28 新测试） | 2026-12-24 |
| 1.4 `RootUnavailableError` 与 IPC 根目录守卫、`tasks:cancelStage`/`tasks:deleteVideo` | `npx vitest run tests/integration/task-store.test.ts tests/integration/ipc-security.test.ts`：23/23 通过（先失败 5 项后通过）；`npm run typecheck` 退 0；改动文件 `npx eslint` 退 0；全量 `npm test -- --maxWorkers=4` 311/311 通过 | 2026-12-24 |
| 1.5 前驱产物 SHA-256 校验复用（`ARTIFACTS_INVALID`） | `npx vitest run tests/integration/task-recovery-flow.test.ts`：17/17 通过（新增 4 例覆盖尺寸不符、仅重置失效链、`deleted` 视频跳过校验与失效后保持 `deleted`）；`npx vitest run tests/integration/result-validation-flow.test.ts tests/integration/task-orchestration.test.ts tests/integration/subtitle-package-flow.test.ts`：48/48 通过；`npm run typecheck` 退 0；改动文件 `npx eslint` 退 0；全量 `npm test -- --maxWorkers=4` 315/315 通过 | 2026-12-24 |
| 2.1 preload 白名单与 `tasks:cancelStage`/`tasks:deleteVideo` 通道 | `npx vitest run tests/integration/ipc-security.test.ts`：14/14 通过（先失败 2 项后通过）；`npm run typecheck` 退 0；改动文件 `npx eslint` 退 0 | 2026-12-24 |
| 2.2 渲染器时间线、取消/删除按钮与根目录恢复态 | `npx vitest run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts`：35/35 通过（新增 9 例）；`npm run typecheck` 退 0；改动文件 `npx eslint --fix` 退 0 | 2026-12-24 |
