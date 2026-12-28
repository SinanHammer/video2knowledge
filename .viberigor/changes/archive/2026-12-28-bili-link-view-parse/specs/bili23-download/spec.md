# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Link stage persists metadata or fails without partial writes
The application SHALL request `https://api.bilibili.com/x/web-interface/view?bvid=<BVID>` anonymously (no Cookie header, fixed User-Agent/Referer/Accept headers) in the link stage and MUST NOT invoke `bili23 parse`. It MUST require `code === 0`, an object `data`, `data.bvid` strictly equal to the requested BVID, non-empty `data.title`, and a non-empty `data.pages` array of objects; the target page is the entry whose `page` equals the requested episode number and MUST have a numeric `cid`, with finite positive duration from that page (or `data.duration` when page duration is absent) and uploader from `data.owner.name` (empty string when absent). A structurally valid `pages` array without the target page (including `p > 1` on a single-page video) MUST fail with `EPISODE_NOT_FOUND`; missing/malformed pages, identity/title mismatch, invalid target fields, HTTP/API failures map to `LINK_PARSE_FAILED`; network failures map to `NETWORK_ERROR`. On success it MUST persist the target video's own `title`, uploader, duration, BVID and requested episode number and mark the stage `succeeded`, without writing partial metadata on failure. `LINK_PARSE_FAILED` guidance MUST tell the user to check link validity/accessibility or use a complete video link containing the target BVID.

#### Scenario: Metadata persisted on success
- **GIVEN** the view response has `code=0`, matching `bvid`, title, owner name, and a target page with valid `cid` and duration
- **WHEN** the link stage runs
- **THEN** `task.json.source` contains the parsed title, uploader, duration and episode number/bvid
- **AND** the stage becomes `succeeded`

#### Scenario: Single-page video no longer depends on bili23 parse
- **GIVEN** `BV1E7wtzaEdq?p=1` has a view response with `pages` containing only page 1, duration 1951, uploader `马克的技术工作坊`
- **WHEN** the link stage runs
- **THEN** the stage succeeds with `bvid=BV1E7wtzaEdq`, `episodeNumber=1`, `durationSeconds=1951` and that uploader
- **AND** no `bili23 parse` invocation occurs

#### Scenario: Collection target uses its own BVID title
- **GIVEN** the input is `https://www.bilibili.com/video/BV1QnPszSEq5?p=1` and the view response is for `BV1QnPszSEq5` with its own title and page 1 duration 1684
- **WHEN** the link stage runs
- **THEN** `task.json.source` records `BV1QnPszSEq5`, its own title, duration 1684, and episode number 1
- **AND** it does not record another collection episode's BVID/title or a collection name

#### Scenario: Multi-part video selects page by number
- **GIVEN** the view response has pages 1, 2, 3 and the requested episode number is 2
- **WHEN** the link stage runs
- **THEN** page 2's duration and `cid` are selected and episode number 2 is persisted
- **AND** requesting an episode number absent from `pages` fails with `EPISODE_NOT_FOUND`

#### Scenario: Invalid view response fails without partial metadata
- **GIVEN** the view response has a BVID mismatch, empty title, missing/empty/malformed `pages`, non-numeric target `cid`, non-positive/missing duration, non-2xx HTTP status, API code other than 0, or invalid JSON
- **WHEN** the link stage runs
- **THEN** the stage becomes `failed` with code `LINK_PARSE_FAILED`
- **AND** `task.json.source` title/uploader/duration remain unchanged

#### Scenario: Network failure maps to NETWORK_ERROR
- **GIVEN** the view request fails to connect or times out
- **WHEN** the link stage runs
- **THEN** the stage becomes `failed` with code `NETWORK_ERROR`
- **AND** no partial metadata is written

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

## REMOVED Requirements

### Requirement: WBI keys are refreshed before parse and for material download
**Reason**: Link stage and short-link probing no longer invoke `bili23 parse`, so syncing WBI keys into `config.json` before parse has no caller; material keeps its own WBI fetch and config fallback.
**Migration**: Material downloader continues to obtain WBI keys from nav with `config.json` fallback; no user action is required and existing `img_key`/`sub_key` values remain untouched.
