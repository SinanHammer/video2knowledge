# Spec Delta

## MODIFIED Requirements

### Requirement: Stage failures are visible, bounded, and retryable in session
The application MUST display stage name, error code, user message and retry action for `failed` and `needs_user` stages; MUST keep `running` only while the stage job executes; MUST refuse concurrent stage jobs with `STAGE_BUSY`; MUST allow retry when the target stage of environment/link/material/subtitle/package is `pending` (as chain start), `failed` or `needs_user` and all predecessor stages are `succeeded`, with the additional explicit regeneration allowance for `package` when it is `succeeded` (see `subtitle-evidence-package` specification for version rollback behavior), returning `STAGE_NOT_RETRYABLE` otherwise; MUST accept optional `options.subtitleLanguage` on `tasks:retry` for the `subtitle` stage and return `INVALID_SUBTITLE_LANGUAGE` for values outside `auto|zh|en|ja|ko`; MUST mark the stage `failed` with `WORKER_CRASHED` when the worker exits without returning a result or returns a stage mismatch; and on application start MUST normalize residual `running` stages to `failed` with `INTERRUPTED` without auto-resuming. The `STAGE_NOT_AVAILABLE` retry action MUST read "仅环境检查、解析、下载、字幕与任务包阶段可手动执行。".

#### Scenario: Retry channel responses and UI presentation
- **GIVEN** the renderer calls `tasks:retry(taskId, stageName)` or `tasks:retry(taskId, stageName, options)`
- **WHEN** the task ID is invalid, the stage is outside environment/link/material/subtitle/package, the stage cannot be retried, or `options.subtitleLanguage` is invalid
- **THEN** the handler returns `{ ok: false, code, message }` with `INVALID_TASK_ID`, `STAGE_NOT_AVAILABLE`, `STAGE_NOT_RETRYABLE` or `INVALID_SUBTITLE_LANGUAGE`
- **AND** a successful start returns `{ ok: true, task }`
- **AND** the task detail renders Chinese stage status labels for all five chain stages, an error region for `STAGE_BUSY` and other failures, a start/retry button only when predecessors have succeeded, and the stage `startedAt` while running

#### Scenario: Chain continues into subtitle and package
- **GIVEN** the link stage is retried from `failed`
- **WHEN** it succeeds
- **THEN** material starts automatically, followed by subtitle and package while each succeeds

#### Scenario: Regeneration of a succeeded package
- **GIVEN** the package stage is `succeeded`
- **WHEN** the user explicitly retries the package stage
- **THEN** the package stage runs again and applies its version-rollback or idempotency rules instead of returning the cached state

#### Scenario: Concurrent jobs are refused
- **GIVEN** a stage job is executing
- **WHEN** another start or retry request arrives
- **THEN** it returns `STAGE_BUSY` and no second job starts
