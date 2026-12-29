# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
