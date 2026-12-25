# task-title-and-worker-timeout Specification

## Purpose

定义任务列表以视频标题标识已解析任务、未解析时回退 BV 号，并保证短阶段 worker 作业在挂起或启动失败时有界失败、释放任务锁，以及环境检查在 B 站配置或凭据缺失时给出可执行的登录指引。

## Requirements

### Requirement: Task list displays video title when available
The application SHALL render each task in the task list using `source.title` once it has been populated by the `link` stage, and SHALL fall back to `BV号 · P<n>` (or `BV号` when episode number is unavailable) when the title is empty; long titles SHALL be truncated for layout with the full title preserved in a native tooltip. The renderer SHALL refresh the task list while a stage is running so a newly parsed title appears without restarting the application.

#### Scenario: Title is populated after link succeeds
- **GIVEN** a task created from a B站 video URL whose `source.title` is initially empty
- **WHEN** the `link` stage succeeds and writes `source.title` into `task.json`
- **THEN** the task list shows the video title on the next poll without restarting the application

#### Scenario: Legacy or unparsed task has no title
- **GIVEN** an existing task whose `source.title` is empty
- **WHEN** the task list is rendered or reloaded
- **THEN** the item label contains the BV identifier and episode number, and is never blank

#### Scenario: Very long title
- **GIVEN** a task whose `source.title` exceeds 60 characters
- **WHEN** the task list is rendered
- **THEN** the visible label is truncated with an ellipsis while the button's `title` attribute contains the complete original title

### Requirement: Stage worker jobs are bounded against hangs and fork failures
The application SHALL catch `utilityProcess.fork` failures and SHALL apply a timeout to short stage jobs (`environment`, `link`, `probe-short-link`, `subtitle`, `package`), returning a `done` event with `ok:false` and a stable error code (`WORKER_CRASHED` for fork failure, `WORKER_TIMEOUT` for timeout) so the stage leaves `running`, releases `task.lock`, and becomes retryable. The `material` download stage SHALL NOT be subject to the timeout but SHALL still report fork failures.

#### Scenario: Worker fork throws
- **GIVEN** the main process attempts to start a stage job and `utilityProcess.fork` throws
- **WHEN** the job is requested
- **THEN** the returned event is `done` with `ok:false` and error code `WORKER_CRASHED`, and the promise settles immediately

#### Scenario: Short stage worker never responds
- **GIVEN** a short stage job whose worker emits no `done` event within the configured timeout
- **WHEN** the timeout elapses
- **THEN** the worker child is killed, the returned event is `done` with `ok:false` and error code `WORKER_TIMEOUT`, and the stage can be retried

#### Scenario: Normal stage result is unaffected
- **GIVEN** a worker that posts its `done` event before the timeout
- **WHEN** the event arrives
- **THEN** the event is returned unchanged, the timer is cleared, and no timeout event is emitted

### Requirement: Environment probe guides user to initialize and log in to bili23
The application SHALL check only for the existence of `bili23`'s `config.json` and `cookie.json` during the environment probe without reading their content. When `config.json` is missing, the probe SHALL first initialize it by running `bili23 --no-color config set video_quality_id 80`; if initialization fails or the file is still missing, the stage SHALL fail with code `CONFIG_ERROR` and `retryAction` instructing the user to run `bili23 --no-color login qr` to initialize configuration and log in; when `cookie.json` is missing, the stage SHALL report `CREDENTIALS_MISSING` with `needsUser:true` and the same login command.

#### Scenario: bili23 config file is missing
- **GIVEN** `bili23 --version` and `bili23 --no-color config path` succeed but the reported `config.json` does not exist
- **WHEN** the environment probe runs
- **THEN** it runs `bili23 --no-color config set video_quality_id 80`, and if that creates `config.json` the probe succeeds; otherwise the result is a failure with code `CONFIG_ERROR` whose `retryAction` includes `bili23 --no-color login qr`, and no credential file content is read

#### Scenario: Cookie file is missing
- **GIVEN** `config.json` exists but `cookie.json` does not
- **WHEN** the environment probe runs
- **THEN** the result is a failure with code `CREDENTIALS_MISSING` and `needsUser:true`, whose `retryAction` includes `bili23 --no-color login qr`
