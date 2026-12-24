# Spec Delta

## MODIFIED Requirements

### Requirement: Supported video identifiers are normalized locally
The application SHALL normalize a BV identifier or supported bilibili.com video URL to `https://www.bilibili.com/video/<BVID>?p=<N>` without using network access, and SHALL expand a `b23.tv` short link through a temporary `bili23` parse probe performed before task creation to obtain the same canonical form.

#### Scenario: BV identifier without episode
- **GIVEN** a configured task root
- **WHEN** the user submits `BV12345678901`
- **THEN** the canonical URL is `https://www.bilibili.com/video/BV12345678901?p=1`

#### Scenario: URL with supported host and episode
- **GIVEN** a configured task root
- **WHEN** the user submits `https://www.bilibili.com/video/BV12345678901?p=2&spm=abc#section`
- **THEN** the canonical URL is `https://www.bilibili.com/video/BV12345678901?p=2`

#### Scenario: Short link is expanded by the probe
- **GIVEN** a configured task root and a `bili23` parse probe that returns the target video's `bvid`
- **WHEN** the user submits `https://b23.tv/<code>?p=2`
- **THEN** the canonical URL is `https://www.bilibili.com/video/<BVID>?p=2`, where the episode number comes from the short link's `p` query parameter
- **AND** a short link without `p` resolves to `p=1`

Short links are recognized only with the `https:` scheme; an `http://b23.tv/...` URL is rejected as an unsupported host.

### Requirement: Unsupported or ambiguous inputs are rejected
The application MUST reject empty input, `av` identifiers, unsupported hosts, multiple `p` parameters, and non-positive `p` values with stable machine-readable error codes. A `b23.tv` short link is accepted and resolved by probe; probe failures return stable link or environment error codes and do not create a task.

#### Scenario: Empty input
- **WHEN** the user submits only whitespace
- **THEN** the application shows `EMPTY_INPUT` and does not create a task

#### Scenario: Short link probe failure
- **GIVEN** the `bili23` parse probe fails (exit 4, exit 6, missing CLI, or unusable JSON)
- **WHEN** the user submits a `b23.tv` URL
- **THEN** the application shows the mapped error code (`LINK_PARSE_FAILED`, `NETWORK_ERROR`, or `BILI23_NOT_FOUND`)
- **AND** no task directory or task record is created

#### Scenario: Invalid short-link episode parameter
- **GIVEN** a `https://b23.tv/<code>` URL with multiple `p` parameters or a non-positive/non-integer `p` value
- **WHEN** the user submits it
- **THEN** the application shows `INVALID_EPISODE` and runs no probe
- **AND** no task directory or task record is created

### Requirement: Task creation writes the initial seven-stage record
After a valid identifier is normalized, the application MUST create `<taskRootPath>/<taskId>/task.json` with schemaVersion 1, all seven stages `pending`, no artifacts, and null media/subtitle/final-note paths.

#### Scenario: Valid task creation
- **WHEN** the user submits `BV12345678901`
- **THEN** the record returned by creation contains the stages `environment`, `link`, `material`, `subtitle`, `package`, `manual`, and `result`
- **AND** each stage has status `pending` and attempt 0 at the moment creation returns, before stage execution begins

### Requirement: Task scaffold performs no external work
Creating a task MUST NOT itself invoke `bili23`, open remote pages, read Bilibili Cookie, process subtitles, create evidence packages, or start business child processes. Stage execution for environment, link and material is separate orchestration behavior that starts after the creation call has returned.

#### Scenario: Creation call performs no external invocation
- **WHEN** the user creates a valid task from a BV identifier or a bilibili.com URL
- **THEN** the creation call itself performs no `bili23` invocation, no prohibited network or child-process call, and no credential access

#### Scenario: Short link probe precedes the record
- **WHEN** the user creates a task from a `b23.tv` URL
- **THEN** the probe runs before any task record or directory exists
- **AND** a failed probe leaves no task directory or task record
