# Spec Delta

## MODIFIED Requirements

### Requirement: Stage failures are visible, bounded, and retryable in session
The application MUST display stage name, error code, user message and retry action for `failed` and `needs_user` stages; MUST keep `running` only while a stage job executes in an external downloader or `utilityProcess` (the `result` stage validation runs as a pure in-process function and MUST NEVER set `running`); MUST refuse concurrent stage jobs with `STAGE_BUSY`; MUST allow retry when the target stage of environment/link/material/subtitle/package is `pending` (as chain start), `failed` or `needs_user` and all predecessor stages are `succeeded`, with the additional explicit regeneration allowance for `package` when it is `succeeded` (see `subtitle-evidence-package` specification for version rollback behavior), returning `STAGE_NOT_RETRYABLE` otherwise; MUST accept optional `options.subtitleLanguage` on `tasks:retry` for the `subtitle` stage and return `INVALID_SUBTITLE_LANGUAGE` for values outside `auto|zh|en|ja|ko`; MUST mark the stage `failed` with `WORKER_CRASHED` when the worker exits without returning a result or returns a stage mismatch; and on application start MUST normalize residual `running` stages to `failed` with `INTERRUPTED` without auto-resuming. The `STAGE_NOT_AVAILABLE` retry action MUST read "仅环境检查、解析、下载、字幕与任务包阶段可手动执行。".

#### Scenario: Failed stage shows cause and action
- **GIVEN** the material stage failed with a mapped code
- **WHEN** the task detail renders
- **THEN** it shows the stage name, error code, user message and retry action

#### Scenario: Result validation failure shows code and action without running
- **GIVEN** the user submits a result without a valid time anchor
- **WHEN** `results:validateAndComplete` rejects it with `NO_TIME_ANCHOR`
- **THEN** the `result` stage becomes `failed` with `NO_TIME_ANCHOR`, a user message and a retry action, no stage was `running`, and the user can correct the draft and validate again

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

#### Scenario: Retry after external login
- **GIVEN** the environment stage is `needs_user` with `CREDENTIALS_MISSING` and `cookie.json` now exists
- **WHEN** the user retries the environment stage
- **THEN** the environment stage runs again and continues the chain on success

#### Scenario: Retry blocked by unsuccessful predecessor
- **GIVEN** the link stage is `failed` and material is `pending`
- **WHEN** the user retries the material stage
- **THEN** the request returns `STAGE_NOT_RETRYABLE` and no job starts

#### Scenario: Chain continues after a recovered stage
- **GIVEN** the link stage is retried from `failed`
- **WHEN** it succeeds
- **THEN** the material stage starts automatically without another user action

#### Scenario: Worker crash fails the stage and frees the lane
- **GIVEN** the worker process exits without posting a result
- **WHEN** the exit is observed
- **THEN** the stage becomes `failed` with code `WORKER_CRASHED` and the next start or retry is accepted

#### Scenario: Residual running is normalized on start
- **GIVEN** a task whose material stage is `running` from a previous session
- **WHEN** the application starts
- **THEN** that stage becomes `failed` with code `INTERRUPTED` and no job is auto-started

### Requirement: Credentials and CLI output stay at the trust boundary
The application MUST NOT read, import, display or export Cookie or credential content, MUST NOT treat stderr output as evidence of success, and when a stage fails MUST limit embedded diagnostics to at most the last non-empty stderr line truncated to 200 characters with control characters removed and lines containing cookie or credential identifiers dropped.

#### Scenario: Credential file content is never read
- **WHEN** the environment, link or material stage runs
- **THEN** no file read targets the content of `cookie.json` or any credential file
- **AND** task records, logs and error messages contain no credential content

#### Scenario: Diagnostics are sanitized
- **GIVEN** a failed call whose stderr ends with a line containing a cookie identifier after a longer traceback
- **WHEN** the error message is composed
- **THEN** the embedded diagnostic is the last non-empty line that survives filtering, truncated to 200 characters with control characters removed

#### Scenario: Success is judged by exit code and artifacts only
- **GIVEN** a successful download whose stderr contains warnings
- **WHEN** the stage finishes with exit 0 and verified artifacts
- **THEN** the stage becomes `succeeded` regardless of stderr content
