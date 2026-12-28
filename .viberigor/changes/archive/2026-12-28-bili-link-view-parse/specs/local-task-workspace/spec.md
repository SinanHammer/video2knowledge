# Spec Delta

## MODIFIED Requirements

### Requirement: Supported video identifiers are normalized locally
The application SHALL normalize a BV identifier or supported bilibili.com video URL to `https://www.bilibili.com/video/<BVID>?p=<N>` without using network access, and SHALL expand a `b23.tv` short link through an application-internal HTTPS redirect probe performed before task creation to obtain the same canonical form. Short-link probing MUST NOT send Cookie, MUST follow at most 5 HTTPS redirects only to `b23.tv` or supported bilibili.com hosts, and MUST derive the BVID from the final `/video/<BV...>` URL. The episode number priority MUST be the short link's explicit `p`, then the redirect URL's `p`, then `1`.

#### Scenario: BV identifier without episode
- **GIVEN** a configured task root
- **WHEN** the user submits `BV12345678901`
- **THEN** the canonical URL is `https://www.bilibili.com/video/BV12345678901?p=1`

#### Scenario: URL with supported host and episode
- **GIVEN** a configured task root
- **WHEN** the user submits `https://www.bilibili.com/video/BV12345678901?p=2&spm=abc#section`
- **THEN** the canonical URL is `https://www.bilibili.com/video/BV12345678901?p=2`

#### Scenario: Short link is expanded by the probe
- **GIVEN** a configured task root and an HTTPS `b23.tv` redirect probe that resolves to a Bilibili video URL with BVID and page
- **WHEN** the user submits `https://b23.tv/<code>?p=2`
- **THEN** the canonical URL is `https://www.bilibili.com/video/<BVID>?p=2`, where the episode number comes from the short link's `p` query parameter
- **AND** a short link without `p` uses the redirect URL's `p`, or `p=1` when the redirect URL has no `p`
- **AND** the probe succeeds only after the anonymous view endpoint confirms the video and target page exist

### Requirement: Unsupported or ambiguous inputs are rejected
The application MUST reject empty input, `av` identifiers, unsupported hosts, multiple `p` parameters, and non-positive `p` values with stable machine-readable error codes. A `b23.tv` short link is accepted and resolved by the application-internal redirect probe; probe failures return stable link, network, or episode error codes and do not create a task.

#### Scenario: Empty input
- **WHEN** the user submits only whitespace
- **THEN** the application shows `EMPTY_INPUT` and does not create a task

#### Scenario: Short link probe failure
- **GIVEN** the `b23.tv` redirect or view probe fails (network failure, non-whitelisted or invalid redirect, missing BVID, invalid view response, or absent target page)
- **WHEN** the user submits a `b23.tv` URL
- **THEN** the application shows the mapped error code (`NETWORK_ERROR` for network/timeout failures, `LINK_PARSE_FAILED` for invalid redirect/view data, or `EPISODE_NOT_FOUND` for an absent target page)
- **AND** no task directory or task record is created

#### Scenario: Invalid short-link episode parameter
- **GIVEN** a `https://b23.tv/<code>` URL with multiple `p` parameters or a non-positive/non-integer `p` value
- **WHEN** the user submits it
- **THEN** the application shows `INVALID_EPISODE` and runs no probe
- **AND** no task directory or task record is created

### Requirement: Task scaffold performs no external work
Creating a task from a BV identifier or complete bilibili.com URL MUST NOT itself invoke `bili23`, open remote pages, read Bilibili Cookie, process subtitles, create evidence packages, or start business child processes. For a `b23.tv` URL, only the pre-record anonymous HTTPS redirect/view probe runs before creation; stage execution for environment, link and material is separate orchestration behavior that starts after the creation call has returned.

#### Scenario: Creation call performs no external invocation
- **WHEN** the user creates a valid task from a BV identifier or a bilibili.com URL
- **THEN** the creation call itself performs no `bili23` invocation, no prohibited network or child-process call, and no credential access

#### Scenario: Short link probe precedes the record
- **WHEN** the user creates a task from a `b23.tv` URL
- **THEN** the anonymous HTTPS redirect/view probe runs before any task record or directory exists
- **AND** a failed probe leaves no task directory or task record

#### Scenario: Creation with an unavailable root returns ROOT_UNAVAILABLE
- **GIVEN** the configured task root directory no longer exists
- **WHEN** the user submits a valid BV identifier
- **THEN** `tasks:create` returns `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` with the stable message and no directory is created
