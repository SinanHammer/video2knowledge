# Spec Delta

## MODIFIED Requirements

### Requirement: Link stage persists metadata or fails without partial writes
The application SHALL request `https://api.bilibili.com/x/web-interface/view?bvid=<BVID>` anonymously (no Cookie header, fixed User-Agent/Referer/Accept headers) in the link stage and MUST NOT invoke `bili23 parse`. It MUST require `code === 0`, an object `data`, `data.bvid` strictly equal to the requested BVID, non-empty `data.title`, and a non-empty `data.pages` array of objects; the target page is the entry whose `page` equals the requested episode number and MUST have a numeric `cid`, with finite positive duration from that page (or `data.duration` when page duration is absent) and uploader from `data.owner.name` (empty string when absent). A structurally valid `pages` array without the target page (including `p > 1` on a single-page video) MUST fail with `EPISODE_NOT_FOUND`; missing/malformed pages, identity/title mismatch, invalid target fields, HTTP/API failures map to `LINK_PARSE_FAILED`; network failures map to `NETWORK_ERROR`. On success the task title `source.title` SHALL be the video-level `data.title` when `pages.length === 1`, and the target page's trimmed `part` when `pages.length > 1` (falling back to `data.title` when `part` is missing, non-string, or empty after trimming); it MUST persist `source.videoTitle = data.title`, uploader, duration, BVID and requested episode number and mark the stage `succeeded`, without writing partial metadata on failure. `LINK_PARSE_FAILED` guidance MUST tell the user to check link validity/accessibility or use a complete video link containing the target BVID.

#### Scenario: Metadata persisted on success
- **GIVEN** the view response has `code=0`, matching `bvid`, title, owner name, and a target page with valid `cid` and duration
- **WHEN** the link stage runs
- **THEN** `task.json.source` contains the parsed title, video title, uploader, duration and episode number/bvid
- **AND** the stage becomes `succeeded`

#### Scenario: Single-page video no longer depends on bili23 parse
- **GIVEN** `BV1E7wtzaEdq?p=1` has a view response with `pages` containing only page 1, duration 1951, uploader `马克的技术工作坊`
- **WHEN** the link stage runs
- **THEN** the stage succeeds with `bvid=BV1E7wtzaEdq`, `episodeNumber=1`, `durationSeconds=1951`, that uploader, and `source.title` and `source.videoTitle` both equal the video-level `data.title`
- **AND** no `bili23 parse` invocation occurs

#### Scenario: Collection target uses its own BVID title
- **GIVEN** the input is `https://www.bilibili.com/video/BV1QnPszSEq5?p=1` and the view response is for `BV1QnPszSEq5` with its own title and page 1 duration 1684
- **WHEN** the link stage runs
- **THEN** `task.json.source` records `BV1QnPszSEq5`, its own title, `videoTitle` equal to that title, duration 1684, and episode number 1
- **AND** it does not record another collection episode's BVID/title or a collection name

#### Scenario: Multi-part video selects page by number
- **GIVEN** the view response has pages 1, 2, 3 with part titles and the requested episode number is 2
- **WHEN** the link stage runs
- **THEN** page 2's duration and `cid` are selected, episode number 2 is persisted, `source.title` is page 2's trimmed `part` title, and `source.videoTitle` is the video-level `data.title`
- **AND** requesting an episode number absent from `pages` fails with `EPISODE_NOT_FOUND`

#### Scenario: Multi-part blank part title falls back to the video title
- **GIVEN** a multi-part view response whose target page has a missing, non-string, or whitespace-only `part`
- **WHEN** the link stage succeeds
- **THEN** `source.title` falls back to the video-level `data.title` and `source.videoTitle` is that `data.title`

#### Scenario: Invalid view response fails without partial metadata
- **GIVEN** the view response has a BVID mismatch, empty title, missing/empty/malformed `pages`, non-numeric target `cid`, non-positive/missing duration, non-2xx HTTP status, API code other than 0, or invalid JSON
- **WHEN** the link stage runs
- **THEN** the stage becomes `failed` with code `LINK_PARSE_FAILED`
- **AND** `task.json.source` title, videoTitle, uploader and duration remain unchanged

#### Scenario: Legacy task link retry preserves an existing title and fills videoTitle
- **GIVEN** an existing task with a non-empty `source.title` and no `source.videoTitle` whose `link` stage is retried from `pending`, `failed` or `needs_user`
- **WHEN** the `link` stage succeeds with a multi-part page title and video-level title
- **THEN** `task.json.source.title` keeps its existing non-empty value, `source.videoTitle` is written when absent, and a succeeded `link` stage is not retryable

#### Scenario: Network failure maps to NETWORK_ERROR
- **GIVEN** the view request fails to connect or times out
- **WHEN** the link stage runs
- **THEN** the stage becomes `failed` with code `NETWORK_ERROR`
- **AND** no partial metadata is written

### Requirement: Short stage worker jobs time out with a stable error code
For short stage jobs (`kind:'probe-short-link'`, `kind:'probe-parts'` and `stage` in `environment`/`link`/`subtitle`/`package`) the application MUST bound the `utilityProcess` job with a 60-second timeout, and on timeout MUST kill the worker child and return a `done` event with `ok:false` and error code `WORKER_TIMEOUT` so the stage leaves `running`, releases `task.lock`, and becomes retryable (and a task-creation precheck job settles without creating a task). The `material` download stage MUST NOT be subject to this timeout, but `fork` or `postMessage` failures MUST return `WORKER_CRASHED` for every job kind.

#### Scenario: Short stage worker never responds
- **GIVEN** an `environment` stage job whose worker emits no `done` event within 60 seconds
- **WHEN** the timeout elapses
- **THEN** the worker child is killed, the stage becomes `failed` with code `WORKER_TIMEOUT`, the task lock is released, and the next start or retry is accepted

#### Scenario: Short link probe during task creation hangs
- **GIVEN** a `probe-short-link` job whose worker emits no `done` event within 60 seconds
- **WHEN** the timeout elapses
- **THEN** the job settles with `WORKER_TIMEOUT` instead of leaving task creation pending forever

#### Scenario: Part precheck during task creation hangs
- **GIVEN** a `probe-parts` job whose worker emits no `done` event within 60 seconds
- **WHEN** the timeout elapses
- **THEN** the job settles with `WORKER_TIMEOUT` and no task directory or record is created

#### Scenario: Fork or postMessage throws
- **GIVEN** a stage job whose `utilityProcess.fork` or `child.postMessage` throws
- **WHEN** the job is started
- **THEN** the job settles with `WORKER_CRASHED`, any already-forked child is killed, and the stage becomes `failed` with the task lock released
