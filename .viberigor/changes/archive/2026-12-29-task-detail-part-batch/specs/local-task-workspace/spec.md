# Spec Delta

## ADDED Requirements

### Requirement: Task detail lists video parts and opens or creates part tasks
The task detail metadata card SHALL list a multi-part video's own parts from cached `metadata.pages`, ordered by ascending episode number, with each row showing `P<n>`, trimmed part title (falling back to the video title), and duration. Each row MUST mark the current part, an existing task matched by exact `canonicalUrl`, or a creatable part. Opening an existing part MUST open that task without creating or modifying files or starting its chain; creating a missing part MUST create only that `?p=N` task, start its chain, and leave the current task unchanged. Single-page tasks MUST hide the part operation area.

#### Scenario: Multi-part detail shows ordered part states
- **GIVEN** a selected P2 task whose `metadata.pages` contains pages 3, 1, 2 where one `part` is blank, and an existing task has canonical URL `https://www.bilibili.com/video/<BVID>?p=1`
- **WHEN** the detail panel renders
- **THEN** the part rows are ordered P1, P2, P3 with trimmed part titles (falling back to the video title when blank) and durations
- **AND** P2 shows the current marker, P1 shows the existing-task marker and「打开任务」, and P3 shows a checkbox and「创建任务」
- **AND** no `ugc_season` entry is shown

#### Scenario: Single-page task hides part operations
- **GIVEN** a selected task whose cached `metadata.pages` has exactly one page
- **WHEN** the detail panel renders
- **THEN** no part operation area or part-list actions are shown
- **AND** the metadata card and seven-stage display remain unchanged

#### Scenario: Opening an existing part task creates nothing
- **GIVEN** a selected task and an existing task for the same BVID at P1
- **WHEN** the user clicks「打开任务」on row P1
- **THEN** the renderer opens the P1 task without calling `createPart` or `createParts`
- **AND** no directory or task record is created, the P1 `task.json` and `source.input` are unchanged, and no processing chain is started or queued for P1
- **AND** the current task record is unchanged

#### Scenario: Creating a single missing part task starts its chain
- **GIVEN** a selected task whose BVID is valid and whose part P3 has no existing task
- **WHEN** the user clicks「创建任务」on row P3
- **THEN** only the `https://www.bilibili.com/video/<BVID>?p=3` task is created and started in the existing processing chain
- **AND** after its `link` stage succeeds, `source.title` is the P3 trimmed part title (falling back to the video title when blank) and `source.videoTitle` is the video-level title
- **AND** the current task record and directory are unchanged

#### Scenario: Single creation converges to a task created meanwhile
- **GIVEN** row P3 appears creatable in the current detail
- **WHEN** another action creates P3 before the user clicks「创建任务」and the server returns the existing task with `created:false`
- **THEN** the renderer opens the existing P3 task, creates no second directory, modifies no existing task file, and does not start or queue its processing chain

#### Scenario: Invalid BVID disables part creation
- **GIVEN** a selected task whose BVID is missing or does not match a valid BVID
- **WHEN** the detail part list renders
- **THEN** part creation controls are disabled with an explicit error
- **AND** no create request is sent with a fabricated BVID

### Requirement: Batch creation from task detail creates missing part tasks
The application SHALL let users select multiple creatable parts in the task detail list and submit them through a dedicated fixed batch-create request. Each selected part MUST be processed independently in ascending part order to create or reuse its own task, return per-part `created`, `reused`, or `failed` results, start chains only for newly created tasks and enqueue them in the existing single-channel queue, retain successful tasks on partial failure, and never modify existing tasks or the current task. The UI MUST show per-part results, refresh the list and part states, keep selections across polling while submitting, disable duplicate operations in flight, isolate results after switching tasks, and keep failed selections retryable.

#### Scenario: Batch creates selected missing parts in order and queues them
- **GIVEN** a multi-part task with creatable P2 and P5 and an existing P1 task
- **WHEN** the user selects P2 and P5 and submits the batch
- **THEN** the request contains only P2 and P5 in any input order, results are ordered P2 then P5, and both are created as independent `?p=N` tasks
- **AND** both new tasks are enqueued in the existing single-channel queue so at most one processing chain runs at a time, and neither existing P1 nor the current task is modified or queued

#### Scenario: Partial failure keeps successes and retries only failed parts
- **GIVEN** a batch of P2 and P5 where P2 is created and P5 fails
- **WHEN** the batch response arrives
- **THEN** the UI shows each per-part result, P2 remains created and queued, and P5 is marked failed with a stable code and message
- **AND** the task list and part states are refreshed so P2 becomes an existing task
- **AND** submitting again keeps only failed parts selected; P2 is reused without a new directory or chain start while P5 can be created

#### Scenario: Duplicate or concurrent submissions are idempotent
- **GIVEN** a canonical part URL is submitted twice sequentially or concurrently by batch or single creation
- **WHEN** both requests complete
- **THEN** exactly one task directory and record are created, the other result is `reused` with `created:false`, and existing files and `source.input` are unchanged
- **AND** only the newly created task is started or queued once; the reused task's processing chain is not restarted

#### Scenario: Batch reuses parts that became existing
- **GIVEN** the user selected P3 when it was creatable, but P3 has an existing task by the time the batch runs
- **WHEN** the server processes P3
- **THEN** the result marks P3 as `reused`, returns the existing task, does not create or modify its files, and does not enqueue its processing chain
- **AND** the UI updates P3 to the existing-task state after refresh

#### Scenario: Batch controls and selections are determinate while polling
- **GIVEN** a batch submission is in flight
- **WHEN** the task list polling rebuilds the detail DOM or the user clicks controls again
- **THEN** the selected parts and「提交中…」state remain, part checkboxes, batch, single-create, open-existing and retry controls are disabled, and no duplicate request is sent
- **AND** while submitting, selections are not pruned by polling; outside submission, a selected part that becomes existing is removed from selection
- **AND** the batch button is disabled when nothing is selected, no creatable part exists, or a submission is in flight

#### Scenario: Switching tasks isolates results and late responses
- **GIVEN** a batch submission for task A is in flight
- **WHEN** the user switches to task B or deletes task A before the response arrives
- **THEN** task B's selection and result area stay isolated from task A, and task B's detail is not overwritten by A's response
- **AND** when the response arrives the global task list is still refreshed to reconcile server-side tasks
- **AND** a late failure does not clear or overwrite the currently selected task

#### Scenario: Part titles and batch results are rendered as text
- **GIVEN** a part title or server result message contains HTML-like markup
- **WHEN** the part list and batch result area render
- **THEN** the text appears literally as text content and is not parsed as HTML

## MODIFIED Requirements

### Requirement: Identical canonical URL reuses the task
The application MUST use the canonical URL as the dedupe key and MUST return the existing task with `created:false` instead of creating a second task directory or overwriting an existing task. Creation requests within one application instance MUST be serialized so concurrent requests for the same canonical URL create exactly one task. Reuse MUST NOT rewrite `task.json`, modify `source.input`, or start or queue the existing task's processing chain.

#### Scenario: Same BV is submitted twice
- **GIVEN** a task already exists for `https://www.bilibili.com/video/BV12345678901?p=1`
- **WHEN** the user submits `BV12345678901` again
- **THEN** the application returns that task with `created: false`
- **AND** no new task directory is created

#### Scenario: Reuse does not modify files or enqueue the chain
- **GIVEN** an existing task for `https://www.bilibili.com/video/BV12345678901?p=2` with a pending chain and stored `source.input`
- **WHEN** any creation entry, including an explicit short-link `p=2` input, reuses it with `created:false`
- **THEN** its `task.json` bytes, including `source.input`, are unchanged and no task directory is created
- **AND** no processing chain is started or queued for that existing task

#### Scenario: Concurrent identical creation yields one task
- **GIVEN** two creation requests for the same canonical URL start together in one application instance
- **WHEN** both complete
- **THEN** exactly one returns `created:true` and the other returns `created:false` with the same task id
- **AND** one task directory exists and only the newly created task starts its processing chain

### Requirement: Task creation writes the initial seven-stage record
After a valid identifier is normalized, the application MUST create `<taskRootPath>/<taskId>/task.json` with schemaVersion 1, all seven stages `pending`, no artifacts, and null media/subtitle/final-note/result paths, with `result` holding `status: 'empty'`, `userResultPath: null`, and `validation: null`. If writing `task.json` fails after the new directory is created, the application MUST remove that newly created directory and return a failure so no partial or corrupt task directory remains.

#### Scenario: Valid task creation
- **WHEN** the user submits `BV12345678901`
- **THEN** the record returned by creation contains the stages `environment`, `link`, `material`, `subtitle`, `package`, `manual`, and `result`
- **AND** each stage has status `pending` and attempt 0 at the moment creation returns, before stage execution begins
- **AND** `paths.result`, `paths.finalNote`, `result.userResultPath`, and `result.validation` are null and `result.status` is `empty`

#### Scenario: Failed initial task write leaves no partial directory
- **GIVEN** the task root is writable enough to create a new task directory but writing its `task.json` fails
- **WHEN** creation is attempted
- **THEN** the server returns a failure, removes the newly created task directory, and the task list contains no skipped corrupt task
- **AND** a later creation attempt can succeed without a leftover duplicate

### Requirement: Task list displays the parsed video title
The application SHALL display each task using its non-empty `displayName` first, then `source.title` once the `link` stage has populated it, and SHALL fall back to `BV号 · P<n>` (or `BV号` when no episode number is present) when both are empty. For a multi-part task whose non-empty `source.videoTitle` differs from its task title, the task item SHALL show the parent video title in a secondary line while keeping `source.title` as the main label; legacy tasks missing `source.videoTitle` MUST render unchanged. A visible label longer than 60 Unicode code points SHALL be truncated with an ellipsis while the element's native tooltip preserves the complete effective name. The task list SHALL refresh while a stage is running or metadata backfill is pending so a newly parsed title, parent title, custom name, or metadata appears without restarting the application.

#### Scenario: Title appears after link succeeds
- **GIVEN** a task created from an input without explicit `p` with an empty `source.title`
- **WHEN** the `link` stage succeeds and writes `source.title` and `source.videoTitle` into `task.json`
- **THEN** the task list shows the task title on the next poll without restarting the application

#### Scenario: Multi-part task shows part title and parent video title
- **GIVEN** a multi-part task whose `source.title` is the selected page's trimmed title and whose `source.videoTitle` is the video-level title
- **WHEN** the task list is rendered
- **THEN** the main label is `source.title` and a secondary line shows the parent video title
- **AND** both values are rendered as text content, not HTML

#### Scenario: Metadata fetch does not displace a multi-part task title
- **GIVEN** a newly created multi-part task whose `source.title` is empty and whose metadata fetch completes before its `link` stage
- **WHEN** that metadata fetch succeeds and the `link` stage later writes the selected part title and parent video title
- **THEN** `source.title` is the selected part title and `source.videoTitle` is the video-level title
- **AND** the metadata fetch itself does not backfill `source.title` or overwrite the linked part title

#### Scenario: Legacy task without videoTitle keeps the existing display
- **GIVEN** an existing task with non-empty `source.title` and no `source.videoTitle`
- **WHEN** the task list is rendered or reloaded
- **THEN** the item label is `source.title` and no extra parent title line is rendered

#### Scenario: Legacy task without title
- **GIVEN** an existing task whose `source.title` is empty and has no `displayName`
- **WHEN** the task list is rendered or reloaded
- **THEN** the item label contains the BV identifier and episode number and is never blank

#### Scenario: Long title in narrow sidebar
- **GIVEN** a task whose effective name exceeds 60 code points
- **WHEN** the task list is rendered
- **THEN** the visible label is truncated with an ellipsis on one line, and the native tooltip contains the complete effective name

### Requirement: Task detail shows task name and metadata card
The task detail SHALL display the complete effective task name and, when non-empty `source.videoTitle` differs from the task title, a parent video title line; legacy tasks missing `source.videoTitle` SHALL show no extra line. Before the seven-stage flow it SHALL show a metadata card showing main category, sub-category when known, tags, uploader, publication time, duration, view/like/danmaku stats, and description; missing fields MUST use explicit placeholders and a description longer than 160 Unicode code points SHALL be truncated with an expand/collapse toggle. A metadata failure hint SHALL be shown alongside any cached fields, and the seven-stage display and existing detail actions MUST remain. For a multi-part video, the card SHALL also contain the part list section with its loading and failure states; rendering that section MUST keep the existing metadata fields, placeholders, description toggle, failure hint, seven-stage display and detail actions.

#### Scenario: Metadata card renders cached fields
- **GIVEN** a selected task with successful metadata
- **WHEN** the detail panel renders
- **THEN** the task name and metadata card show the category hierarchy, tags, uploader, publish time, duration, stats, and description
- **AND** all metadata text is rendered as text content rather than HTML

#### Scenario: Multi-part detail card includes part section
- **GIVEN** a selected multi-part task with cached part data
- **WHEN** the detail panel renders
- **THEN** the metadata card shows the existing metadata fields and the part list section below them
- **AND** the seven-stage display and existing detail actions remain

#### Scenario: Multi-part detail shows parent video title
- **GIVEN** a selected multi-part task whose `source.title` differs from its non-empty `source.videoTitle`
- **WHEN** the detail panel renders
- **THEN** the task name shows the task title and a parent title line shows the video-level title as text content

#### Scenario: Legacy detail without videoTitle shows no extra line
- **GIVEN** a selected task with no `source.videoTitle`
- **WHEN** the detail panel renders
- **THEN** no parent video title line is shown and the detail remains readable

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

### Requirement: Task metadata backfill runs without blocking the list
After a newly created task's `link` stage succeeds, the application SHALL enqueue a metadata fetch for that task. When the task list is loaded, the application SHALL schedule background metadata fetches for tasks with no `metadata` field, one at a time in order, without blocking the list response; a failed background fetch MUST be persisted so repeated list loads do not retry it automatically. Opening a detail whose task has no valid cached part data and whose metadata is not failed SHALL trigger one metadata refresh and show a loading state; failure MUST show a fixed failure message with a retry action and MUST NOT retry automatically. Manual refresh MUST wait for and reuse an in-flight or already queued refresh for the same task instead of starting a concurrent fetch, and MUST start a new fetch when none exists; it MUST persist a failed status while retaining cached fields including cached part data, and metadata failures MUST NOT change task stages.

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
- **AND** clicking「刷新信息」starts a manual fetch when no refresh is in flight that updates the failure or success state

#### Scenario: Manual refresh failure keeps cache
- **GIVEN** a selected task with cached metadata including `pages`
- **WHEN** the user clicks「刷新信息」and the fetch fails
- **THEN** the UI shows `METADATA_FETCH_FAILED` and the cached fields and part list remain displayed
- **AND** the metadata card shows the failed-status hint with the task stages unchanged

#### Scenario: Manual refresh waits for and reuses an in-flight fetch
- **GIVEN** a metadata fetch for the selected task is currently running
- **WHEN** the user clicks「刷新信息」
- **THEN** no second fetch job is started and the refresh request resolves with the same success or failure result and updated task record as the in-flight fetch
- **AND** the button remains in loading state until that fetch completes, and clicking again after it completes starts a new fetch

#### Scenario: Manual refresh replaces a pending background fetch
- **GIVEN** task A has a pending background metadata fetch waiting behind another running fetch
- **WHEN** the user manually refreshes task A
- **THEN** the pending background item for A is removed and a manual fetch for A is inserted at the queue front
- **AND** the queue drains the manual fetch instead of executing A's old background item

#### Scenario: Opening a detail triggers one part fetch
- **GIVEN** a selected task whose metadata has no valid `pages` and whose `metadata.status` is not `failed`
- **WHEN** the detail panel renders
- **THEN** exactly one `tasks:refreshMetadata` request is sent for that task and the part area shows「正在获取分 P…」
- **AND** polling or rebuilding the same task's DOM does not trigger another automatic request
- **AND** a successful response with valid `pages` writes the cache and renders the part list

#### Scenario: Part fetch failure is shown and retryable without automatic retry
- **GIVEN** the detail part fetch fails because metadata was written as `failed`, the IPC/root request failed without writing `failed`, or the response still has no valid `pages`
- **WHEN** the failed request finishes
- **THEN** the part area shows the fixed failure message and「重试」action instead of an indefinite loading state
- **AND** switching tasks or rebuilding the detail DOM does not automatically retry that failed task
- **WHEN** the user clicks「重试」or「刷新信息」
- **THEN** a new refresh starts, the part area returns to the loading state, and a later successful response renders the part list

### Requirement: Multi-part videos require explicit part selection
The application SHALL return a single-select part list only for creation inputs without explicit `p` whose target video has more than one page. The list MUST contain only the target video's own `pages[]` (never `ugc_season` episodes), ordered by ascending `page`, showing `page`, trimmed `part` (falling back to video `data.title` when missing or empty after trim), duration, and an「已有任务」marker computed by exact `canonicalUrl` match against the current task list without extra network requests. In this creation form the renderer MUST create a task only after the user selects one row and clicks「创建任务」;「取消」MUST create nothing, and the creation form MUST NOT offer multi-select, batch creation or automatic selection; batch creation is available only in the task detail as specified separately. Selecting an existing task MUST return it with `created:false` and open it without creating or modifying existing task files, rewriting `source.input`, or starting or queueing its processing chain.

#### Scenario: Ordered list contains only the target video's own pages
- **GIVEN** an input without explicit `p` whose view response has pages 3, 1, 2 where one `part` is blank and `ugc_season` references another BVID
- **WHEN** task creation prechecks the parts
- **THEN** the returned selection is ordered by ascending `page` as 1, 2, 3, the blank `part` falls back to `data.title`, and each row carries its duration
- **AND** no `ugc_season` entry is included, and no task directory or task record is created

#### Scenario: User must select one part and confirm creation
- **GIVEN** the part selection list is displayed
- **WHEN** no row is selected
- **THEN**「创建任务」is disabled and no task creation request is sent
- **WHEN** the user selects P2 and clicks「创建任务」
- **THEN** the renderer calls part creation with the original submitted input and episode number 2, and `source.input` keeps the original input
- **AND** the creation form offers no multi-select checkboxes, batch creation or automatic creation control

#### Scenario: Cancel creates no task
- **GIVEN** the part selection list is displayed
- **WHEN** the user clicks「取消」
- **THEN** no creation request is sent, no task directory or task record is created, and the panel returns to the idle form

#### Scenario: Loading and submitting states are determinate
- **GIVEN** the user submitted an input without explicit `p`
- **WHEN** the precheck is still running
- **THEN** the form and submit button are disabled, a loading state is shown, and no cancel control is offered (so a single-page video that is created by the same request cannot leave a background task)
- **WHEN** the user confirms a selected part and the creation request is in flight
- **THEN** the part radios, confirm button and cancel button are disabled and no duplicate creation request is sent
- **WHEN** the selected-part creation fails
- **THEN** the existing task error region shows the stable code and message, the selection and original input snapshot remain for retry or cancel, and no half-created task record remains

#### Scenario: Existing task is marked and reused
- **GIVEN** a task already exists whose canonical URL is `https://www.bilibili.com/video/<BVID>?p=2`
- **WHEN** the part selection list is rendered
- **THEN** row P2 shows the「已有任务」marker derived from the current task list by exact `canonicalUrl` matching without any network request
- **WHEN** the user selects P2 and clicks「创建任务」
- **THEN** the server returns that existing task with `created:false`, opens it (even when another task was active), creates no new directory, and leaves the existing task files unchanged
- **AND** the existing task's processing chain is not started or queued

#### Scenario: Existing markers stay current while selecting
- **GIVEN** the part selection list is displayed while task list refreshes arrive
- **WHEN** the refreshed list gains or loses a task for one of the listed parts
- **THEN** the corresponding「已有任务」marker updates without losing the currently selected row or the original input snapshot
