# Spec Delta

## ADDED Requirements

### Requirement: Multi-part videos require explicit part selection
The application SHALL return a single-select part list only for inputs without explicit `p` whose target video has more than one page. The list MUST contain only the target video's own `pages[]` (never `ugc_season` episodes), ordered by ascending `page`, showing `page`, trimmed `part` (falling back to video `data.title` when missing or empty after trim), duration, and an「已有任务」marker computed by exact `canonicalUrl` match against the current task list without extra network requests. The renderer MUST create a task only after the user selects one row and clicks「创建任务」;「取消」MUST create nothing, and the UI MUST NOT offer multi-select, batch creation or automatic selection. Selecting an existing task MUST return it with `created:false` and open it without creating or modifying existing task files.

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
- **AND** the UI offers no multi-select checkboxes, batch creation or automatic creation control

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

#### Scenario: Existing markers stay current while selecting
- **GIVEN** the part selection list is displayed while task list refreshes arrive
- **WHEN** the refreshed list gains or loses a task for one of the listed parts
- **THEN** the corresponding「已有任务」marker updates without losing the currently selected row or the original input snapshot

## MODIFIED Requirements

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
The task detail SHALL display the complete effective task name and, when non-empty `source.videoTitle` differs from the task title, a parent video title line; legacy tasks missing `source.videoTitle` SHALL show no extra line. Before the seven-stage flow it SHALL show a metadata card showing main category, sub-category when known, tags, uploader, publication time, duration, view/like/danmaku stats, and description; missing fields MUST use explicit placeholders and a description longer than 160 Unicode code points SHALL be truncated with an expand/collapse toggle. A metadata failure hint SHALL be shown alongside any cached fields, and the seven-stage display and existing detail actions MUST remain.

#### Scenario: Metadata card renders cached fields
- **GIVEN** a selected task with successful metadata
- **WHEN** the detail panel renders
- **THEN** the task name and metadata card show the category hierarchy, tags, uploader, publish time, duration, stats, and description
- **AND** all metadata text is rendered as text content rather than HTML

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
