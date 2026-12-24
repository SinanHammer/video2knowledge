# Spec Delta

## MODIFIED Requirements

### Requirement: Task creation writes the initial seven-stage record
After a valid identifier is normalized, the application MUST create `<taskRootPath>/<taskId>/task.json` with schemaVersion 1, all seven stages `pending`, no artifacts, and null media/subtitle/final-note/result paths, with `result` holding `status: 'empty'`, `userResultPath: null`, and `validation: null`.

#### Scenario: Valid task creation
- **WHEN** the user submits `BV12345678901`
- **THEN** the record returned by creation contains the stages `environment`, `link`, `material`, `subtitle`, `package`, `manual`, and `result`
- **AND** each stage has status `pending` and attempt 0 at the moment creation returns, before stage execution begins
- **AND** `paths.result`, `paths.finalNote`, `result.userResultPath`, and `result.validation` are null and `result.status` is `empty`

### Requirement: Task list is persisted and ordered
The application MUST list valid tasks under the configured task root ordered by `createdAt` descending, and MUST reload them after application restart, including persisted `result.status`, `result.validation`, `paths.result`, `paths.finalNote`, and `result.userResultPath`, plus the `userResultText` read from `result/user-result.md` as a sibling of `task` on `tasks:get` (never inside `TaskRecord` or `task.json`).

#### Scenario: Restart shows created task
- **GIVEN** the user has created one local task
- **WHEN** the application exits and starts again
- **THEN** the task appears in the list and opens with its seven-stage record

#### Scenario: Restart preserves result state without persisting the draft inside task.json
- **GIVEN** a task with a saved `result/user-result.md` and `result.status='awaiting_result'` or `'validated'`
- **WHEN** the application exits and starts again and `tasks:get` is called
- **THEN** `result.status`, `result.validation`, `paths.result`, `paths.finalNote`, and `result.userResultPath` are restored, `userResultText` is returned as a sibling field, and `task.json` contains no `userResultText` field

### Requirement: Invalid task records do not break other tasks
If a task directory contains invalid JSON or a future schemaVersion, the application MUST show that task as unoperable and MUST NOT move, rewrite, or mark it corrupt without explicit user action.

#### Scenario: Future version task
- **GIVEN** one valid task and one task with `schemaVersion: 2`
- **WHEN** the task list loads
- **THEN** the valid task remains operable
- **AND** the future-version task is excluded from creation actions and shown with an upgrade message

### Requirement: Task scaffold performs no external work
Creating a task MUST NOT itself invoke `bili23`, open remote pages, read Bilibili Cookie, process subtitles, create evidence packages, or start business child processes. Stage execution for environment, link and material is separate orchestration behavior that starts after the creation call has returned.

#### Scenario: Creation call performs no external invocation
- **WHEN** the user creates a valid task from a BV identifier or a bilibili.com URL
- **THEN** the creation call itself performs no `bili23` invocation, no prohibited network or child-process call, and no credential access

#### Scenario: Short link probe precedes the record
- **WHEN** the user creates a task from a `b23.tv` URL
- **THEN** the probe runs before any task record or directory exists
- **AND** a failed probe leaves no task directory or task record
