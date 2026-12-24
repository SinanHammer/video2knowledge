# Spec Delta

## MODIFIED Requirements

### Requirement: Task list is persisted and ordered
The application MUST list valid tasks under the configured task root ordered by `createdAt` descending, and MUST reload them after application restart, including persisted `result.status`, `result.validation`, `paths.result`, `paths.finalNote`, `paths.video`, stage `attempt`, `startedAt`, `finishedAt` and artifact `lifecycle` (including `deleted` and `partial`), plus the `userResultText` read from `result/user-result.md` as a sibling of `task` on `tasks:get` (never inside `TaskRecord` or `task.json`). When the task root does not exist or cannot be read, `tasks:list` and `tasks:get` MUST return `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` instead of an empty list or `TASK_NOT_FOUND`, MUST NOT create or move the root, and the renderer MUST show a recoverable root-unavailable state while keeping the last loaded list.

#### Scenario: Restart shows created task
- **GIVEN** the user has created one local task
- **WHEN** the application exits and starts again
- **THEN** the task appears in the list and opens with its seven-stage record

#### Scenario: Restart preserves result state without persisting the draft inside task.json
- **GIVEN** a task with a saved `result/user-result.md` and `result.status='awaiting_result'` or `'validated'`
- **WHEN** the application exits and starts again and `tasks:get` is called
- **THEN** `result.status`, `result.validation`, `paths.result`, `paths.finalNote`, and `result.userResultPath` are restored, `userResultText` is returned as a sibling field, and `task.json` contains no `userResultText` field

#### Scenario: Task root is unavailable and no silent empty list is returned
- **GIVEN** a configured task root directory exists when tasks are created, then is deleted or becomes unreadable
- **WHEN** `tasks:list` or `tasks:get(validTaskId)` is called
- **THEN** it returns `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` and no task directory is created

#### Scenario: Stage timeline fields survive restart
- **GIVEN** a task with `material` failed at attempt 2 with `startedAt` and `finishedAt` set and a `partial` artifact
- **WHEN** the application restarts and `tasks:get` is called
- **THEN** the `material` stage retains `attempt=2`, both timestamps, error fields and the `partial` artifact lifecycle

### Requirement: Invalid task records do not break other tasks
If a task directory contains invalid JSON or a future schemaVersion, the application MUST show that task as unoperable and MUST NOT move, rewrite, or mark it corrupt without explicit user action.

#### Scenario: Future version task
- **GIVEN** one valid task and one task with `schemaVersion: 2`
- **WHEN** the task list loads
- **THEN** the valid task remains operable
- **AND** the future-version task is excluded from creation actions and shown with an upgrade message

#### Scenario: Unavailable task root does not register tasks as corrupt
- **GIVEN** the task root itself cannot be read
- **WHEN** the task list request is handled
- **THEN** the response is `ROOT_UNAVAILABLE` and no task is reported as corrupt or future-version and no file is moved

### Requirement: Task scaffold performs no external work
Creating a task MUST NOT itself invoke `bili23`, open remote pages, read Bilibili Cookie, process subtitles, create evidence packages, or start business child processes. Stage execution for environment, link and material is separate orchestration behavior that starts after the creation call has returned.

#### Scenario: Creation call performs no external invocation
- **WHEN** the user creates a valid task from a BV identifier or a bilibili.com URL
- **THEN** the creation call itself performs no `bili23` invocation, no prohibited network or child-process call, and no credential access

#### Scenario: Short link probe precedes the record
- **WHEN** the user creates a task from a `b23.tv` URL
- **THEN** the probe runs before any task record or directory exists
- **AND** a failed probe leaves no task directory or task record

#### Scenario: Creation with an unavailable root returns ROOT_UNAVAILABLE
- **GIVEN** the configured task root directory no longer exists
- **WHEN** the user submits a valid BV identifier
- **THEN** `tasks:create` returns `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` with the stable message and no directory is created
