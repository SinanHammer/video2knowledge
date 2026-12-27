# Spec Delta

## MODIFIED Requirements

### Requirement: Task list displays the parsed video title
The application SHALL display each task using its non-empty `displayName` first, then `source.title` once the `link` stage has populated it, and SHALL fall back to `BV号 · P<n>` (or `BV号` when no episode number is present) when both are empty. A visible label longer than 60 Unicode code points SHALL be truncated with an ellipsis while the element's native tooltip preserves the complete effective name. The task list SHALL refresh while a stage is running or metadata backfill is pending so a newly parsed title, custom name, or metadata appears without restarting the application.

#### Scenario: Title appears after link succeeds
- **GIVEN** a task created from a B站 video URL with an empty `source.title`
- **WHEN** the `link` stage succeeds and writes `source.title` into `task.json`
- **THEN** the task list shows the video title on the next poll without restarting the application

#### Scenario: Legacy task without title
- **GIVEN** an existing task whose `source.title` is empty and has no `displayName`
- **WHEN** the task list is rendered or reloaded
- **THEN** the item label contains the BV identifier and episode number and is never blank

#### Scenario: Long title in narrow sidebar
- **GIVEN** a task whose effective name exceeds 60 code points
- **WHEN** the task list is rendered
- **THEN** the visible label is truncated with an ellipsis on one line, and the native tooltip contains the complete effective name

## ADDED Requirements

### Requirement: Task deletion requires explicit confirmation
The application SHALL remove an entire task directory `<taskRootPath>/<taskId>` only after the user explicitly confirms deletion, and MUST reject deletion with `STAGE_BUSY` without removing files when a stage is running or the task lock is occupied. Cancelling the confirmation and path/lock validation failures MUST leave the task directory unchanged. Successful deletion MUST remove the task from the list immediately and MUST NOT let later list responses add it back.

#### Scenario: Confirmed deletion removes the task
- **GIVEN** an existing task with stages not running and no occupied task lock
- **WHEN** the user selects the task, clicks「删除任务」, sees the irreversible warning, and clicks「确认删除」
- **THEN** the server removes the task directory and the task disappears from the list and detail panel
- **AND** the target path is strictly `<taskRootPath>/<valid taskId>` with a matching record id

#### Scenario: Cancelled deletion keeps the task
- **WHEN** the user clicks「删除任务」and then「取消」
- **THEN** no deletion request is sent and the task directory and list entry remain unchanged

#### Scenario: Deletion is blocked while the task is busy
- **GIVEN** a task whose stage is running or whose task lock is occupied
- **WHEN** deletion is requested
- **THEN** the server returns `STAGE_BUSY`, keeps the task directory and record intact, and the UI shows the error while keeping the task

#### Scenario: Failure during directory removal keeps the task readable
- **GIVEN** directory removal fails before `task.json` is removed
- **WHEN** deletion is requested
- **THEN** the server returns `DELETE_TASK_FAILED`
- **AND** `task.json` remains readable and the task remains listed

### Requirement: Task renaming changes only the custom display name
The application SHALL persist a custom display name in the optional top-level `displayName` field of `task.json`, normalize surrounding and internal whitespace to single spaces, accept at most 200 Unicode code points, and clear the field when an empty string is saved. Renaming MUST NOT change the task directory name, `taskId`, or `source.title`, and MUST be rejected with `INVALID_DISPLAY_NAME` for a non-string or overlong value.

#### Scenario: Rename updates list and detail immediately
- **GIVEN** a selected task and the task operation bar
- **WHEN** the user clicks「重命名」, enters a valid name, and presses Enter or clicks「保存」
- **THEN** `task.json` stores the normalized `displayName`, and both the task list item and detail task name show it without restarting
- **AND** the task directory name, `taskId`, and `source.title` are unchanged

#### Scenario: Clearing the name restores the default label
- **GIVEN** a task with a custom `displayName`
- **WHEN** the user saves an empty input
- **THEN** the `displayName` property is removed from `task.json`
- **AND** the task list and detail fall back to `source.title` or the default `BV号 · P<n>` label

#### Scenario: Invalid display name is rejected
- **WHEN** a rename request has a non-string value or more than 200 Unicode code points after normalization
- **THEN** the server returns `INVALID_DISPLAY_NAME` with a message and does not modify `task.json`
- **AND** pressing Escape in the inline editor cancels without writing

### Requirement: Task metadata backfill runs without blocking the list
After a newly created task's `link` stage succeeds, the application SHALL enqueue a metadata fetch for that task. When the task list is loaded, the application SHALL schedule background metadata fetches for tasks with no `metadata` field, one at a time in order, without blocking the list response; a failed background fetch MUST be persisted so repeated list loads do not retry it automatically. Manual refresh MUST start a new fetch, must persist a failed status while retaining cached fields, and metadata failures MUST NOT change task stages.

#### Scenario: New task fetches metadata after link succeeds
- **GIVEN** a task created from a valid BV identifier
- **WHEN** its `link` stage succeeds
- **THEN** a metadata fetch is queued without delaying the stage chain or creation response

#### Scenario: Legacy tasks are backfilled without blocking the list
- **GIVEN** two valid tasks with no `metadata` field and no active stage chain
- **WHEN** `tasks:list` is called
- **THEN** the list response returns immediately with summaries before metadata is written
- **AND** the background queue fetches the tasks sequentially with concurrency one and writes metadata as each completes

#### Scenario: Background failure is not retried automatically
- **GIVEN** a task whose metadata fetch failed and wrote `metadata.status: 'failed'`
- **WHEN** the task list is loaded again
- **THEN** the task is not enqueued for background fetching again
- **AND** clicking「刷新信息」starts a manual fetch that updates the failure or success state

#### Scenario: Manual refresh failure keeps cache
- **GIVEN** a selected task with cached metadata
- **WHEN** the user clicks「刷新信息」and the fetch fails
- **THEN** the UI shows `METADATA_FETCH_FAILED` and the cached fields remain displayed
- **AND** the metadata card shows the failed-status hint with the task stages unchanged

### Requirement: Task list supports local search, filters, and category grouping
The application SHALL filter the loaded task list locally by a case-insensitive search over title, custom display name, BV identifier, uploader, tags, and category names, and SHALL combine it with main-category, sub-category, and aggregate status filters. Matching tasks SHALL be grouped by main category with uncategorized tasks last, each group header SHALL show the category name and visible task count with collapsible state defaulting to expanded, and clearing all conditions SHALL restore every task while preserving `createdAt` descending order within groups.

#### Scenario: Search matches metadata fields case-insensitively
- **GIVEN** loaded tasks with titles, display names, uploaders, tags, and category names
- **WHEN** the user enters a mixed-case query
- **THEN** the list shows exactly the tasks whose title, display name, BV identifier, uploader, tag, or category name matches case-insensitively
- **AND** no network or IPC request is made for the filter operation

#### Scenario: Combined filters narrow the list
- **GIVEN** tasks across multiple main categories and aggregate statuses
- **WHEN** the user selects a main category, a linked sub-category, and a task status
- **THEN** only tasks matching all three conditions and the search query are shown
- **AND** choosing a main category updates the available sub-category options

#### Scenario: Tasks are grouped and groups collapse
- **GIVEN** tasks with known main categories and tasks without metadata
- **WHEN** the list renders
- **THEN** tasks are grouped by main category with `未分类` last, each group header shows its name and visible count, and tasks inside each group remain in `createdAt` descending order
- **AND** clicking a group header collapses or expands that group, with groups expanded by default and the state kept only for the current panel session

#### Scenario: Clearing filters restores all tasks
- **GIVEN** active search text and category/status filters
- **WHEN** the user clears all conditions
- **THEN** all loaded tasks are shown again with no filter applied

### Requirement: Task detail shows task name and metadata card
The task detail SHALL display the complete effective task name and, before the seven-stage flow, a metadata card showing main category, sub-category when known, tags, uploader, publication time, duration, view/like/danmaku stats, and description; missing fields MUST use explicit placeholders and a description longer than 160 Unicode code points SHALL be truncated with an expand/collapse toggle. A metadata failure hint SHALL be shown alongside any cached fields, and the seven-stage display and existing detail actions MUST remain.

#### Scenario: Metadata card renders cached fields
- **GIVEN** a selected task with successful metadata
- **WHEN** the detail panel renders
- **THEN** the task name and metadata card show the category hierarchy, tags, uploader, publish time, duration, stats, and description
- **AND** all metadata text is rendered as text content rather than HTML

#### Scenario: Description expands and collapses
- **GIVEN** a task with a description longer than 160 code points
- **WHEN** the user clicks「展开」
- **THEN** the full description is shown and the button becomes「收起」, and collapsing restores the truncated preview

#### Scenario: Task without metadata or with failed status
- **GIVEN** a selected task with no metadata
- **WHEN** the detail panel renders
- **THEN** the card shows「暂无视频信息」and the「刷新信息」button while the seven stages remain visible
- **AND** after a failed fetch the card shows the failure hint and any cached fields remain displayed

#### Scenario: Background metadata refresh updates an open detail panel
- **GIVEN** the detail panel is open for a task whose metadata is being fetched in the background
- **WHEN** the list poll receives the updated summary
- **THEN** the open detail panel fetches the updated record and replaces the empty or stale card without the user reselecting the task
- **AND** a late response from an earlier detail or list request does not overwrite a just-saved rename or re-render a deleted task
