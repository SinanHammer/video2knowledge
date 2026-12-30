# bili23-download Specification

## Purpose

定义通过外部 `bili23` 3.0.0 CLI 驱动 environment 阶段、通过应用内链接客户端完成 link 阶段、通过应用内媒体模块完成 material 阶段的行为：环境探测与凭据预检、链接解析与 `b23.tv` 短链展开的元数据落盘、目标分 P 下载到独立 attempt 目录、产物差集校验与 SHA-256 清单、退出码到稳定错误码的映射，以及失败可见、会话内重试与凭据信任边界。

## Requirements

### Requirement: Environment probe records version and credential precheck
The application SHALL run `bili23 --version` and `bili23 --no-color config path` for the environment stage, record the matched `bili23 <semver>` version in the succeeded stage's message, and MUST determine credential configuration only by checking whether `cookie.json` exists in the config file's directory, without reading any credential file content. When spawning `bili23` fails with `ENOENT`, the stage MUST become `failed` with code `BILI23_NOT_FOUND` and `needsUser:false`, and the error MUST carry single-line install guidance that names the install command `pip install bili23-downloader`, the verification command `bili23 --version` on `PATH`, the login command `bili23 --no-color login qr`, and a retry action; the application MUST NOT download or install `bili23` automatically.

#### Scenario: Version is recorded on success
- **GIVEN** `bili23 --version` exits 0 with output matching `bili23 <semver>`
- **WHEN** the environment stage runs
- **THEN** the stage becomes `succeeded` and its message contains the matched version string

#### Scenario: Credential missing waits for the user
- **GIVEN** version probe succeeds and no `cookie.json` exists next to the config file
- **WHEN** the environment stage runs
- **THEN** the stage becomes `needs_user` with code `CREDENTIALS_MISSING` and a retry action instructing `bili23 --no-color login qr`
- **AND** no credential file content is read

#### Scenario: CLI missing fails with install guidance
- **GIVEN** spawning `bili23` fails with ENOENT
- **WHEN** the environment stage runs
- **THEN** the stage becomes `failed` with code `BILI23_NOT_FOUND` and a single-line `retryAction` containing `pip install bili23-downloader`, `bili23 --version`, `PATH`, `bili23 --no-color login qr` and a retry instruction

#### Scenario: Version output unrecognized
- **GIVEN** `bili23 --version` exits 0 but the output does not match `bili23 <semver>`
- **WHEN** the environment stage runs
- **THEN** the stage becomes `failed` with code `BILI23_VERSION_UNKNOWN`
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

### Requirement: Material downloader fetches the target episode into an isolated attempt directory
The application SHALL download the target episode itself through `src/external/bili-material-client.ts` (the `bili23` 3.0.0 CLI `download` command is not used). It SHALL resolve the config directory via `bili23 --no-color config path`, read `cookie.json` only inside the external layer to authenticate `https://api.bilibili.com` requests, and MUST NOT display, log, or export any Cookie value. It SHALL request `x/web-interface/wbi/view` for the canonical BVID, fail with `DOWNLOAD_FAILED` before requesting playurl or downloading when the view response carries a non-empty `bvid` different from the requested BVID, locate the page whose `page` equals the target episode number (`EPISODE_NOT_FOUND` when absent), request `x/player/wbi/playurl` with `qn=80`, `fnval=4048`, `fnver=0`, `fourk=1`, select the highest available DASH video id at most 80 (preferring `avc1`) and the highest audio id, download the streams over HTTPS from `*.bilivideo.com`/`*.hdslb.com`/`*.bilibili.com` hosts with backup-URL failover and no Cookie header, merge them with the local `ffmpeg` binary into `video.mp4` (`FFMPEG_MISSING` when ffmpeg is unavailable), request subtitle tracks from the WBI-signed `x/player/wbi/v2` endpoint with `bvid` and the target `cid`, verify the player response's `data.cid` equals the target `cid` and its `data.bvid` equals the target `bvid` before trusting any tracks, parse each listed track's `body[{from,to,content}]` using the existing HTTPS subtitle host allowlist, and convert available tracks to SRT files named with `ai-`/`human-` and the language code and write `video.nfo`. When `data.cid` or `data.bvid` is missing or mismatched, when a listed track's subtitle body has no valid cues, or when the maximum cue end time (`lastCueEnd`) is outside `[durationSeconds * 0.5 - 60, durationSeconds + 60]` for a finite positive target page duration, the material stage MUST fail with `SUBTITLE_MISMATCH` and MUST NOT write any `.srt` or `video.nfo`; all listed tracks MUST be validated before any subtitle file is written. When the player response has `code=0` and no subtitle tracks, the material stage SHALL still succeed without subtitle files. Missing or rejected credentials MUST fail with `CREDENTIALS_REQUIRED` (`needsUser:true`); authentication error codes `-101`/`-2`/`-111` from the player API map to `CREDENTIALS_REQUIRED`, network failures map to `NETWORK_ERROR`, disk exhaustion to `DISK_FULL`, and other API/content/download failures to `DOWNLOAD_FAILED`. It MUST NOT download other episodes, danmaku, or cover images. **On retry, a new attempt directory is used. When a retry fails or is cancelled, previous attempt directories and their artifact records are preserved. When a retry succeeds, all previous attempt directories are deleted and their artifact records removed from `task.json.artifacts`; the current attempt's directory, artifact records, and `paths` are preserved.**

#### Scenario: Download targets one episode
- **WHEN** the material stage runs for episode 2
- **THEN** only the page with `page === 2` is downloaded, `source/attempt-001/video.mp4` is produced, valid subtitle tracks become `.srt` files, and `video.nfo` is written
- **AND** no danmaku, cover, or other episode files are produced

#### Scenario: Subtitle request is WBI-signed and identity-verified
- **GIVEN** the material stage runs for a target BVID and `cid`
- **WHEN** it requests subtitle player info
- **THEN** it calls `https://api.bilibili.com/x/player/wbi/v2` with `wts`, `w_rid`, `bvid`, and the target `cid`
- **AND** it requests `/x/player/v2` nowhere
- **AND** `data.cid` and `data.bvid` in the response are verified against the requested values before subtitle tracks are used

#### Scenario: Player identity mismatch fails without writing subtitles
- **GIVEN** the player response has `data.cid` or `data.bvid` missing or different from the requested target
- **WHEN** the material stage processes the response
- **THEN** it fails with `SUBTITLE_MISMATCH`
- **AND** no `.srt` and no `video.nfo` are written for the attempt

#### Scenario: Subtitle duration mismatch fails without writing subtitles
- **GIVEN** the target page duration is 1684 seconds and the subtitle track's last cue ends at 190.62 seconds, or a track ends more than 60 seconds after the target duration
- **WHEN** the material stage validates the subtitle track
- **THEN** it fails with `SUBTITLE_MISMATCH`
- **AND** no `.srt` and no `video.nfo` are written for the attempt

#### Scenario: All tracks are validated before any subtitle is written
- **GIVEN** the player response lists two subtitle tracks and the second track has an empty or duration-mismatched body
- **WHEN** the material stage validates the tracks
- **THEN** it fails with `SUBTITLE_MISMATCH`
- **AND** neither track's `.srt` file is written

#### Scenario: Empty subtitle track list still succeeds
- **GIVEN** the player response has `code=0`, matching `cid`/`bvid`, and no subtitle tracks
- **WHEN** the material stage completes
- **THEN** the stage succeeds with `video.mp4` and `video.nfo` and no `.srt` file

#### Scenario: Subtitle API authentication and network failures surface
- **GIVEN** the player API returns authentication error code `-101`, `-2`, or `-111`
- **WHEN** the material stage requests subtitles
- **THEN** it fails with `CREDENTIALS_REQUIRED` and `needsUser:true`
- **AND** a network failure while requesting the player API or a subtitle URL fails with `NETWORK_ERROR`
- **AND** the stage never reports success silently

#### Scenario: View response BVID mismatch fails early
- **GIVEN** the `x/web-interface/wbi/view` response contains a non-empty `bvid` different from the requested BVID
- **WHEN** the material stage processes the video info
- **THEN** it fails with `DOWNLOAD_FAILED` before requesting playurl or writing any file

#### Scenario: Cookie stays on API hosts
- **GIVEN** the material download makes API, CDN, and subtitle requests
- **WHEN** the requests are built
- **THEN** the `Cookie` header is sent only to `api.bilibili.com` and never to media CDN or subtitle hosts

#### Scenario: Missing credentials waits for login
- **GIVEN** `cookie.json` is missing or lacks a required field
- **WHEN** the material stage runs
- **THEN** the stage fails with `CREDENTIALS_REQUIRED` and `needsUser:true` without reading any Cookie value into logs or task output

#### Scenario: Retry uses a fresh attempt directory
- **GIVEN** attempt-001 failed and its files are marked `partial`
- **WHEN** the material stage is retried and **fails or is cancelled**
- **THEN** the new download writes into `source/attempt-002`
- **AND** the files and manifest entries of attempt-001 are not modified or deleted

- **GIVEN** attempt-001 and attempt-002 failed and their files are marked `partial`
- **WHEN** the material stage is retried and **succeeds** (attempt-003)
- **THEN** the new download writes into `source/attempt-003`
- **AND** `source/attempt-001` and `source/attempt-002` directories are deleted
- **AND** all artifact records with paths matching `source/attempt-001/...`, `source/attempt-001`, `source/attempt-002/...`, `source/attempt-002` are removed from `task.json.artifacts`
- **AND** attempt-003 artifact records and `paths` remain intact
- **AND** non-attempt artifact records (`package/...`, `notes/...`, `result/...`) remain intact
### Requirement: Artifacts are verified by snapshot diff and SHA-256 manifest
The application MUST verify download results by diffing an attempt-directory snapshot taken before the download against the directory afterwards, checking each new file exists and is readable, and recording path, kind, SHA-256 and size in `task.json.artifacts`. A video file MUST be present for material success; subtitle and metadata files are optional and their absence does not fail the stage.

#### Scenario: Manifest written for verified files
- **GIVEN** the diff finds one video, one subtitle and one nfo file, all readable
- **WHEN** verification completes
- **THEN** `task.json.artifacts` contains `current` entries with kind, lowercase-hex SHA-256 and size for each file
- **AND** `paths.source`, `paths.video` and `paths.subtitle` point at the verified attempt files
- **AND** the stage becomes `succeeded`

#### Scenario: Missing video fails the stage
- **GIVEN** the diff finds no video file
- **WHEN** verification completes
- **THEN** the stage becomes `failed` with code `ARTIFACTS_MISSING`
- **AND** files that did appear are recorded as `partial` artifacts

#### Scenario: Subtitle absence still succeeds
- **GIVEN** the diff finds only a video and an nfo file
- **WHEN** verification completes
- **THEN** the stage becomes `succeeded` and `paths.subtitle` remains null

#### Scenario: Unreadable artifact fails the stage
- **GIVEN** a new file cannot be opened for reading
- **WHEN** verification completes
- **THEN** the stage becomes `failed` with code `ARTIFACT_UNREADABLE` and no `current` artifact is written for it
### Requirement: CLI exit codes map to stable error codes and next actions
For remaining `bili23` CLI calls (environment version/config probing), the application MUST map CLI exit codes independently of the specific command: 0 success; 3 `DOWNLOAD_CANCELLED`; 4 `LINK_PARSE_FAILED`; 5 `CREDENTIALS_REQUIRED` with `needs_user` and `bili23 --no-color login qr` guidance; 6 `NETWORK_ERROR`; 7 `DISK_FULL`; 8 `FFMPEG_MISSING`; 9 `CONFIG_ERROR`; 70 or any unknown code `BILI23_OTHER`. Each mapping carries a stable machine code, a user message and a retry action, and the application MUST NOT report success for a non-zero exit.

#### Scenario: Exit 5 waits for login on a remaining CLI call
- **GIVEN** a remaining `bili23` CLI call exits 5
- **WHEN** the stage finishes
- **THEN** the stage becomes `needs_user` with code `CREDENTIALS_REQUIRED` and the login guidance retry action

#### Scenario: Network error maps to NETWORK_ERROR
- **GIVEN** a remaining `bili23` CLI call exits 6
- **WHEN** the stage finishes
- **THEN** the stage becomes `failed` with code `NETWORK_ERROR` and a retry action

#### Scenario: Non-zero exit never reports success
- **GIVEN** any non-zero exit code
- **WHEN** the stage finishes
- **THEN** the stage is `failed` or `needs_user` per the mapping and never `succeeded`
### Requirement: Stage failures are visible, bounded, and retryable in session
The application MUST display stage name, error code, user message and retry action for `failed` and `needs_user` stages; MUST keep `running` only while a stage job executes in an external downloader or `utilityProcess` (the `result` stage validation runs as a pure in-process function and MUST NEVER set `running`); MUST refuse concurrent stage jobs with `STAGE_BUSY` and refuse when a live `task.lock` for the task exists; MUST allow retry when the target stage of environment/link/material/subtitle/package is `pending` (as chain start), `failed` or `needs_user` and all predecessor stages are `succeeded`, with the additional explicit regeneration allowance for `package` when it is `succeeded` (see `subtitle-evidence-package` specification for version rollback behavior), returning `STAGE_NOT_RETRYABLE` otherwise; MUST verify predecessor `current` artifacts by existence, size and SHA-256 before reuse and return `ARTIFACTS_INVALID` after resetting the invalid stage and downstream stages (see `task-recovery`); MUST accept optional `options.subtitleLanguage` on `tasks:retry` for the `subtitle` stage and return `INVALID_SUBTITLE_LANGUAGE` for values outside `auto|zh|en|ja|ko`; MUST mark the stage `failed` with `WORKER_CRASHED` when the worker exits without returning a result or returns a stage mismatch; MUST finish a cancelled stage as `failed` with `DOWNLOAD_CANCELLED` and record the current `material` attempt's files as `partial`; and on application start or explicit recovery MUST normalize residual `running` stages to `failed` with `INTERRUPTED` without auto-resuming (see `task-recovery` for lock normalization). The `STAGE_NOT_AVAILABLE` retry action MUST read "仅环境检查、解析、下载、字幕与任务包阶段可手动执行。".

#### Scenario: Failed stage shows cause and action
- **GIVEN** the material stage failed with a mapped code
- **WHEN** the task detail renders
- **THEN** it shows the stage name, error code, user message and retry action

#### Scenario: Result validation failure shows code and action without running
- **GIVEN** the user submits a result without a valid time anchor
- **WHEN** `results:validateAndComplete` rejects it with `NO_TIME_ANCHOR`
- **THEN** the `result` stage becomes `failed` with `NO_TIME_ANCHOR`, a user message and a retry action, no stage was `running`, and the user can correct the draft and validate again

#### Scenario: Retry channel responses and UI presentation
- **GIVEN** the renderer calls `tasks:retry(taskId, stageName)` or `tasks:retry(taskId, stageName, options)`
- **WHEN** the task ID is invalid, the stage is outside environment/link/material/subtitle/package, the stage cannot be retried, or `options.subtitleLanguage` is invalid
- **THEN** the handler returns `{ ok: false, code, message }` with `INVALID_TASK_ID`, `STAGE_NOT_AVAILABLE`, `STAGE_NOT_RETRYABLE` or `INVALID_SUBTITLE_LANGUAGE`
- **AND** a successful start returns `{ ok: true, task }`
- **AND** the task detail renders Chinese stage status labels for all five chain stages, an error region for `STAGE_BUSY` and other failures, a start/retry button only when predecessors have succeeded, and the stage `startedAt` while running

#### Scenario: Chain continues into subtitle and package
- **GIVEN** the link stage is retried from `failed`
- **WHEN** it succeeds
- **THEN** material starts automatically, followed by subtitle and package while each succeeds

#### Scenario: Regeneration of a succeeded package
- **GIVEN** the package stage is `succeeded`
- **WHEN** the user explicitly retries the package stage
- **THEN** the package stage runs again and applies its version-rollback or idempotency rules instead of returning the cached state

#### Scenario: Concurrent jobs are refused
- **GIVEN** a stage job is executing
- **WHEN** another start or retry request arrives
- **THEN** it returns `STAGE_BUSY` and no second job starts

#### Scenario: Retry after external login
- **GIVEN** the environment stage is `needs_user` with `CREDENTIALS_MISSING` and `cookie.json` now exists
- **WHEN** the user retries the environment stage
- **THEN** the environment stage runs again and continues the chain on success

#### Scenario: Retry blocked by unsuccessful predecessor
- **GIVEN** the link stage is `failed` and material is `pending`
- **WHEN** the user retries the material stage
- **THEN** the request returns `STAGE_NOT_RETRYABLE` and no job starts

#### Scenario: Chain continues after a recovered stage
- **GIVEN** the link stage is retried from `failed`
- **WHEN** it succeeds
- **THEN** the material stage starts automatically without another user action

#### Scenario: Worker crash fails the stage and frees the lane
- **GIVEN** the worker process exits without posting a result
- **WHEN** the exit is observed
- **THEN** the stage becomes `failed` with code `WORKER_CRASHED`, the task lock is released and the next start or retry is accepted

#### Scenario: Residual running is normalized on start
- **GIVEN** a task whose material stage is `running` from a previous session
- **WHEN** the application starts
- **THEN** that stage becomes `failed` with code `INTERRUPTED`, any orphan task lock is removed, and no job is auto-started

#### Scenario: Retry reuses verified predecessors and rejects tampered ones
- **GIVEN** a task whose `material` succeeded with a recorded `current` artifact SHA-256
- **WHEN** the user retries `subtitle` while the video file matches, and again after the video bytes were changed
- **THEN** the first request starts `subtitle`; the second returns `ARTIFACTS_INVALID`, resets `material`/`subtitle`/`package` to `pending` and starts no job

#### Scenario: Cancelled stage is failed with partial artifacts
- **GIVEN** `material` is running
- **WHEN** the user cancels it via `tasks:cancelStage`
- **THEN** `material` becomes `failed` with `DOWNLOAD_CANCELLED`, the current attempt's files are `partial`, the chain stops before `subtitle`, and the task lock is released

### Requirement: Credentials and CLI output stay at the trust boundary
The application MUST NOT read, import, display or export Cookie or credential content, MUST NOT treat stderr output as evidence of success, and when a stage fails MUST limit embedded diagnostics to at most the last non-empty stderr line truncated to 200 characters with control characters removed and lines containing cookie or credential identifiers dropped.

#### Scenario: Credential file content is never read
- **WHEN** the environment, link or material stage runs
- **THEN** no file read targets the content of `cookie.json` or any credential file
- **AND** task records, logs and error messages contain no credential content

#### Scenario: Diagnostics are sanitized
- **GIVEN** a failed call whose stderr ends with a line containing a cookie identifier after a longer traceback
- **WHEN** the error message is composed
- **THEN** the embedded diagnostic is the last non-empty line that survives filtering, truncated to 200 characters with control characters removed

#### Scenario: Success is judged by exit code and artifacts only
- **GIVEN** a successful download whose stderr contains warnings
- **WHEN** the stage finishes with exit 0 and verified artifacts
- **THEN** the stage becomes `succeeded` regardless of stderr content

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

### Requirement: Environment probe checks config and cookie existence with login guidance
The application SHALL check only for the existence of `bili23`'s `config.json` and `cookie.json` during the environment probe without reading their content. When `config.json` is missing, the probe SHALL first initialize it by running `bili23 --no-color config set video_quality_id 80` (so bili23 persists its own schema defaults); if initialization still leaves `config.json` missing or fails, the stage SHALL become `failed` with code `CONFIG_ERROR` (`needsUser:false`) and `retryAction` instructing the user to run `bili23 --no-color login qr` to initialize configuration and log in; when `cookie.json` is missing, the stage SHALL report `CREDENTIALS_MISSING` with `needsUser:true` and the same login command.

#### Scenario: bili23 config file is missing
- **GIVEN** `bili23 --version` and `bili23 --no-color config path` succeed but the reported `config.json` file does not exist
- **WHEN** the environment probe runs
- **THEN** it runs `bili23 --no-color config set video_quality_id 80`, and if that creates `config.json` the probe succeeds; if initialization fails or the file is still missing the stage becomes `failed` with code `CONFIG_ERROR` whose `retryAction` includes `bili23 --no-color login qr`, and no credential file content is read

#### Scenario: Cookie file is missing
- **GIVEN** `config.json` exists but `cookie.json` does not
- **WHEN** the environment probe runs
- **THEN** the stage becomes `needs_user` with code `CREDENTIALS_MISSING` whose `retryAction` includes `bili23 --no-color login qr`

### Requirement: Material download refreshes WBI keys and falls back to config
The material downloader SHALL fetch current WBI keys from `https://api.bilibili.com/x/web-interface/nav` (the nav response may report business code `-101` while still carrying `data.wbi_img`) to sign its `x/web-interface/wbi/view`, `x/player/wbi/playurl`, and `x/player/wbi/v2` requests, falling back to `img_key`/`sub_key` already stored in bili23's `config.json` resolved by `bili23 --no-color config path` when nav is unavailable. The environment probe and link stage MUST NOT fetch WBI keys, read, modify, or display `cookie.json` content, or display config values.

#### Scenario: Material download signs API requests with WBI keys
- **GIVEN** the material stage runs for a target episode
- **WHEN** it requests video info, playurl, and subtitle player info
- **THEN** all three `api.bilibili.com` URLs contain `wts` and `w_rid` signed with keys obtained from nav (or the `config.json` fallback)
- **AND** the subtitle player-info request carries `bvid` and the target `cid`

#### Scenario: Link stage does not touch WBI keys or bili23 config
- **GIVEN** `config.json` exists without `img_key` or `sub_key`
- **WHEN** the link stage or short-link probe runs
- **THEN** the application does not fetch nav WBI keys and does not modify `config.json`
