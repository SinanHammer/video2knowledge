# Verification

## 任务验证

| 任务 | 命令与结果 | 日期 |
|---|---|---|
| 1.1 恢复错误码表与 `TaskArtifact.lifecycle` 扩展 | `npx vitest run tests/unit/recovery-contracts.test.ts`：2/2 通过（先失败后通过）；`npm run typecheck` 退 0 | 2026-12-24 |
| 1.2 任务锁模块 `task-lock.ts` | `npx vitest run tests/unit/task-lock.test.ts`：13/13 通过（先失败后通过）；`npm run typecheck` 退 0 | 2026-12-24 |
