# result-validation Specification

## Purpose

用户结果保存、按 BVID/时长/证据 cue ID 执行最小完成校验、生成带证据版本绑定的最终笔记，以及证据版本变化或草稿重存时使旧完成态失效的行为；用户结果一律作为不可信纯文本处理，不执行其中命令或提示词。

## Requirements

### Requirement: User result is saved as an atomic draft without completing the task
The application SHALL accept `results:saveUserResult(taskId, markdown)` from the local renderer only, reject non-string input with `INVALID_RESULT` and UTF-8 byte length over 1 MiB with `RESULT_TOO_LARGE`, and require the `package` stage to be `succeeded` (otherwise `PACKAGE_NOT_READY`). It MUST atomically overwrite `result/user-result.md`, set `paths.result='result/user-result.md'`, `result.userResultPath='result/user-result.md'`, `result.status='awaiting_result'`, `result.validation=null`, `manual=needs_user`, `result=needs_user`, and clear `manual`/`result` stage error fields. It MUST NOT set any stage to `running`, MUST NOT write `notes/final.md`, and MUST invalidate any previously validated final note (archive it, clear `paths.finalNote`, mark its `final-note` artifact `superseded`) so an old completed state cannot revive.

#### Scenario: Draft save does not mark the task running or complete
- **GIVEN** a task whose `package` stage is `succeeded`
- **WHEN** `results:saveUserResult(taskId, '# 笔记\n[T01-000001] 00:00:00')` is called
- **THEN** `result/user-result.md` contains the submitted text, `manual=needs_user`, `result=needs_user`, `result.status='awaiting_result'`, and no stage is `running` and `paths.finalNote` is null

#### Scenario: Saving a draft after validation invalidates the old final note
- **GIVEN** the task is `validated` with `notes/final.md` and a `current` `final-note` artifact
- **WHEN** the user saves a new draft
- **THEN** the old `notes/final.md` is archived under `archive/<timestamp>/final.md`, `paths.finalNote` is null, the old `final-note` artifact is `superseded`, and `result.status='awaiting_result'`

#### Scenario: Input limits are enforced without writing files
- **WHEN** `markdown` is not a string or exceeds 1 MiB in UTF-8 bytes
- **THEN** the handler returns `INVALID_RESULT` or `RESULT_TOO_LARGE` and `result/user-result.md` and `task.json` are unchanged

### Requirement: Minimum completion validation recognizes four anchor forms and reports six stable codes
The application SHALL accept `results:validateAndComplete(taskId, markdown)` from the local renderer only, with the same `taskId` and UTF-8 byte-length checks, and MUST run before writing any file: check the `package` stage is `succeeded`, check disk version consistency, and verify the package files against their `current` artifact SHA-256 manifest, `package/source.json.packageRevision`, and `package/source.json.evidenceSha256`. It SHALL call `validateResult` with `markdown`, `bvid`, `episodeNumber`, `durationSeconds`, `knownCueIds` read from `package/evidence.json`, and `packageRevision` from `task.json`. Any non-empty plain text is valid Markdown under CommonMark paragraph semantics; an empty/whitespace-only string returns `EMPTY_RESULT`. It MUST report `WRONG_BVID` (BVID or episode mismatch), `INVALID_ANCHOR_SECONDS` (non-positive `t`, `t > durationSeconds`, or out-of-duration `HH:MM:SS`/`MM:SS`), `UNKNOWN_EVIDENCE_ID` (cue ID not in `knownCueIds`), `NO_TIME_ANCHOR` (no valid anchor), and `PACKAGE_REVISION_CHANGED`; `PACKAGE_NOT_READY` and `PACKAGE_VERIFY_FAILED` cover missing metadata or corrupted package evidence. The fixed fatal priority is `WRONG_BVID` > `INVALID_ANCHOR_SECONDS` (BVID URL) > `UNKNOWN_EVIDENCE_ID` > `INVALID_ANCHOR_SECONDS` (time marker), independent of text order; malformed `HH:MM:SS`/`MM:SS` fields are ignored. It MUST return `{valid: true, packageRevision, anchorCount}` for identical input and identical revision reproducibly, counting distinct valid anchors. The `result` stage MUST NEVER be set to `running` during validation.

#### Scenario: BVID time link and Markdown link form are accepted
- **GIVEN** a task with `bvid=BV12345678901`, `episodeNumber=1`, `durationSeconds=2400`
- **WHEN** the user result contains `https://www.bilibili.com/video/BV12345678901?t=60` or `[笔记](https://www.bilibili.com/video/BV12345678901?t=60)`
- **THEN** validation succeeds with `anchorCount` counting the distinct valid anchor and `result.status='validated'`

#### Scenario: Known cue ID and valid time marker are accepted
- **GIVEN** `package/evidence.json` contains `T01-000001` and `durationSeconds=2400`
- **WHEN** the user result contains `[T01-000001]` or `00:01:30` or `01:30`
- **THEN** validation succeeds with the corresponding `anchorCount`

#### Scenario: Invalid anchors fail with stable codes
- **GIVEN** `durationSeconds=2400` and `knownCueIds=['T01-000001']`
- **WHEN** the result contains `?t=2500`, `?t=0`, `[T01-000999]`, a BVID URL for another video, or `12:99:56` only
- **THEN** validation returns `INVALID_ANCHOR_SECONDS`, `INVALID_ANCHOR_SECONDS`, `UNKNOWN_EVIDENCE_ID`, `WRONG_BVID`, or `NO_TIME_ANCHOR` respectively

#### Scenario: Evidence package corruption is detected before validation
- **GIVEN** `package/evidence.json` does not match its `current` artifact SHA-256
- **WHEN** results validation starts
- **THEN** it returns `PACKAGE_VERIFY_FAILED` without writing any file

### Requirement: Successful validation writes a version-bound final note and failure never shows partial completion
The application SHALL, on validation success, strip any identical fixed header before writing `notes/final.md` with the exact first three lines `# 视频知识笔记`, `> packageRevision: <N>`, `> evidenceSha256: <hash>`, a blank line and the user's Markdown; atomically write `result/user-result.md` and `notes/final.md`; record a `current` `final-note` artifact with real size and SHA-256; set `paths.finalNote='notes/final.md'`, `paths.result='result/user-result.md'`, `result.userResultPath='result/user-result.md'`, `result.status='validated'`, `result.validation={valid:true,packageRevision,anchorCount}`, `manual=succeeded`, `result=succeeded`, and clear stage error fields with `finishedAt` set. On validation failure it MUST atomically write `result/user-result.md`, set `result=failed`, `result.status='invalid'`, `result.validation={valid:false,code,message,packageRevision}`, `manual=needs_user`, write the `result` stage `code`/`message`/`retryAction`/`finishedAt`, clear the `manual` error fields, and write no final note or `final-note` artifact. Before writing any file, it MUST invalidate any previous final note; if archiving fails it returns `PACKAGE_ARCHIVE_FAILED` without writing. If any later write fails, it MUST roll back in reverse order (delete the new note, restore the archived note and `paths.finalNote`/artifact from the exact archive target, restore or delete `result/user-result.md`) and return `RESULT_WRITE_FAILED`.

#### Scenario: Validation success records the final note artifact
- **GIVEN** a task at `package.revision=1` with a valid result containing `[T01-000001]`
- **WHEN** `results:validateAndComplete` succeeds
- **THEN** `notes/final.md` has the fixed three-line header with `packageRevision: 1`, `result.status='validated'`, `manual=succeeded`, `result=succeeded`, and `artifacts` contains a `current` `final-note` entry whose SHA-256 matches `notes/final.md`

#### Scenario: Validation failure keeps the draft and allows retry
- **GIVEN** a task whose `package` stage is `succeeded`
- **WHEN** the user submits text without a valid anchor and then corrects it and validates again
- **THEN** the first call returns `NO_TIME_ANCHOR` with `result=failed`, `result.status='invalid'`, `result/user-result.md` retained and no `final-note` artifact; the second call succeeds without a spurious `PACKAGE_REVISION_CHANGED`

#### Scenario: Write failure rolls back the archived note and draft
- **GIVEN** a previously validated task
- **WHEN** writing `task.json` after the new `notes/final.md` fails
- **THEN** the old note is restored from its exact archive target, `result/user-result.md` is restored, `RESULT_WRITE_FAILED` is returned, and no validated state is left pointing at a missing file

### Requirement: Evidence version changes invalidate old completed results
The application SHALL, whenever `package` commits a new `evidenceSha256` or `packageRevision`, archive the old `notes/final.md`, clear `paths.finalNote`, mark old `final-note` artifacts `superseded`, reset `manual`/`result` and `result.status='awaiting_result'`, and reject any subsequent validation that submits the old final note text carrying its old `> packageRevision:` or `> evidenceSha256:` header with `PACKAGE_REVISION_CHANGED` before writing any file. It MUST also check `task.result.validation.packageRevision` only when `result.status='validated'` and `result.validation.valid === true`, and check `notes/final.md`'s first three lines only when the file exists, using the same three-line header parser.

#### Scenario: Pasting the previous final note after a package version change is rejected
- **GIVEN** a task was validated at `packageRevision=1` and its package was regenerated with a changed fingerprint to `revision=2`
- **WHEN** the user pastes the archived `notes/final.md` text (with `> packageRevision: 1` in its first three lines) into validation
- **THEN** validation returns `PACKAGE_REVISION_CHANGED` without writing `result/user-result.md` or `notes/final.md`, and the user must process the new package before completing

### Requirement: Result panel, preload and origin-checked IPC channels
The application SHALL expose `results:saveUserResult(taskId, markdown)` and `results:validateAndComplete(taskId, markdown)` through the local preload whitelist and the `TaskApi`/`ApplicationApi` renderer types, and MUST guard both handlers with the local `senderFrame.origin` check and `TASK_ID_PATTERN`. `tasks:get` and both result handlers SHALL return `userResultText` as a sibling of `task: TaskRecord` (never inside `TaskRecord` or `task.json`), capped at 1 MiB. The task detail SHALL show a result editor only after `package` succeeded, with save-draft and validate buttons, error code/message/retry action for `invalid` results, final note path and validation summary for `validated` results, and a re-validate entry. Status polling and validation responses MUST NOT discard the user's in-progress `textarea` content for the same active task. Remote browser WebContents MUST NOT receive these channels.

#### Scenario: Remote sender and invalid task ID are blocked
- **GIVEN** a remote `senderFrame.origin` or a path-traversal `taskId`
- **WHEN** either result channel is invoked
- **THEN** the handler returns `UNTRUSTED_SENDER` or `INVALID_TASK_ID` without touching any file

#### Scenario: Draft survives status polling
- **GIVEN** the user typed text into the result editor and a background status refresh arrives for the same task
- **WHEN** the detail is re-rendered
- **THEN** the `textarea` retains the exact typed text

#### Scenario: Validated task still offers re-validation
- **GIVEN** `result.status='validated'` and `paths.finalNote` is set
- **WHEN** the task detail renders
- **THEN** it shows the final note path, validation summary, an editable result editor prefilled from `userResultText`, and a re-validate button

### Requirement: Result button unified as "任务完成" with adjacent feedback
The result validation button SHALL always display "任务完成" (in `awaiting_result`, `invalid`, and `validated` states). Clicking invokes `results:validateAndComplete(taskId, markdown)` in all states (re-validation on validated tasks). Feedback SHALL be rendered adjacent to the button within the result block:
- **Validated state**: Success feedback container (`role="status"`, `result-feedback-success`) with `result-complete-status` "任务已完成", preserving `result-final-note` (最终笔记路径) and `result-validation` (校验摘要) inside. Button remains "任务完成", textarea editable.
- **Invalid/awaiting_result state**: Error feedback container (`role="alert"`, `result-feedback-error`) with `result-error-code`, `result-error-message`, `result-retry-action` moved from original location. Original `result-status` text retained.
- **IPC failure** (save/validate returns `ok:false` or throws): Per-task feedback recorded in module-level `Map<taskId, {code, message}>`; renders `result-feedback-error` with `result-feedback-code`/`result-feedback-message` adjacent to buttons; global `errorRegion` also updated for compatibility (`ROOT_UNAVAILABLE` recovery). Draft preserved.
- **Deduplication**: If per-task feedback exists and server error same code → use server nodes; if feedback exists but server no error/different code → show feedback container; feedback cleared on task switch, draft save, re-click "任务完成". Global `errorRegion` unchanged for compatibility.

#### Scenario: Button label unified
- **GIVEN** Task detail with result panel rendered
- **WHEN** `result.status` is `null`/`awaiting_result`/`invalid`/`validated`
- **THEN** Button `result-validate` textContent is "任务完成" in all cases

#### Scenario: Validation success shows completion status
- **GIVEN** Validation passes, `result.status='validated'`
- **WHEN** Result panel renders
- **THEN** Success feedback container shown with `result-complete-status` "任务已完成", `result-final-note`, `result-validation`; button remains "任务完成", textarea editable; per-task IPC failure feedback cleared

#### Scenario: Validation failure shows prominent error near button
- **GIVEN** Validation fails, `result.status='invalid'`, `result` stage has error code/message/retryAction
- **WHEN** Result panel renders
- **THEN** Error feedback container (`result-feedback-error`, `role="alert"`) adjacent to buttons with `result-error-code`, `result-error-message`, `result-retry-action`; original `result-status` "结果校验未通过。" retained; draft preserved

#### Scenario: IPC failure shows error near button
- **GIVEN** User clicks "任务完成", `validateAndComplete` returns `{ok:false, code: 'PACKAGE_VERIFY_FAILED', message: '...'}`
- **WHEN** Promise resolves
- **THEN** `resultFeedback.set(taskId, {code, message})`, `rerenderCurrentDetail(taskId)` triggers re-render; error feedback container (`result-feedback-error`, `role="alert"`) adjacent to buttons with `result-feedback-code`/`result-feedback-message`; global `errorRegion` also shows `${code}: ${message}` with `ROOT_UNAVAILABLE` recovery; draft preserved; on next validation attempt (same task), feedback cleared

#### Scenario: Re-validation on validated task
- **GIVEN** Task already `validated`, user clicks "任务完成" again
- **WHEN** `results:validateAndComplete` called with current textarea content
- **THEN** Full validation runs again, previous final note archived, new final note written, same success/error feedback logic applies

### Requirement: Automatic video deletion on validation success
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

#### Scenario: Automatic deletion on validation success
- **GIVEN** `settings.autoDeleteVideo = true`, task with `material=succeeded`, `package=succeeded`, `paths.video` valid
- **WHEN** `results:validateAndComplete` called, validation passes
- **THEN**
  - Final note written, stages updated to succeeded
  - Before `updateTask`: auto-delete logic runs, deletes current attempt video file
  - `task.paths.video = null`, current video artifact `deleted`
  - Single `updateTask` persists completed state with deletion
  - Returned `task` has `paths.video=null` and `deleted` artifact
  - UI shows completion status with video deleted

#### Scenario: Automatic deletion skipped when disabled
- **GIVEN** `settings.autoDeleteVideo = false` (default)
- **WHEN** `results:validateAndComplete` succeeds
- **THEN** No deletion attempted, video retained, `paths.video` unchanged, artifact remains `current`

#### Scenario: Automatic deletion skipped when video already deleted
- **GIVEN** `settings.autoDeleteVideo = true`, task with `paths.video = null`
- **WHEN** `results:validateAndComplete` succeeds
- **THEN** No deletion attempted, completion succeeds

#### Scenario: Automatic deletion failure does not fail validation
- **GIVEN** `settings.autoDeleteVideo = true`, video file locked/permission denied
- **WHEN** `results:validateAndComplete` succeeds
- **THEN** File delete fails, video retained, `paths.video` unchanged, completion succeeds, returned `task` has original `paths.video`
