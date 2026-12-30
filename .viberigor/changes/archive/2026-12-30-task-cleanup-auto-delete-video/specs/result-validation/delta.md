# result-validation Delta Spec

## Change Summary

1. 结果校验按钮统一文案为「任务完成」（未校验、校验失败、已校验状态均显示）
2. 校验失败时在按钮旁醒目显示错误码与说明
3. 校验成功后显示完成状态（最终笔记路径与校验摘要）
4. 自动删除视频（开关开启时）在同一 lane 内、同一次 `updateTask` 前合入完成态
5. 保留草稿、轮询与重新校验能力

## Modified Requirements

### Requirement: Result panel button label and feedback (modified)

**Original**: Result panel shows "校验并完成" when not validated, "重新校验" when validated. Errors shown in separate `result-error-code`/`result-error-message`/`result-retry-action` nodes below actions, and global `errorRegion` for IPC failures.

**Changed to**: Result panel button **always shows "任务完成"**. Click invokes `results:validateAndComplete(taskId, markdown)` in all states (re-validation on validated tasks). **Feedback rendered adjacent to buttons**:
- **Validated state**: Success feedback container (`role="status"`, `result-feedback-success`) with "任务已完成", preserving `result-final-note` (最终笔记路径) and `result-validation` (校验摘要) inside. Button remains "任务完成".
- **Invalid/awaiting_result state**: Error feedback container (`role="alert"`, `result-feedback-error`) with `result-error-code`, `result-error-message`, `result-retry-action` moved from original location. Original `result-status` text retained.
- **IPC failure** (save/validate returns `ok:false` or throws): Per-task feedback recorded in module-level `Map<taskId, {code, message}>`; renders `result-feedback-error` with `result-feedback-code`/`result-feedback-message` adjacent to buttons; global `errorRegion` also updated for compatibility (`ROOT_UNAVAILABLE` recovery). Draft preserved.

### Requirement: Automatic video deletion on validation success (new)

When `settings.autoDeleteVideo = true` and `results:validateAndComplete` validation passes:
- **Before the `updateTask` that persists completed state**, within the same lane:
  1. Read setting via injected `loadSettings()` (failure → treated as disabled)
  2. If enabled: resolve current attempt video path (same validation as `deleteVideo`: string, starts with `source/<currentDir>/`, no `..`, inside task dir)
  3. If path valid: delete file (`fs.rm(absolute, {force:true})`)
  4. On file delete success: set `task.paths.video = null`, mark matching `current` video artifact `lifecycle = 'deleted'`, update `task.updatedAt`
  5. On file delete failure (permission, missing): skip, retain video and `paths.video`
  6. Proceed to `updateTask(task)` with modified `task` (or unmodified if skipped)
- If `updateTask` succeeds: returned `task` reflects `paths.video=null` and `deleted` artifact
- If `updateTask` fails: rollback via `restoreFiles` (does NOT restore deleted video file), returns `RESULT_WRITE_FAILED`, validation not marked successful
- Automatic deletion only triggers on `results:validateAndComplete` success; not on `saveUserResult`, validation failure, package invalidation, or history loads

## Modified Scenarios

### Scenario: Button label unified (modified)

- **GIVEN** Task detail with result panel rendered
- **WHEN** `result.status` is `null`/`awaiting_result`/`invalid`/`validated`
- **THEN** Button `result-validate` textContent is "任务完成" in all cases

### Scenario: Validation success shows completion status (modified)

- **GIVEN** Validation passes, `result.status='validated'`
- **WHEN** Result panel renders
- **THEN** Success feedback container shown with:
  - `result-complete-status`: "任务已完成"
  - `result-final-note`: "最终笔记：<path>"
  - `result-validation`: "校验通过：版本 N / 锚点 M"
  - Button remains "任务完成", textarea editable
  - Per-task IPC failure feedback cleared

### Scenario: Validation failure shows prominent error near button (modified)

- **GIVEN** Validation fails, `result.status='invalid'`, `result` stage has error code/message/retryAction
- **WHEN** Result panel renders
- **THEN** Error feedback container (`result-feedback-error`, `role="alert"`) adjacent to buttons containing:
  - `result-error-code`: error code
  - `result-error-message`: error message
  - `result-retry-action`: retry action text
  - Original `result-status` "结果校验未通过。" retained in result area
  - Draft preserved in textarea

### Scenario: IPC failure shows error near button (new)

- **GIVEN** User clicks "任务完成", `validateAndComplete` returns `{ok:false, code: 'PACKAGE_VERIFY_FAILED', message: '...'}`
- **WHEN** Promise resolves
- **THEN** `resultFeedback.set(taskId, {code, message})`, `rerenderCurrentDetail(taskId)` triggers re-render
  - Error feedback container (`result-feedback-error`, `role="alert"`) adjacent to buttons with `result-feedback-code`/`result-feedback-message`
  - Global `errorRegion` also shows `${code}: ${message}` with `ROOT_UNAVAILABLE` recovery
  - Draft preserved in textarea
  - On next validation attempt (same task), feedback cleared

### Scenario: Automatic deletion on validation success (new)

- **GIVEN** `settings.autoDeleteVideo = true`, task with `material=succeeded`, `package=succeeded`, `paths.video` valid
- **WHEN** `results:validateAndComplete` called, validation passes
- **THEN**
  - Final note written, stages updated to succeeded
  - Before `updateTask`: auto-delete logic runs, deletes current attempt video file
  - `task.paths.video = null`, current video artifact `deleted`
  - Single `updateTask` persists completed state with deletion
  - Returned `task` has `paths.video=null` and `deleted` artifact
  - UI shows completion status with video deleted

### Scenario: Automatic deletion skipped when disabled (new)

- **GIVEN** `settings.autoDeleteVideo = false` (default)
- **WHEN** `results:validateAndComplete` succeeds
- **THEN** No deletion attempted, video retained, `paths.video` unchanged, artifact remains `current`

### Scenario: Automatic deletion skipped when video already deleted (new)

- **GIVEN** `settings.autoDeleteVideo = true`, task with `paths.video = null`
- **WHEN** `results:validateAndComplete` succeeds
- **THEN** No deletion attempted, completion succeeds

### Scenario: Automatic deletion failure does not fail validation (new)

- **GIVEN** `settings.autoDeleteVideo = true`, video file locked/permission denied
- **WHEN** `results:validateAndComplete` succeeds
- **THEN** File delete fails, video retained, `paths.video` unchanged, completion succeeds, returned `task` has original `paths.video`

### Scenario: Re-validation on validated task (unchanged behavior, new label)

- **GIVEN** Task already `validated`, user clicks "任务完成" again
- **WHEN** `results:validateAndComplete` called with current textarea content
- **THEN** Full validation runs again, previous final note archived, new final note written, same success/error feedback logic applies

### Scenario: Draft preservation across re-renders (unchanged)

- **GIVEN** User typing in result textarea, polling triggers re-render
- **WHEN** `renderDetail` called for same task
- **THEN** Textarea value preserved via `resultEditor`/`resultEditorTaskId` module-level variables

## Unchanged Behavior

- `results:saveUserResult` draft saving behavior
- `results:validateAndComplete` validation logic (package integrity, anchor verification, evidence matching)
- `RESULT_WRITE_FAILED` rollback semantics (restores draft, archives final note)
- `PACKAGE_NOT_READY`, `STAGE_BUSY`, `INVALID_RESULT`, `RESULT_TOO_LARGE`, `NO_TIME_ANCHOR`, `PACKAGE_VERIFY_FAILED`, `PACKAGE_ARCHIVE_FAILED` error codes
- Global `errorRegion` for `ROOT_UNAVAILABLE` recovery entry
- Polling behavior and draft retention
- `resultEditor`/`resultEditorTaskId` module-level persistence