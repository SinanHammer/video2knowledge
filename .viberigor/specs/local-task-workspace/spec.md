# local-task-workspace Specification

## Purpose

定义 BV 号和完整 B 站视频 URL 的本地规范化、单分 P 任务创建、七阶段初始状态、同 URL 去重、任务列表和重启恢复，为后续外部下载与证据处理提供稳定任务入口。

## Requirements

### Requirement: Supported video identifiers are normalized locally
The application SHALL normalize a BV identifier or supported bilibili.com video URL to `https://www.bilibili.com/video/<BVID>?p=<N>` without using network access.

#### Scenario: BV identifier without episode
- **GIVEN** a configured task root
- **WHEN** the user submits `BV12345678901`
- **THEN** the canonical URL is `https://www.bilibili.com/video/BV12345678901?p=1`

#### Scenario: URL with supported host and episode
- **GIVEN** a configured task root
- **WHEN** the user submits `https://www.bilibili.com/video/BV12345678901?p=2&spm=abc#section`
- **THEN** the canonical URL is `https://www.bilibili.com/video/BV12345678901?p=2`

### Requirement: Unsupported or ambiguous inputs are rejected
The application MUST reject empty input, unsupported short links, `av` identifiers, unsupported hosts, multiple `p` parameters, and non-positive `p` values with stable machine-readable error codes.

#### Scenario: Empty input
- **WHEN** the user submits only whitespace
- **THEN** the application shows `EMPTY_INPUT` and does not create a task

#### Scenario: Unsupported short link
- **WHEN** the user submits a `b23.tv` URL
- **THEN** the application shows `UNSUPPORTED_SHORT_LINK` and does not call `bili23`

### Requirement: Task creation writes the initial seven-stage record
After a valid identifier is normalized, the application MUST create `<taskRootPath>/<taskId>/task.json` with schemaVersion 1, all seven stages `pending`, no artifacts, and null media/subtitle/final-note paths.

#### Scenario: Valid task creation
- **WHEN** the user submits `BV12345678901`
- **THEN** `task.json` contains stages `environment`, `link`, `material`, `subtitle`, `package`, `manual`, and `result`
- **AND** each stage has status `pending` and attempt 0

### Requirement: Identical canonical URL reuses the task
The application MUST use the canonical URL as the dedupe key and MUST return the existing task instead of creating a second task directory or overwriting an existing task.

#### Scenario: Same BV is submitted twice
- **GIVEN** a task already exists for `https://www.bilibili.com/video/BV12345678901?p=1`
- **WHEN** the user submits `BV12345678901` again
- **THEN** the application returns that task with `created: false`
- **AND** no new task directory is created

### Requirement: Task list is persisted and ordered
The application MUST list valid tasks under the configured task root ordered by `createdAt` descending, and MUST reload them after application restart.

#### Scenario: Restart shows created task
- **GIVEN** the user has created one local task
- **WHEN** the application exits and starts again
- **THEN** the task appears in the list and opens with its seven-stage record

### Requirement: Invalid task records do not break other tasks
If a task directory contains invalid JSON or a future schemaVersion, the application MUST show that task as unoperable and MUST NOT move, rewrite, or mark it corrupt without explicit user action.

#### Scenario: Future version task
- **GIVEN** one valid task and one task with `schemaVersion: 2`
- **WHEN** the task list loads
- **THEN** the valid task remains operable
- **AND** the future-version task is excluded from creation actions and shown with an upgrade message

### Requirement: Task scaffold performs no external work
The initial task workspace MUST NOT invoke `bili23`, open remote pages, read Bilibili Cookie, process subtitles, create evidence packages, or start business child processes.

#### Scenario: Create and close task scaffold
- **WHEN** the user creates a valid local task and closes the application
- **THEN** the dependency boundary test reports no prohibited network, child-process, or external downloader calls
- **AND** no business stage status changes from `pending`
