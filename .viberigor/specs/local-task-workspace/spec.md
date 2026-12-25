# local-task-workspace Specification

## Purpose

定义 BV 号和完整 B 站视频 URL 的本地规范化、单分 P 任务创建、七阶段初始状态、同 URL 去重、任务列表与阶段流程展示和重启恢复，为后续外部下载与证据处理提供稳定任务入口。

## Requirements

### Requirement: Supported video identifiers are normalized locally
The application SHALL normalize a BV identifier or supported bilibili.com video URL to `https://www.bilibili.com/video/<BVID>?p=<N>` without using network access, and SHALL expand a `b23.tv` short link through a temporary `bili23` parse probe performed before task creation to obtain the same canonical form.

#### Scenario: BV identifier without episode
- **GIVEN** a configured task root
- **WHEN** the user submits `BV12345678901`
- **THEN** the canonical URL is `https://www.bilibili.com/video/BV12345678901?p=1`

#### Scenario: URL with supported host and episode
- **GIVEN** a configured task root
- **WHEN** the user submits `https://www.bilibili.com/video/BV12345678901?p=2&spm=abc#section`
- **THEN** the canonical URL is `https://www.bilibili.com/video/BV12345678901?p=2`

#### Scenario: Short link is expanded by the probe
- **GIVEN** a configured task root and a `bili23` parse probe that returns the target video's `bvid`
- **WHEN** the user submits `https://b23.tv/<code>?p=2`
- **THEN** the canonical URL is `https://www.bilibili.com/video/<BVID>?p=2`, where the episode number comes from the short link's `p` query parameter
- **AND** a short link without `p` resolves to `p=1`

Short links are recognized only with the `https:` scheme; an `http://b23.tv/...` URL is rejected as an unsupported host.
### Requirement: Unsupported or ambiguous inputs are rejected
The application MUST reject empty input, `av` identifiers, unsupported hosts, multiple `p` parameters, and non-positive `p` values with stable machine-readable error codes. A `b23.tv` short link is accepted and resolved by probe; probe failures return stable link or environment error codes and do not create a task.

#### Scenario: Empty input
- **WHEN** the user submits only whitespace
- **THEN** the application shows `EMPTY_INPUT` and does not create a task

#### Scenario: Short link probe failure
- **GIVEN** the `bili23` parse probe fails (exit 4, exit 6, missing CLI, or unusable JSON)
- **WHEN** the user submits a `b23.tv` URL
- **THEN** the application shows the mapped error code (`LINK_PARSE_FAILED`, `NETWORK_ERROR`, or `BILI23_NOT_FOUND`)
- **AND** no task directory or task record is created

#### Scenario: Invalid short-link episode parameter
- **GIVEN** a `https://b23.tv/<code>` URL with multiple `p` parameters or a non-positive/non-integer `p` value
- **WHEN** the user submits it
- **THEN** the application shows `INVALID_EPISODE` and runs no probe
- **AND** no task directory or task record is created
### Requirement: Task creation writes the initial seven-stage record
After a valid identifier is normalized, the application MUST create `<taskRootPath>/<taskId>/task.json` with schemaVersion 1, all seven stages `pending`, no artifacts, and null media/subtitle/final-note/result paths, with `result` holding `status: 'empty'`, `userResultPath: null`, and `validation: null`.

#### Scenario: Valid task creation
- **WHEN** the user submits `BV12345678901`
- **THEN** the record returned by creation contains the stages `environment`, `link`, `material`, `subtitle`, `package`, `manual`, and `result`
- **AND** each stage has status `pending` and attempt 0 at the moment creation returns, before stage execution begins
- **AND** `paths.result`, `paths.finalNote`, `result.userResultPath`, and `result.validation` are null and `result.status` is `empty`
### Requirement: Identical canonical URL reuses the task
The application MUST use the canonical URL as the dedupe key and MUST return the existing task instead of creating a second task directory or overwriting an existing task.

#### Scenario: Same BV is submitted twice
- **GIVEN** a task already exists for `https://www.bilibili.com/video/BV12345678901?p=1`
- **WHEN** the user submits `BV12345678901` again
- **THEN** the application returns that task with `created: false`
- **AND** no new task directory is created
### Requirement: Task list is persisted and ordered
The application MUST list valid tasks under the configured task root ordered by `createdAt` descending, and MUST reload them after application restart, including persisted `result.status`, `result.validation`, `paths.result`, `paths.finalNote`, `paths.video`, stage `attempt`, `startedAt`, `finishedAt` and artifact `lifecycle` (including `deleted` and `partial`), plus the `userResultText` read from `result/user-result.md` as a sibling of `task` on `tasks:get` (never inside `TaskRecord` or `task.json`). When the task root does not exist or cannot be read, `tasks:list` and `tasks:get` MUST return `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` instead of an empty list or `TASK_NOT_FOUND`, MUST NOT create or move the root, and the renderer MUST show a recoverable root-unavailable state while keeping the last loaded list.

#### Scenario: Restart shows created task
- **GIVEN** the user has created one local task
- **WHEN** the application exits and starts again
- **THEN** the task appears in the list and opens with its seven-stage record

#### Scenario: Stage flow stays readable in a narrow sidebar
- **GIVEN** a task detail is rendered in the left task sidebar
- **WHEN** the seven stages are displayed
- **THEN** each stage occupies one compact row with a step number, localized Chinese stage name, and localized status capsule, with no vertical wrapping of short labels
- **AND** timestamps, error codes, guidance, and action buttons are hidden from the primary row, appearing only in a secondary detail row when present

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

### Requirement: Task list displays the parsed video title
The application SHALL display each task in the task list using `source.title` once the `link` stage has populated it, and SHALL fall back to `BV号 · P<n>` (or `BV号` when no episode number is present) when the title is empty; a title longer than 60 Unicode code points SHALL be truncated with an ellipsis for display while the element's native tooltip preserves the complete title. The task list SHALL refresh while a stage is running so a newly parsed title appears without restarting the application.

#### Scenario: Title appears after link succeeds
- **GIVEN** a task created from a B站 video URL with an empty `source.title`
- **WHEN** the `link` stage succeeds and writes `source.title` into `task.json`
- **THEN** the task list shows the video title on the next poll without restarting the application

#### Scenario: Legacy task without title
- **GIVEN** an existing task whose `source.title` is empty
- **WHEN** the task list is rendered or reloaded
- **THEN** the item label contains the BV identifier and episode number and is never blank

#### Scenario: Long title in narrow sidebar
- **GIVEN** a task whose `source.title` exceeds 60 code points
- **WHEN** the task list is rendered
- **THEN** the visible label is truncated with an ellipsis on a single line, and the native tooltip contains the complete original title
