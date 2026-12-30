# bili23-download Delta Spec

## Change Summary

修改「重试不修改/删除旧 attempt」规约：新 attempt 失败/取消时保持不触碰旧 attempt；新 attempt **成功后**清理同一任务 `source/` 下除当前 attempt 外的所有旧 `attempt-NNN` 目录，并从 `task.json.artifacts` 移除指向这些旧目录的全部记录（含 `partial`/`superseded`/历史 `current`），保留当前 attempt 产物记录与 `paths` 指向。

## Modified Requirements

### Requirement: Retry uses a fresh attempt directory (modified)

**Original**: The application SHALL create a new `source/attempt-NNN` directory for each retry, and MUST NOT modify or delete any previous attempt directory or its artifact records.

**Changed to**: The application SHALL create a new `source/attempt-NNN` directory for each retry. **When a retry fails or is cancelled**, it MUST NOT modify or delete any previous attempt directory or its artifact records. **When a retry succeeds**, after promoting the new attempt's artifacts and resetting downstream stages, the application SHALL delete all previous `source/attempt-*` directories (except the current one) and remove all artifact records pointing to those deleted directories from `task.json.artifacts`. The current attempt's directory, artifact records, and `paths` MUST remain unchanged.

## Modified Scenarios

### Scenario: Retry uses a fresh attempt directory (modified)

- **GIVEN** a task with `material` stage `failed`/`needs_user` and existing `source/attempt-001/` directory with artifact records
- **WHEN** `tasks:retry(taskId, 'material')` is called and the new attempt **fails or is cancelled**
- **THEN** a new `source/attempt-002/` directory is created, the new attempt's files are recorded as `partial`, and `source/attempt-001/` directory with its artifact records remain unchanged

- **GIVEN** a task with `material` stage `failed`/`needs_user` and existing `source/attempt-001/`, `source/attempt-002/` directories with artifact records
- **WHEN** `tasks:retry(taskId, 'material')` is called and the new attempt (**attempt-003**) **succeeds**
- **THEN**
  - New `source/attempt-003/` directory is created and populated
  - `promoteArtifacts` promotes attempt-003 artifacts to `current`, updates `paths.source/video/subtitle`
  - `resetDownstreamStages` resets subtitle/package stages and supersedes current package
  - **Old `source/attempt-001/` and `source/attempt-002/` directories are deleted**
  - **All artifact records with paths matching `source/attempt-001/...`, `source/attempt-001`, `source/attempt-002/...`, `source/attempt-002` are removed from `task.json.artifacts`**
  - Current attempt (attempt-003) artifact records and `paths` remain intact
  - Non-attempt artifact records (`package/...`, `notes/...`, `result/...`) remain intact

### Scenario: Retry failure preserves old attempts (unchanged)

- **GIVEN** a task with `material` stage `failed` and existing `source/attempt-001/`
- **WHEN** `tasks:retry(taskId, 'material')` fails
- **THEN** `source/attempt-002/` is created with `partial` records, `source/attempt-001/` and its records unchanged

### Scenario: Retry cancellation preserves old attempts (unchanged)

- **GIVEN** a task with `material` stage `running` and existing `source/attempt-001/`
- **WHEN** `tasks:cancelStage(taskId)` cancels the running material stage
- **THEN** current attempt files recorded as `partial`, `source/attempt-001/` and its records unchanged

## Unchanged Behavior

- Attempt directory naming: `attempt-NNN` with zero-padded 3-digit number
- `nextAttemptNumber` logic: derives from `stage.attempt`, artifact records, and disk directories (disk scan uses `/^attempt-\d+$/` pattern)
- Failed/cancelled attempt files recorded as `partial` artifacts
- `promoteArtifacts`/`resetDownstreamStages` behavior unchanged
- `paths` update to point to current attempt
- Non-material stages (environment, link, subtitle, package) retry behavior unchanged