# task-recovery Delta Spec

## Change Summary

1. 明确自动删除视频与手动删除共用当前 attempt 视频删除语义（路径校验、只删当前 attempt、`paths.video=null`、artifact 标 `deleted`）
2. 自动删除失败不影响校验成功与完成状态
3. 旧 attempt 清理不触碰当前 attempt，清理失败保留对应目录与记录
4. 恢复 UI：自动删除后显示视频已删除状态

## Modified Requirements

### Requirement: Video deletion removes only the current attempt video file (modified)

**Original**: `tasks:deleteVideo(taskId)` SHALL delete only the current attempt's video file referenced by `paths.video` when it resolves inside `<taskDir>/source/<current attempt>/`. On success it MUST set `paths.video=null`, mark the matching `current` video artifact `deleted`, and update `updatedAt`.

**Changed to**: `tasks:deleteVideo(taskId)` and automatic deletion on `results:validateAndComplete` success **SHARE the same deletion semantics**: delete only the current attempt's video file when `paths.video` resolves inside `<taskDir>/source/<current attempt>/` (path validation: string, starts with `source/<currentDir>/`, no `..`, resolved path inside task dir). On success: set `paths.video=null`, mark matching `current` video artifact `deleted`, update `updatedAt`. **Automatic deletion** (triggered by `autoDeleteVideo` setting) executes **within the same lane, before the same `updateTask` that persists the completed state**; if file deletion fails, the completion proceeds without video deletion (video retained, `paths.video` unchanged), and the validation still succeeds. Manual deletion retains its error codes (`MATERIAL_NOT_READY`, `STAGE_BUSY`, `DELETE_FAILED`).

### Requirement: Old attempt cleanup on material success (new)

When `material` stage succeeds (new attempt), the application SHALL:
1. Delete all `source/attempt-*` directories except the current attempt's directory
2. Remove all artifact records pointing to deleted attempt directories from `task.json.artifacts` (matching `source/<attempt-dir>/...` or `source/<attempt-dir>`)
3. Preserve current attempt directory, its artifact records, `paths`, and all non-attempt artifacts (`package/...`, `notes/...`, `result/...`)
4. If directory deletion fails (permission, in-use), retain that directory and its artifact records; do not fail the stage
5. Cleanup runs after `promoteArtifacts`/`resetDownstreamStages` and before the `updateTask` that persists the succeeded state

## Modified Scenarios

### Scenario: Automatic video deletion on validation success (new)

- **GIVEN** `settings.autoDeleteVideo = true`, a task with `material=succeeded`, `package=succeeded`, `paths.video` pointing to current attempt video
- **WHEN** `results:validateAndComplete(taskId, markdown)` is called and validation passes
- **THEN**
  - Validation logic runs (package integrity, anchor verification)
  - Final note written, `result.status='validated'`, `manual=succeeded`, `result=succeeded`
  - **Before `updateTask`: auto-delete logic reads setting, resolves current attempt video path, deletes file**
  - On file delete success: `paths.video=null`, current video artifact `lifecycle='deleted'`
  - Single `updateTask` persists completed state with `paths.video=null` and `deleted` artifact
  - Returned `task` reflects `paths.video=null` and `deleted` artifact
  - If file deletion fails (permission, missing): completion proceeds, video retained, `paths.video` unchanged, validation still succeeds

### Scenario: Automatic deletion disabled retains video (new)

- **GIVEN** `settings.autoDeleteVideo = false` (default), same task as above
- **WHEN** `results:validateAndComplete` succeeds
- **THEN** Video file retained, `paths.video` unchanged, video artifact remains `current`

### Scenario: Automatic deletion with already deleted video (new)

- **GIVEN** `settings.autoDeleteVideo = true`, task with `paths.video=null` (previously manually deleted)
- **WHEN** `results:validateAndComplete` succeeds
- **THEN** No deletion attempted, completion succeeds, `paths.video=null` retained

### Scenario: Automatic deletion with settings read failure (new)

- **GIVEN** `settings.autoDeleteVideo = true` but settings load fails (corrupt/future-version/root-unavailable)
- **WHEN** `results:validateAndComplete` succeeds
- **THEN** Treated as disabled, video retained, completion succeeds

### Scenario: Old attempt cleanup on material success (new)

- **GIVEN** Task with `source/attempt-001/`, `source/attempt-002/` (old), `source/attempt-003/` (current), artifact records for all
- **WHEN** New material attempt (attempt-004) succeeds
- **THEN**
  - `source/attempt-001/`, `source/attempt-002/`, `source/attempt-003/` directories deleted
  - All artifact records with paths `source/attempt-001/...`, `source/attempt-001`, `source/attempt-002/...`, `source/attempt-002`, `source/attempt-003/...`, `source/attempt-003` removed
  - `source/attempt-004/` directory and its artifact records preserved
  - `paths.source/video/subtitle` point to attempt-004
  - Package/notes/result artifacts unaffected

### Scenario: Old attempt cleanup preserves records on deletion failure (new)

- **GIVEN** Same as above but `source/attempt-002/` cannot be deleted (permission denied)
- **WHEN** New material attempt succeeds
- **THEN** `source/attempt-001/`, `source/attempt-003/` deleted and records removed; `source/attempt-002/` retained with its artifact records; stage succeeds

### Scenario: Manual video deletion unchanged (unchanged)

- **GIVEN** `material=succeeded`, `paths.video` valid
- **WHEN** `tasks:deleteVideo(taskId)` called
- **THEN** Same behavior: path validation, delete file, `paths.video=null`, artifact `deleted`, return `{ok:true, task}`

## Unchanged Behavior

- Manual `tasks:deleteVideo` error codes and semantics
- `paths.video=null` + `deleted` artifact semantics for already-deleted videos
- Task recovery UI for deleted videos (shows "视频已删除")
- Stage lock/lane mechanics
- `nextAttemptNumber` derivation