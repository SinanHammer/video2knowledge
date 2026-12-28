# Spec Delta

## MODIFIED Requirements

### Requirement: WBI keys are refreshed before parse and for material download
Before invoking `bili23 parse`, the application SHALL fetch the current WBI keys from `https://api.bilibili.com/x/web-interface/nav` (the nav response may report business code `-101` while still carrying `data.wbi_img`) and persist `img_key` and `sub_key` into bili23's `config.json` resolved by `bili23 --no-color config path`, preserving all other existing fields via an atomic replace. The environment probe and link-stage sync MUST NOT read, modify, or display `cookie.json` content or display config values. The material downloader SHALL also fetch current WBI keys from the same nav endpoint to sign its video-info (`x/web-interface/wbi/view`), playurl (`x/player/wbi/playurl`), and subtitle player-info (`x/player/wbi/v2`) requests, falling back to `img_key`/`sub_key` already stored in `config.json` when nav is unavailable. If the link-stage nav request or config write fails, it MUST continue invoking bili23 without failing the stage on the sync error itself.

#### Scenario: Missing WBI keys are added before parse
- **GIVEN** `config.json` exists without `img_key` or `sub_key`
- **WHEN** the link stage (or short-link probe) invokes parse
- **THEN** the application fetches nav, writes `img_key` and `sub_key` alongside the existing config fields, and then runs `bili23 --no-color parse "<canonicalUrl>" --json`

#### Scenario: Material download signs API requests with WBI keys
- **GIVEN** the material stage runs for a target episode
- **WHEN** it requests video info, playurl, and subtitle player info
- **THEN** all three `api.bilibili.com` URLs contain `wts` and `w_rid` signed with keys obtained from nav (or the `config.json` fallback)
- **AND** the subtitle player-info request carries `bvid` and the target `cid`

#### Scenario: WBI refresh failure does not block bili23 parse invocation
- **GIVEN** the nav request fails or returns no `wbi_img`
- **WHEN** the link stage invokes parse
- **THEN** the existing `config.json` is left unchanged and bili23 is still invoked so its exit code determines the stage outcome

### Requirement: Link stage persists metadata or fails without partial writes
The application SHALL call `bili23 --no-color parse "<canonicalUrl>" --json` in the link stage. When the input is an HTTPS Bilibili video URL (`www.bilibili.com`, `bilibili.com`, or `m.bilibili.com`, path `/video/<BV...>`) the application MUST extract the input BVID and select the target from the parse result's `episodes` whose `bvid` equals that input BVID, using the requested episode number as a 1-based index within the matching entries; when no episode matches the input BVID it MUST fail with `LINK_PARSE_FAILED`, and when the requested index is out of range (including a single-match video with `p > 1`) it MUST fail with `EPISODE_NOT_FOUND`. For inputs where no BVID can be extracted (such as `b23.tv` short links), a parse result whose episodes contain more than one distinct BVID MUST fail with `LINK_PARSE_FAILED` without guessing; a result with at most one distinct BVID SHALL keep matching episodes by `entry.number`. When the parse result contains multiple distinct BVIDs (a collection), the persisted title MUST be the selected episode's `title`; otherwise it SHALL remain the top-level `title`. On exit 0 with all required episode fields present, it MUST persist title, uploader, duration and the target episode number and bvid into `task.json.source` and mark the stage `succeeded`. It MUST NOT write partial metadata when the parse fails or required fields are missing. `LINK_PARSE_FAILED` guidance MUST tell the user to check network/bili23 configuration and use a complete video link containing the target BVID.

#### Scenario: Metadata persisted on success
- **GIVEN** the parse result contains episodes with `number`, `title`, `duration`, `bvid` and the target episode exists
- **WHEN** the link stage runs
- **THEN** `task.json.source` contains the parsed title, uploader, duration and episode number/bvid
- **AND** the stage becomes `succeeded`

#### Scenario: Collection target is selected by input BVID
- **GIVEN** the input is `https://www.bilibili.com/video/BV1QnPszSEq5?p=1`, the parse result's top-level title is a collection name, and its episodes contain multiple distinct BVIDs with the target BVID at a global `number` other than 1 (for example `number=11`, `duration=1684`)
- **WHEN** the link stage runs
- **THEN** `task.json.source` records the target BVID, its duration, its episode title, and the requested episode number 1
- **AND** it does not record the first collection episode's BVID/title or the collection title

#### Scenario: Multi-part video selects the requested part by input BVID
- **GIVEN** the parse result contains multiple episodes with the input BVID and the requested episode number is 2
- **WHEN** the link stage runs
- **THEN** the second matching episode's duration and BVID are persisted with episode number 2
- **AND** requesting an episode number beyond the matching entries fails with `EPISODE_NOT_FOUND`

#### Scenario: Parse result missing the input BVID fails without guessing
- **GIVEN** the input URL contains a BVID that appears in none of the parsed `episodes`
- **WHEN** the link stage runs
- **THEN** the stage becomes `failed` with code `LINK_PARSE_FAILED`
- **AND** no metadata is written

#### Scenario: Short link to a collection fails without guessing
- **GIVEN** the input cannot yield a BVID (for example a `b23.tv` short link) and the parse result contains episodes with more than one distinct BVID
- **WHEN** the short-link probe or link stage runs
- **THEN** it fails with code `LINK_PARSE_FAILED` whose retry guidance instructs using a complete video link
- **AND** no task is created pointing at an arbitrary collection episode

#### Scenario: Short link to one video keeps existing matching
- **GIVEN** the input cannot yield a BVID and the parse result contains episodes with at most one distinct BVID
- **WHEN** the short-link probe or link stage runs
- **THEN** the episode whose `number` equals the requested episode number is selected and the stage succeeds when fields are valid
- **AND** if no episode has that number it fails with `EPISODE_NOT_FOUND`

#### Scenario: Parse failure leaves metadata unwritten
- **GIVEN** the parse call exits non-zero with code 4, or stdout is not valid JSON, or required fields are missing
- **WHEN** the link stage runs
- **THEN** the stage becomes `failed` with code `LINK_PARSE_FAILED`
- **AND** `task.json.source` title/uploader/duration are unchanged (no partial metadata)

#### Scenario: Unrecognized exit code maps to BILI23_OTHER
- **GIVEN** the parse call exits 70 or another unmapped non-zero code
- **WHEN** the link stage runs
- **THEN** the stage becomes `failed` with code `BILI23_OTHER`

### Requirement: Material downloader fetches the target episode into an isolated attempt directory
The application SHALL download the target episode itself through `src/external/bili-material-client.ts` (the `bili23` 3.0.0 CLI `download` command is not used). It SHALL resolve the config directory via `bili23 --no-color config path`, read `cookie.json` only inside the external layer to authenticate `https://api.bilibili.com` requests, and MUST NOT display, log, or export any Cookie value. It SHALL request `x/web-interface/wbi/view` for the canonical BVID, fail with `DOWNLOAD_FAILED` before requesting playurl or downloading when the view response carries a non-empty `bvid` different from the requested BVID, locate the page whose `page` equals the target episode number (`EPISODE_NOT_FOUND` when absent), request `x/player/wbi/playurl` with `qn=80`, `fnval=4048`, `fnver=0`, `fourk=1`, select the highest available DASH video id at most 80 (preferring `avc1`) and the highest audio id, download the streams over HTTPS from `*.bilivideo.com`/`*.hdslb.com`/`*.bilibili.com` hosts with backup-URL failover and no Cookie header, merge them with the local `ffmpeg` binary into `video.mp4` (`FFMPEG_MISSING` when ffmpeg is unavailable), request subtitle tracks from the WBI-signed `x/player/wbi/v2` endpoint with `bvid` and the target `cid`, verify the player response's `data.cid` equals the target `cid` and its `data.bvid` equals the target `bvid` before trusting any tracks, parse each listed track's `body[{from,to,content}]` using the existing HTTPS subtitle host allowlist, and convert available tracks to SRT files named with `ai-`/`human-` and the language code and write `video.nfo`. When `data.cid` or `data.bvid` is missing or mismatched, when a listed track's subtitle body has no valid cues, or when the maximum cue end time (`lastCueEnd`) is outside `[durationSeconds * 0.5 - 60, durationSeconds + 60]` for a finite positive target page duration, the material stage MUST fail with `SUBTITLE_MISMATCH` and MUST NOT write any `.srt` or `video.nfo`; all listed tracks MUST be validated before any subtitle file is written. When the player response has `code=0` and no subtitle tracks, the material stage SHALL still succeed without subtitle files. Missing or rejected credentials MUST fail with `CREDENTIALS_REQUIRED` (`needsUser:true`); authentication error codes `-101`/`-2`/`-111` from the player API map to `CREDENTIALS_REQUIRED`, network failures map to `NETWORK_ERROR`, disk exhaustion to `DISK_FULL`, and other API/content/download failures to `DOWNLOAD_FAILED`. It MUST NOT download other episodes, danmaku, or cover images, and on retry MUST use a new attempt directory without modifying previous attempt directories.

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
- **WHEN** the material stage is retried
- **THEN** the new download writes into `source/attempt-002`
- **AND** the files and manifest entries of attempt-001 are not modified or deleted
