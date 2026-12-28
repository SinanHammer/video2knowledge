# Spec Delta

## MODIFIED Requirements

### Requirement: Task list displays video title when available
The application SHALL render each task in the task list using its non-empty `displayName` first, then `source.title` once the `link` stage has populated it, and SHALL fall back to `BV号 · P<n>` (or `BV号` when episode number is unavailable) when both are empty; long titles SHALL be truncated for layout with the full title preserved in a native tooltip. Multi-part tasks use the selected page's trimmed title as `source.title` and SHALL display a non-empty `source.videoTitle` that differs from the task title as a parent video title line, while legacy tasks missing `source.videoTitle` render unchanged. The renderer SHALL refresh the task list while a stage is running so a newly parsed title and parent title appear without restarting the application.

#### Scenario: Title is populated after link succeeds
- **GIVEN** a task created from a B站 video URL whose `source.title` is initially empty
- **WHEN** the `link` stage succeeds and writes `source.title` (and `source.videoTitle`) into `task.json`
- **THEN** the task list shows the task title and, when it differs, the parent video title on the next poll without restarting the application

#### Scenario: Multi-part task shows part title and parent video title
- **GIVEN** a multi-part task whose `source.title` is a page title and `source.videoTitle` is the video-level title
- **WHEN** the task list is rendered
- **THEN** the main label shows `source.title` and a secondary line shows `source.videoTitle`

#### Scenario: Legacy or unparsed task has no title
- **GIVEN** an existing task whose `source.title` is empty
- **WHEN** the task list is rendered or reloaded
- **THEN** the item label contains the BV identifier and episode number, and is never blank
- **AND** a legacy task with non-empty `source.title` and no `source.videoTitle` adds no parent title line

#### Scenario: Very long title
- **GIVEN** a task whose `source.title` exceeds 60 characters
- **WHEN** the task list is rendered
- **THEN** the visible label is truncated with an ellipsis while the button's `title` attribute contains the complete original title

### Requirement: Stage worker jobs are bounded against hangs and fork failures
The application SHALL catch `utilityProcess.fork` failures and SHALL apply a timeout to short stage jobs (`environment`, `link`, `probe-short-link`, `probe-parts`, `subtitle`, `package`), returning a `done` event with `ok:false` and a stable error code (`WORKER_CRASHED` for fork failure, `WORKER_TIMEOUT` for timeout) so the stage leaves `running`, releases `task.lock`, and becomes retryable (and a task-creation precheck job settles without creating a task). The `material` download stage SHALL NOT be subject to the timeout but SHALL still report fork failures.

#### Scenario: Worker fork throws
- **GIVEN** the main process attempts to start a stage job and `utilityProcess.fork` throws
- **WHEN** the job is requested
- **THEN** the returned event is `done` with `ok:false` and error code `WORKER_CRASHED`, and the promise settles immediately

#### Scenario: Short stage worker never responds
- **GIVEN** a short stage job whose worker emits no `done` event within the configured timeout
- **WHEN** the timeout elapses
- **THEN** the worker child is killed, the returned event is `done` with `ok:false` and error code `WORKER_TIMEOUT`, and the stage can be retried

#### Scenario: Part precheck worker never responds
- **GIVEN** a `probe-parts` job whose worker emits no `done` event within the configured timeout
- **WHEN** the timeout elapses
- **THEN** the worker child is killed and the returned event is `done` with `ok:false` and error code `WORKER_TIMEOUT` without creating a task

#### Scenario: Normal stage result is unaffected
- **GIVEN** a worker that posts its `done` event before the timeout
- **WHEN** the event arrives
- **THEN** the event is returned unchanged, the timer is cleared, and no timeout event is emitted
