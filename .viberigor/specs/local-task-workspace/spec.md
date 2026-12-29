# local-task-workspace Specification

## Purpose

定义 BV 号和完整 B 站视频 URL 的本地规范化、单分 P 任务创建、七阶段初始状态、同 URL 去重、任务列表与阶段流程展示和重启恢复，为后续外部下载与证据处理提供稳定任务入口。

## Requirements

### Requirement: Supported video identifiers are normalized locally
The application SHALL normalize a BV identifier or supported bilibili.com video URL to `https://www.bilibili.com/video/<BVID>?p=<N>`. Inputs with an explicit `p` (URL `p` or short-link `p`) MUST be normalized locally without network access. Inputs without an explicit `p` (BV identifier, complete video URL, or a `b23.tv` link whose own and redirect URLs both omit `p`) MUST run an anonymous view precheck of the target video's `pages[]` before task creation: one page normalizes to `p=1` and is created, more than one page returns a part selection without creating a task. A `b23.tv` link MUST be expanded by an application-internal HTTPS redirect probe before creation, MUST NOT send Cookie, MUST follow at most 5 redirects only to `b23.tv` or supported bilibili.com hosts, and MUST derive the BVID from the final `/video/<BV...>` URL. The episode number priority MUST be the short link's explicit `p`, then the redirect URL's `p`, then the precheck result.

#### Scenario: BV identifier without episode on a single-page video
- **GIVEN** a configured task root and an anonymous view response with exactly one page
- **WHEN** the user submits `BV12345678901`
- **THEN** one anonymous view precheck runs and the canonical URL is `https://www.bilibili.com/video/BV12345678901?p=1`, and the task is created

#### Scenario: BV identifier without episode on a multi-page video
- **GIVEN** a configured task root and an anonymous view response with pages 1, 2 and 3
- **WHEN** the user submits `BV12345678901`
- **THEN** the application returns the multi-part selection and creates no task directory or task record

#### Scenario: URL with supported host and episode
- **GIVEN** a configured task root
- **WHEN** the user submits `https://www.bilibili.com/video/BV12345678901?p=2&spm=abc#section`
- **THEN** the canonical URL is `https://www.bilibili.com/video/BV12345678901?p=2`
- **AND** no part precheck or selection list is shown

#### Scenario: Short link is expanded by the probe
- **GIVEN** a configured task root and an HTTPS `b23.tv` redirect probe that resolves to a Bilibili video URL with BVID and page
- **WHEN** the user submits `https://b23.tv/<code>?p=2`
- **THEN** the canonical URL is `https://www.bilibili.com/video/<BVID>?p=2`, where the episode number comes from the short link's `p` query parameter
- **AND** the probe succeeds only after the anonymous view endpoint confirms the video and target page exist, and no part selection list is shown

#### Scenario: Short link redirect carries the explicit page
- **GIVEN** a `b23.tv` link without its own `p` whose redirect URL has `p=3` and the target page exists
- **WHEN** the user submits the short link
- **THEN** the canonical URL is `https://www.bilibili.com/video/<BVID>?p=3`
- **AND** the task is created directly without displaying the part selection list

#### Scenario: Short link with neither own nor redirect page prechecks parts
- **GIVEN** a `b23.tv` link without its own `p` whose redirect URL also has no `p`
- **WHEN** the user submits the short link
- **THEN** the anonymous view precheck runs after the redirect; a single page is created at `p=1`, and multiple pages return the part selection without creating a task

### Requirement: Unsupported or ambiguous inputs are rejected
The application MUST reject empty input, `av` identifiers, unsupported hosts, multiple `p` parameters, and non-positive `p` values with stable machine-readable error codes. A `b23.tv` short link is accepted and resolved by the application-internal redirect probe; probe failures return stable link, network, or episode error codes and do not create a task. A part precheck MUST require `code === 0`, an object `data`, `data.bvid` strictly matching the requested BVID, non-empty trimmed `data.title`, a non-empty `data.pages` array of objects, unique positive-integer `page` values, a positive safe-integer `cid` per page, and finite positive duration per page (falling back to finite positive `data.duration` when page duration is absent); network, timeout or proxy failures map to `NETWORK_ERROR`, other invalid responses map to `LINK_PARSE_FAILED`, and every precheck failure MUST NOT create a task directory or record and MUST NOT retry automatically.

#### Scenario: Empty input
- **WHEN** the user submits only whitespace
- **THEN** the application shows `EMPTY_INPUT` and does not create a task

#### Scenario: Short link probe failure
- **GIVEN** the `b23.tv` redirect or view probe fails (network failure, non-whitelisted or invalid redirect, missing BVID, invalid view response, or absent target page for an explicit page)
- **WHEN** the user submits a `b23.tv` URL with an explicit `p` from the link itself or its redirect
- **THEN** the application shows the mapped error code (`NETWORK_ERROR` for network/timeout failures, `LINK_PARSE_FAILED` for invalid redirect/view data, or `EPISODE_NOT_FOUND` for an absent target page)
- **AND** no task directory or task record is created

#### Scenario: Invalid part precheck response is rejected
- **GIVEN** an input without explicit `p` whose view response has a non-zero `code`, non-object `data`, mismatched `data.bvid`, blank trimmed `data.title`, missing/empty/non-object `pages`, a duplicate or non-positive `page`, a non-positive or unsafe `cid`, or missing/invalid duration (including an invalid `data.duration` fallback)
- **WHEN** the part precheck runs
- **THEN** the application shows `LINK_PARSE_FAILED`, creates no task directory or record, and does not retry automatically

#### Scenario: Part precheck network failure maps to NETWORK_ERROR
- **GIVEN** the anonymous view request fails to connect, times out, or fails through the proxy
- **WHEN** the part precheck runs
- **THEN** the application shows `NETWORK_ERROR`, creates no task directory or record, and does not retry automatically

#### Scenario: Invalid short-link episode parameter
- **GIVEN** a `https://b23.tv/<code>` URL with multiple `p` parameters or a non-positive/non-integer `p` value
- **WHEN** the user submits it
- **THEN** the application shows `INVALID_EPISODE` and runs no probe
- **AND** no task directory or task record is created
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
Creating a task from a BV identifier or complete bilibili.com URL carrying an explicit `p` MUST NOT invoke `bili23`, open remote pages, read Bilibili Cookie, process subtitles, create evidence packages, or start business child processes. For inputs without explicit `p` (BV identifier, complete URL, or a `b23.tv` link), only the pre-record anonymous view/part precheck (and HTTPS redirect probe for a `b23.tv` link) runs before creation; stage execution for environment, link and material is separate orchestration behavior that starts after creation. The precheck MUST NOT read Cookie or `bili23` config.

#### Scenario: Creation call performs no external invocation
- **WHEN** the user creates a valid task from a BV identifier or a bilibili.com URL carrying an explicit `p`
- **THEN** the creation call itself performs no `bili23` invocation, no prohibited network or child-process call, and no credential access

#### Scenario: Part precheck precedes the record
- **WHEN** the user creates a task from an input without explicit `p`
- **THEN** the anonymous view precheck (following the HTTPS redirect probe for a short link) runs before any task record or directory exists
- **AND** a multi-page result or a failed precheck leaves no task directory or task record

#### Scenario: Short link probe precedes the record
- **WHEN** the user creates a task from a `b23.tv` URL with an explicit `p`
- **THEN** the anonymous HTTPS redirect/view probe runs before any task record or directory exists
- **AND** a failed probe leaves no task directory or task record

#### Scenario: Creation with an unavailable root returns ROOT_UNAVAILABLE
- **GIVEN** the configured task root directory no longer exists
- **WHEN** the user submits a valid BV identifier, complete URL, or `b23.tv` link without explicit `p`
- **THEN** `tasks:create` returns `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` with the stable message, no proxy/view precheck request is sent, and no directory is created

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
After a newly created task's `link` stage succeeds, the application SHALL enqueue a metadata fetch for that task. When the task list is loaded, the application SHALL schedule background metadata fetches for tasks with no `metadata` field, one at a time in order, without blocking the list response; a failed background fetch MUST be persisted so repeated list loads do not retry it automatically. Opening a detail whose task has no valid cached part data or whose cached metadata has no collection field and whose metadata is not failed SHALL trigger one metadata refresh and show loading states; failure MUST show fixed failure messages with retry actions and MUST NOT retry automatically. A cached `collection: null` MUST be treated as fetched with no collection and MUST NOT trigger automatic retries. Manual refresh MUST wait for and reuse an in-flight or already queued refresh for the same task instead of starting a concurrent fetch, and MUST start a new fetch when none exists; it MUST persist a failed status while retaining cached fields including cached part data and collection, and metadata failures MUST NOT change task stages.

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
- **GIVEN** a selected task with cached metadata including `pages` and `collection`
- **WHEN** the user clicks「刷新信息」and the fetch fails
- **THEN** the UI shows `METADATA_FETCH_FAILED` and the cached fields, part list, and collection remain displayed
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

#### Scenario: Opening a detail triggers one collection fetch for legacy metadata
- **GIVEN** a selected task whose cached metadata has valid `pages` but no `collection` field and whose `metadata.status` is not `failed`
- **WHEN** the detail panel renders
- **THEN** exactly one `tasks:refreshMetadata` request is sent for that task and the collection area shows「正在获取合集信息…」
- **AND** polling or rebuilding the same task's DOM does not trigger another automatic request
- **AND** a successful response writes `collection` (an object or `null`) and renders the collection list or hides the collection area, and a cached `collection: null` does not trigger another automatic request

#### Scenario: Part or collection fetch failure is shown and retryable without automatic retry
- **GIVEN** the detail fetch fails because metadata was written as `failed`, the IPC/root request failed without writing `failed`, or the response still has no valid `pages` or `collection`
- **WHEN** the failed request finishes
- **THEN** the missing part or collection area shows its fixed failure message and「重试」action instead of an indefinite loading state
- **AND** switching tasks or rebuilding the detail DOM does not automatically retry that failed task
- **WHEN** the user clicks「重试」or「刷新信息」
- **THEN** a new refresh starts, the missing area returns to the loading state, and a later successful response renders the list or hides the area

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
The task detail SHALL display the complete effective task name and, when non-empty `source.videoTitle` differs from the task title, a parent video title line; legacy tasks missing `source.videoTitle` SHALL show no extra line. Before the seven-stage flow it SHALL show a metadata card showing main category, sub-category when known, tags, uploader, publication time, duration, view/like/danmaku stats, and description; missing fields MUST use explicit placeholders and a description longer than 160 Unicode code points SHALL be truncated with an expand/collapse toggle. A metadata failure hint SHALL be shown alongside any cached fields, and the seven-stage display and existing detail actions MUST remain. For a multi-part video, the card SHALL also contain the part list section with its loading and failure states. For a video whose cached collection has more than one episode, the card SHALL also contain the collection section with its loading and failure states; rendering either section MUST keep the existing metadata fields, placeholders, description toggle, failure hint, seven-stage display and detail actions.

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

#### Scenario: Collection detail card includes collection section
- **GIVEN** a selected task with cached collection data containing more than one episode
- **WHEN** the detail panel renders
- **THEN** the metadata card shows the existing metadata fields, part section when applicable, and the collection section after them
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

### Requirement: Batch creation from task detail creates missing part tasks
The application SHALL let users select multiple creatable parts in the task detail list and submit them through a dedicated fixed batch-create request. Each selected part MUST be processed independently in ascending part order to create or reuse its own task, return per-part `created`, `reused`, or `failed` results, start chains only for newly created tasks and enqueue them in the existing single-channel queue, retain successful tasks on partial failure, and never modify existing tasks or the current task. The part list and part batch MUST contain only the target video's own `pages[]` and MUST NOT include collection episodes. The UI MUST show per-part results, refresh the list and part states, keep selections across polling while submitting, disable duplicate operations in flight, isolate results after switching tasks, and keep failed selections retryable.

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

#### Scenario: Collection episodes are never mixed into the part list or part batch
- **GIVEN** a task whose video has multiple parts and belongs to a collection with other BV episodes
- **WHEN** the detail panel renders and the user submits a part batch
- **THEN** the part list and `tasks:createParts` request contain only the target video's own page numbers
- **AND** collection episodes are shown only in the collection area and are never included in part results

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

### Requirement: Task detail lists collection episodes and opens or creates collection tasks
The task detail metadata card SHALL list the current task video's whole Bilibili collection from cached `metadata.collection`, rendering every section and every episode in API response order with section titles preserved, and each row showing its `bvid`, trimmed title, and duration. Each row MUST mark the current task's episode as「当前」, an existing task matched by exact `canonicalUrl` as「已有任务」with an open action, or a creatable episode with create controls. A collection with no sections or only one episode MUST hide the collection area. Opening an existing collection task MUST open that task without creating or modifying files or starting or queueing its chain; creating a missing episode MUST create only that episode's `https://www.bilibili.com/video/<BVID>?p=<page>` task (with `page` from the episode's `page.page`, defaulting to 1), start its chain, and leave the current task unchanged. A multi-part video inside the collection MUST be represented by one row per collection episode entry using its `page.page` and MUST NOT expand that episode's own other parts. Collection titles, section titles, episode titles, and results MUST be rendered as text content.

#### Scenario: Collection detail shows all sections and episode states
- **GIVEN** a selected task whose cached `metadata.collection` has two sections and five episodes, including the current task's canonical URL, one other existing task, and three creatable episodes
- **WHEN** the detail panel renders
- **THEN** the metadata card shows the collection after the existing metadata fields and part area, with the collection title and both section titles preserved in API order
- **AND** each episode row shows its BV, trimmed title, and duration; the current episode shows「当前」, the existing episode shows「已有任务」and「打开任务」, and creatable episodes show a checkbox and「创建任务」
- **AND** all collection text is rendered as text content rather than HTML

#### Scenario: No collection or single-episode collection hides the collection area
- **GIVEN** a selected task whose cached `metadata.collection` is `null` or contains only one episode
- **WHEN** the detail panel renders
- **THEN** no collection area or collection actions are shown
- **AND** the metadata card, part area, and seven-stage display remain unchanged

#### Scenario: Opening an existing collection task creates nothing
- **GIVEN** a selected task and an existing task whose canonical URL matches a collection episode
- **WHEN** the user clicks「打开任务」on that episode row
- **THEN** the renderer opens the existing task without calling `createPart` or `createCollectionEpisodes`
- **AND** no directory or task record is created, the existing `task.json` and `source.input` are unchanged, and no processing chain is started or queued for it
- **AND** the current task record is unchanged

#### Scenario: Creating a single missing collection episode starts its chain
- **GIVEN** a selected task whose cached collection contains a creatable episode with a valid BV and page
- **WHEN** the user clicks「创建任务」on that episode row
- **THEN** only that episode's `https://www.bilibili.com/video/<BVID>?p=<page>` task is created and started in the existing processing chain
- **AND** after its `link` stage succeeds, its `source.title` and `source.videoTitle` follow the existing link-stage title semantics, and no collection name or other collection episode information is written into `source`
- **AND** the current task record and directory are unchanged

#### Scenario: Collection episode with its own multiple parts stays one row
- **GIVEN** a collection episode whose `page.page` is 2 and whose own video has multiple parts
- **WHEN** the collection list renders and the user creates that episode
- **THEN** the collection shows exactly one row for that episode targeting `?p=2` and does not list that video's other parts
- **AND** the created task is the `?p=2` task

#### Scenario: Invalid episode data disables creation
- **GIVEN** a collection episode whose `bvid` or `page` is missing or invalid in the cached data
- **WHEN** the collection list renders
- **THEN** its creation controls are disabled with an explicit error or the invalid episode is ignored
- **AND** no create request is sent with fabricated BV or page data

### Requirement: Batch creation from task detail creates missing collection tasks
The application SHALL let users select multiple creatable collection episodes in the task detail collection list and submit them through a dedicated fixed batch-create request. Each selected episode MUST be processed independently in display order to create or reuse its own `https://www.bilibili.com/video/<BVID>?p=<page>` task, return per-episode `created`, `reused`, or `failed` results, start chains only for newly created tasks and enqueue them in the existing single-channel queue, retain successful tasks on partial failure, and never modify existing tasks or the current task. Repeated canonical targets MUST be deduplicated so no task is created twice. The UI MUST show per-episode results, refresh the list and collection states, keep selections across polling while submitting, disable duplicate operations in flight, isolate results after switching tasks, and keep failed selections retryable. Batch creation MUST NOT add cross-task batch retry, cancel, delete, result paste, or stage control.

#### Scenario: Batch creates selected missing collection episodes in order and queues them
- **GIVEN** a selected collection task with creatable episodes from two sections and an existing episode task
- **WHEN** the user selects multiple creatable episodes and submits the batch
- **THEN** the request contains only the selected creatable episodes, results are returned in collection display order, and each is created as an independent `?p=<page>` task
- **AND** all new tasks are enqueued in the existing single-channel queue so at most one processing chain runs at a time, and neither the existing episode task nor the current task is modified or queued

#### Scenario: Partial failure keeps successes and retries only failed episodes
- **GIVEN** a batch of two collection episodes where the first is created and the second fails
- **WHEN** the batch response arrives
- **THEN** the UI shows each per-episode result, the first remains created and queued, and the second is marked failed with a stable code and message
- **AND** the task list and collection states are refreshed so the first becomes an existing task
- **AND** submitting again keeps only failed episodes selected; the created episode is reused without a new directory or chain start while the failed episode can be created

#### Scenario: Duplicate or concurrent collection submissions are idempotent
- **GIVEN** a canonical episode URL is submitted twice sequentially or concurrently by batch or single creation, or the same target appears twice in one batch
- **WHEN** the requests complete
- **THEN** exactly one task directory and record are created, duplicate results are `reused` with `created:false`, and existing files and `source.input` are unchanged
- **AND** only the newly created task is started or queued once; the reused task's processing chain is not restarted

#### Scenario: Batch reuses episodes that became existing
- **GIVEN** the user selected a collection episode when it was creatable, but a task for its canonical URL exists by the time the batch runs
- **WHEN** the server processes that episode
- **THEN** the result marks it as `reused`, returns the existing task, does not create or modify its files, and does not enqueue its processing chain
- **AND** the UI updates that episode to the existing-task state after refresh

#### Scenario: Collection batch controls and selections are determinate while polling
- **GIVEN** a collection batch submission is in flight
- **WHEN** the task list polling rebuilds the detail DOM or the user clicks controls again
- **THEN** the selected episodes and「提交中…」state remain, collection checkboxes, batch, single-create, open-existing and retry controls are disabled, and no duplicate request is sent
- **AND** while submitting, selections are not pruned by polling; outside submission, a selected episode that becomes existing or current is removed from selection
- **AND** the batch button is disabled when nothing is selected, no creatable episode exists, or a submission is in flight

#### Scenario: Collection results are isolated across task switching
- **GIVEN** a collection batch response arrives after the user switched to another task
- **WHEN** the response is processed
- **THEN** the global task list is refreshed to reconcile created tasks, but the newly selected task's detail and collection results are not overwritten
- **AND** switching back to the original task does not show stale selections or results from before the switch
