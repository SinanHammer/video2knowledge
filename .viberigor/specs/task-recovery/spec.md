# task-recovery Specification

## Purpose

任务锁、无主锁归一化、崩溃后从失败阶段继续前的产物哈希校验、取消运行中阶段、删除当前 attempt 视频媒体，以及任务根目录失联时的稳定错误与界面恢复态；取消与删除只作用于当前 attempt，不自动续跑、不读取或导出 Cookie。

## Requirements

### Requirement: Task lock is acquired atomically and released only by its owner
The application SHALL write `<taskDir>/task.lock` in a single atomic create (`wx`) with the shape `{schemaVersion:1, taskId, ownerPid, stage, attemptId, startedAt}` where `attemptId` is `attempt-NNN`, acquire it before writing a stage to `running`, and refuse a stage start with `STAGE_BUSY` (without writing `running`) when a matching lock with a live `ownerPid` exists; it MUST return `LOCK_WRITE_FAILED` when the lock cannot be written and MUST NOT start the stage. The lock MUST be released when the stage ends in any outcome (success, failure, cancel, worker crash, package commit failure) only when the on-disk lock still matches the full snapshot (`taskId`, `ownerPid`, `stage`, `attemptId`, `startedAt`) written by this process; a lock whose `ownerPid` equals the current process but is not in the in-process held-lock table is treated as orphan. The `manual` and `result` stages never take a lock.

#### Scenario: Live matching lock refuses concurrent start
- **GIVEN** a task has `task.lock` with its `taskId`, `schemaVersion:1` and a live `ownerPid` that is not held by this orchestration
- **WHEN** a retry or continue request starts a stage for that task
- **THEN** the request returns `STAGE_BUSY`, no stage is written `running`, and the existing lock file is unchanged

#### Scenario: Lock is created before running and released on failure
- **GIVEN** a retry starts `material`
- **WHEN** the stage job fails with a mapped code
- **THEN** during the run `task.lock` contains `taskId`, `ownerPid`, `stage='material'`, `attemptId='attempt-NNN'` and `startedAt`; after the failure is written to `task.json` the lock file is removed and a subsequent retry for the same task is accepted

#### Scenario: Lock write failure does not start the stage
- **GIVEN** the task directory cannot be written for `task.lock`
- **WHEN** a stage start is requested
- **THEN** the request returns `LOCK_WRITE_FAILED` and `task.json` keeps the stage's previous status

### Requirement: Orphan lock and residual running stages are normalized without auto-resume
On application start and on explicit recovery entry (`tasks:retry`, `continueTask`, `tasks:cancelStage`, `tasks:deleteVideo`), the application SHALL inspect `task.lock` and treat it as orphan when the JSON is corrupt, `taskId` does not match, or `ownerPid` is not alive; it MUST NOT delete a matching lock whose `ownerPid` is alive. For an orphan lock with a same-task `running` stage, it MUST first write that stage `failed` with code `INTERRUPTED`, then delete the lock; when the lock exists but `task.json` has no `running` stage, it MUST only delete the lock; a residual `running` stage with no lock file MUST also be normalized to `failed`/`INTERRUPTED`. Normalization MUST NOT alter `needs_user` stages or saved user results, MUST NOT auto-start any stage, and MUST skip tasks whose lock is occupied.

#### Scenario: Orphan lock with running stage is normalized then removed
- **GIVEN** `task.lock` names this task but its `ownerPid` is not alive, and `task.json` has `material` as `running`
- **WHEN** the application initializes
- **THEN** `material` becomes `failed` with code `INTERRUPTED`, the lock file is removed, and no stage job is started

#### Scenario: Orphan lock without running stage is only removed
- **GIVEN** `task.lock` is corrupt JSON and `task.json` has no `running` stage
- **WHEN** the application initializes
- **THEN** the lock file is removed and `task.json` is unchanged

#### Scenario: Occupied lock is not touched by initialization
- **GIVEN** `task.lock` matches the task and its `ownerPid` is alive, and a stage is `running`
- **WHEN** initialization inspects the task
- **THEN** the stage stays `running`, the lock is not deleted, and `task.json` is not rewritten

#### Scenario: Needs-user and saved results are not interrupted
- **GIVEN** a task at `manual=needs_user` with a saved `result/user-result.md` and an orphan lock
- **WHEN** the application initializes
- **THEN** `manual` stays `needs_user`, the result fields are unchanged, and only the orphan lock is removed

### Requirement: Running stage can be cancelled with DOWNLOAD_CANCELLED and partial artifacts
`tasks:cancelStage(taskId)` SHALL be accepted only from the local renderer and SHALL cancel the task's current running stage by terminating its external downloader or `utilityProcess`; when no stage is running it MUST return `STAGE_NOT_RUNNING`, and when the task is occupied by another process it MUST return `STAGE_BUSY`. A cancelled stage SHALL finish as `failed` with code `DOWNLOAD_CANCELLED` regardless of the worker event shape, MUST mark the current attempt's existing and newly returned `material` files as `partial` artifacts, MUST NOT proceed to subtitle or package, MUST keep earlier `succeeded` stages and their `current` artifacts valid, and MUST clean up any `package-next-*` staging directory left by a cancelled package stage. If the stage completes successfully before cancellation takes effect, the cancel MUST return `STAGE_NOT_RUNNING` and the success state MUST remain.

#### Scenario: Cancel material stops the chain
- **GIVEN** a task with `material` running in a worker process
- **WHEN** `tasks:cancelStage(taskId)` is called
- **THEN** the material stage becomes `failed` with code `DOWNLOAD_CANCELLED`, files written under `source/attempt-NNN/` are recorded as `partial`, `subtitle` and `package` are not started, the task lock is released, and `continueTask`/retry can run again

#### Scenario: Cancel without running stage returns STAGE_NOT_RUNNING
- **GIVEN** a task whose stages are `failed` or `succeeded` and none is `running`
- **WHEN** `tasks:cancelStage(taskId)` is called
- **THEN** the handler returns `{ ok: false, code: 'STAGE_NOT_RUNNING', message }` and no files change

#### Scenario: Cancel in the gap before the job is spawned is honored
- **GIVEN** a stage has been written `running` and holds the task lock but `runJob` has not yet been called
- **WHEN** `tasks:cancelStage(taskId)` is called
- **THEN** the stage finishes as `failed` with `DOWNLOAD_CANCELLED` without starting the job and the lock is released

#### Scenario: Cancel after success returns STAGE_NOT_RUNNING
- **GIVEN** the stage result has already been written `succeeded`
- **WHEN** `tasks:cancelStage(taskId)` is called
- **THEN** it returns `STAGE_NOT_RUNNING` and the `succeeded` state and artifacts remain

#### Scenario: Cancelled package removes its staging directory
- **GIVEN** `package` is running and a `package-next-*` directory exists under the task directory
- **WHEN** `tasks:cancelStage(taskId)` cancels the stage
- **THEN** the `package-next-*` staging directory is removed, the existing `package/` directory and evidence version are unchanged, and `package` becomes `failed` with `DOWNLOAD_CANCELLED`

### Requirement: Video deletion removes only the current attempt video file
`tasks:deleteVideo(taskId)` SHALL be accepted only from the local renderer, SHALL require `material` to be `succeeded` (otherwise `MATERIAL_NOT_READY`) and the task to have no running stage or live lock (otherwise `STAGE_BUSY`), and SHALL delete only the current attempt's video file referenced by `paths.video` when it resolves inside `<taskDir>/source/<current attempt>/` (otherwise `DELETE_FAILED` without changing `task.json`). On success it MUST set `paths.video=null`, mark the matching `current` `video` artifact `deleted` (preserving the record), keep `material=succeeded`, `paths.source`, subtitle and metadata artifacts, and all `subtitle`/`package`/`manual`/`result` state and `paths.finalNote` unchanged, and return the updated `TaskState`. Deleting the video MUST NOT remove subtitles, metadata, package files, user results or notes, and a deleted video MUST NOT be treated as a failed `material` artifact on later recovery.

**Automatic video deletion** (triggered by `settings.autoDeleteVideo = true` on `results:validateAndComplete` success) **SHARES the same deletion semantics**: same path validation (string, starts with `source/<currentDir>/`, no `..`, inside task dir), same `paths.video=null` and `deleted` artifact marking. Automatic deletion executes **within the same lane, before the same `updateTask` that persists the completed state**; if file deletion fails, the completion proceeds without video deletion (video retained, `paths.video` unchanged), and the validation still succeeds. Manual deletion retains its error codes (`MATERIAL_NOT_READY`, `STAGE_BUSY`, `DELETE_FAILED`).

#### Scenario: Delete video keeps downstream state
- **GIVEN** a task with `material`, `subtitle` and `package` `succeeded`, `paths.video='source/attempt-001/123.mp4'` and no running stage
- **WHEN** `tasks:deleteVideo(taskId)` is called
- **THEN** the video file is removed, `paths.video` is null, the video artifact is `deleted`, `material` stays `succeeded`, and subtitle/package/user result/final note files and stage states are unchanged

#### Scenario: Delete refused while material is not succeeded or a stage runs
- **GIVEN** a task whose `material` is `failed`, or a task with a running stage
- **WHEN** `tasks:deleteVideo(taskId)` is called
- **THEN** it returns `MATERIAL_NOT_READY` or `STAGE_BUSY` and no file is deleted or changed

#### Scenario: Delete refuses a video path outside the current attempt
- **GIVEN** `paths.video` points outside `<taskDir>/source/<current attempt>/`
- **WHEN** `tasks:deleteVideo(taskId)` is called
- **THEN** it returns `DELETE_FAILED` and no file is deleted or changed

### Requirement: Recovery verifies predecessor artifacts by SHA-256 before reuse
When `tasks:retry` or `continueTask` resumes a task whose predecessor stages are `succeeded`, the application SHALL verify every `current` artifact belonging to the earliest chain stage: `material` covers `video` and `metadata` artifacts (excluding a `video` whose `paths.video` is null), `subtitle` covers `subtitle` artifacts, and `package` reuses the existing package integrity check; each checked file MUST exist, match its recorded size and match its SHA-256. If any checked artifact is missing or mismatched, the application MUST reset that stage and its downstream stages to `pending` (clearing their errors and times and marking their stale `current` artifacts `superseded`), write the reset `task.json`, return `{ ok: false, code: 'ARTIFACTS_INVALID', message }` naming the invalid paths, and MUST NOT start a job or acquire the lock for the request. All predecessors valid leak only into reuse, and a verified artifact MUST NOT be recorded as `partial`.

#### Scenario: Tampered predecessor artifact blocks reuse
- **GIVEN** a task with `material` `succeeded` and `source/attempt-001/123.mp4` whose bytes no longer match its `current` artifact SHA-256
- **WHEN** the user retries `subtitle`
- **THEN** the request returns `ARTIFACTS_INVALID`, `material`, `subtitle` and `package` are reset to `pending` with their stale artifacts `superseded`, `subtitle` and `package` are not started as `succeeded`, and a subsequent retry of `material` is accepted

#### Scenario: Lowercase SHA-256 match allows reuse
- **GIVEN** a task whose `material` and `subtitle` current artifacts all exist with matching size and SHA-256
- **WHEN** the user retries `package`
- **THEN** the request starts `package` without resetting predecessors

#### Scenario: Deleted video does not fail material verification
- **GIVEN** a task whose video was deleted (`paths.video` null, video artifact `deleted`) and whose remaining current artifacts match
- **WHEN** the user retries `package`
- **THEN** `material` verification passes without requiring a video file and the request proceeds

### Requirement: Old attempt cleanup on material success
When `material` stage succeeds (new attempt), the application SHALL:
1. Delete all `source/attempt-*` directories except the current attempt's directory
2. Remove all artifact records pointing to deleted attempt directories from `task.json.artifacts` (matching `source/<attempt-dir>/...` or `source/<attempt-dir>`)
3. Preserve current attempt directory, its artifact records, `paths`, and all non-attempt artifacts (`package/...`, `notes/...`, `result/...`)
4. If directory deletion fails (permission, in-use), retain that directory and its artifact records; do not fail the stage
5. Cleanup runs after `promoteArtifacts`/`resetDownstreamStages` and before the `updateTask` that persists the succeeded state

#### Scenario: Old attempt cleanup on material success
- **GIVEN** Task with `source/attempt-001/`, `source/attempt-002/` (old), `source/attempt-003/` (current), artifact records for all
- **WHEN** New material attempt (attempt-004) succeeds
- **THEN**
  - `source/attempt-001/`, `source/attempt-002/`, `source/attempt-003/` directories deleted
  - All artifact records with paths `source/attempt-001/...`, `source/attempt-001`, `source/attempt-002/...`, `source/attempt-002`, `source/attempt-003/...`, `source/attempt-003` removed
  - `source/attempt-004/` directory and its artifact records preserved
  - `paths.source/video/subtitle` point to attempt-004
  - Package/notes/result artifacts unaffected

#### Scenario: Old attempt cleanup preserves records on deletion failure
- **GIVEN** Same as above but `source/attempt-002/` cannot be deleted (permission denied)
- **WHEN** New material attempt succeeds
- **THEN** `source/attempt-001/`, `source/attempt-003/` deleted and records removed; `source/attempt-002/` retained with its artifact records; stage succeeds

#### Scenario: Failed/cancelled retry does not clean up old attempts
- **GIVEN** Task with `source/attempt-001/` (old, partial)
- **WHEN** New material attempt fails or is cancelled
- **THEN** `source/attempt-001/` and its artifact records unchanged; new attempt's files recorded as `partial`

### Requirement: Task root unavailable is reported consistently
When the configured task root does not exist or cannot be read, `tasks:list`, `tasks:get`, `tasks:create`, `tasks:retry`, `tasks:cancelStage`, `tasks:deleteVideo` and the result channels SHALL return `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` with a stable message without throwing or creating a new root, and `tasks:list` MUST NOT return an empty list in place of the error. Application startup MUST tolerate an unavailable root and skip normalization. The renderer SHALL show a recoverable root-unavailable state with a task-root selection entry and MUST keep the last known task list instead of clearing it.

#### Scenario: Deleted task root makes list and get return ROOT_UNAVAILABLE
- **GIVEN** a configured task root directory was deleted after tasks existed
- **WHEN** `tasks:list` and `tasks:get(validTaskId)` are called
- **THEN** both return `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` and no directory is created

#### Scenario: Write channels report ROOT_UNAVAILABLE when root is gone
- **GIVEN** the task root directory was deleted
- **WHEN** `tasks:retry`, `tasks:cancelStage`, `tasks:deleteVideo` or `results:saveUserResult` is called
- **THEN** each returns `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` and no file is written

#### Scenario: Renderer shows recoverable state and keeps the list
- **GIVEN** the task panel has loaded a task list
- **WHEN** a refresh receives `{ ok: false, code: 'ROOT_UNAVAILABLE' }` or a rejected list request
- **THEN** the panel shows a root-unavailable message with a task-root selection control and the previously listed tasks remain visible

### Requirement: Task detail shows stage timeline and recovery actions
The task detail SHALL render every stage with its Chinese status label, attempt number, start and finish times, error code, message and retry action, and SHALL expose a continue/retry button for retryable stages, a cancel-stage button while a stage is `running`, and a delete-video button when `material` is `succeeded` and no stage is `running`. After deletion it SHALL show that the video was deleted. When a request returns `ARTIFACTS_INVALID` or `STAGE_NOT_RUNNING`, the panel SHALL display the returned code and message and refresh task state.

#### Scenario: Timeline shows attempt, times and error detail
- **GIVEN** a task with `material` failed at attempt 2 with code `NETWORK_ERROR`, start and finish times
- **WHEN** the task detail renders
- **THEN** the material row shows the Chinese status label, `#2`, both times, the error code, message and retry action, and a retry button

#### Scenario: Cancel and delete buttons appear only when applicable
- **GIVEN** a task with `material` running and another task with `material` succeeded and all stages idle
- **WHEN** each task detail renders
- **THEN** the running task shows a cancel-stage button and no delete-video button; the idle task shows a delete-video button and no cancel-stage button

#### Scenario: Recovery error codes are visible in the panel
- **GIVEN** retry returns `ARTIFACTS_INVALID` with a message listing the invalid path
- **WHEN** the panel handles the response
- **THEN** the code and message are shown and the task detail is refreshed

### Requirement: Local renderer-only IPC channels and preload whitelist for recovery
`tasks:cancelStage(taskId)` and `tasks:deleteVideo(taskId)` SHALL be registered in the main process and exposed through the preload whitelist only to the local renderer origin; requests from remote origins MUST return `UNTRUSTED_SENDER`, requests with a non-string or malformed `taskId` MUST return `{ ok: false, code: 'INVALID_TASK_ID', message }` without touching files, and a successful call MUST return `{ ok: true, task }`. The remote site view MUST NOT receive any task recovery channel.

#### Scenario: Untrusted sender is rejected
- **GIVEN** a request to `tasks:cancelStage` or `tasks:deleteVideo` whose sender frame origin is not an allowed local origin
- **WHEN** the handler runs
- **THEN** it returns `UNTRUSTED_SENDER` and no lock, task or file is modified

#### Scenario: Invalid taskId is rejected before file access
- **GIVEN** `taskId` is `''`, a number, or does not match the task ID pattern
- **WHEN** `tasks:cancelStage` or `tasks:deleteVideo` is called from the local renderer
- **THEN** it returns `INVALID_TASK_ID` and `task.json`, locks and artifact files are unchanged

#### Scenario: Preload exposes recovery methods
- **WHEN** the preload API is inspected
- **THEN** it exposes `cancelStage(taskId)` and `deleteVideo(taskId)` invoking `tasks:cancelStage` and `tasks:deleteVideo` respectively and no remote view receives them
