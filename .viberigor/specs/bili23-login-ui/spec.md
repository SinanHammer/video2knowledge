# bili23-login-ui Specification

## Purpose

定义 video2knowledge 桌面客户端内的 B 站登录能力：由 `src/worker`（经 `src/external/bili-login-client.ts`）直接调用 B 站扫码登录接口 `passport.bilibili.com` 的 `qrcode/generate` 与 `qrcode/poll`，在界面用渲染层 `qrcode` 包画标准内联 SVG 二维码，展示等待扫码/已扫码待确认/已过期/成功/失败状态，支持取消、180 秒超时与过期刷新；扫码成功后把本次登录返回的 `SESSDATA`、`bili_jct`、`DedeUserID`、`DedeUserID__ckMd5` 原子写入 `cookie.json`（与 `bili23` 同目录同格式）。登录后只检查 `cookie.json` 是否存在，不读取、导入、显示或导出既有 Cookie 内容。

## Requirements

### Requirement: Desktop client can launch the bili23 QR login flow in-app
The renderer SHALL expose a "B 站登录" panel that starts a QR login through a local IPC channel (`bili:loginStart`) instead of only showing a terminal command, SHALL display the login QR code as a standard QR image (inline SVG generated locally from the login URL, not terminal character art) together with a status describing the current login phase, SHALL allow cancelling the running login (`bili:loginStop`), refreshing an expired QR code (`bili:loginRefresh`), and SHALL poll login state (`bili:loginState`) while running. The B 站 login requests SHALL be issued only from a `utilityProcess` worker (`login-worker.cjs`), never from the main layer directly.

#### Scenario: User starts login from the panel
- **GIVEN** the preload API exposes the login methods
- **WHEN** the user clicks `login-start`
- **THEN** the client calls `bili:loginStart`, the runner starts the login worker in `login` mode, posts `{ kind: 'start', cookieDir }` after resolving the config directory, and the panel shows the startup status (`phase: 'starting'`) while `running` is true

#### Scenario: QR code is rendered as a standard image
- **GIVEN** the login worker emits `{ kind: 'qr', url, expiresAt }` for a B 站 login URL
- **WHEN** the runner updates state (`phase: 'waiting'`, `qrUrl: url`, `expiresAt`) and the panel renders
- **THEN** the panel shows an inline SVG QR code whose modules encode `url`, with a white background and at least a 4-module quiet zone, plus a countdown of the remaining validity

#### Scenario: Login phase changes are reflected
- **GIVEN** the login worker is polling the QR status every 2 seconds
- **WHEN** the poll reports waiting (`86101`), scanned-awaiting-confirmation (`86090`), or expired (`86038`)
- **THEN** the runner posts the matching `status` event and the panel reports the corresponding phase ("等待扫码" / "已扫码，请在手机上确认" / "二维码已过期") without requiring a restart

#### Scenario: Expired QR code is refreshed
- **GIVEN** the login is in the `expired` phase
- **WHEN** the user clicks `login-refresh`
- **THEN** the client calls `bili:loginRefresh`, the worker requests a new QR code, and the panel shows the new QR code with a fresh countdown; the overall 180-second timeout is not reset

#### Scenario: Login succeeds and credentials file is written
- **GIVEN** the user confirms the login on the phone and the poll returns `data.code: 0` with a callback URL carrying `SESSDATA`
- **WHEN** the worker handles the success
- **THEN** the worker writes `cookie.json` into the resolved config directory with `SESSDATA`, `bili_jct`, `DedeUserID`, `DedeUserID__ckMd5` (only those fields, `JSON.stringify(cookies, null, 2)`, atomic replace), posts `done` with `{ ok: true, code: 0 }`, and the runner's state becomes `running: false, code: 0, phase: 'succeeded'`; the panel calls `bili:checkCredentials`, hides the QR card, clears the countdown, and keeps the success message visible

#### Scenario: User cancels a running login
- **GIVEN** a login is running
- **WHEN** the user clicks `login-stop` (or timeout elapses with `BILI_LOGIN_TIMEOUT_MS = 180_000`)
- **THEN** `{ kind: 'stop' }` is posted to the worker and the state ends with `phase: 'cancelled', code: null` for cancel or `phase: 'failed', code: -2` for timeout

#### Scenario: Login API is unavailable or called from an untrusted origin
- **GIVEN** a renderer without the login API or an IPC sender whose origin is not in the allowlist
- **WHEN** the app renders or a login channel is invoked
- **THEN** the login container is hidden and the IPC call is rejected; without a runner the result is `{ ok: false, code: 'BILI_LOGIN_UNAVAILABLE' }`

### Requirement: Login panel reflects credential file existence without reading it
After the login succeeds (`code === 0`), the renderer SHALL call `bili:checkCredentials`, which SHALL only test whether `cookie.json` exists next to the resolved `bili23` config path (via `bili23 --no-color config path` run from the worker in `config-path` mode, falling back to the per-user default). The client MUST NOT read, import, display, or export existing Cookie contents; the only Cookie content the client handles is what the current QR login returns from B 站, which it writes to `cookie.json` and must not retain, log, or display.

#### Scenario: Credentials file exists after login
- **GIVEN** `cookie.json` exists in the config directory
- **WHEN** the panel checks credentials
- **THEN** the result is `{ ok: true, configured: true }` and the status text reports that login credentials were detected

#### Scenario: Config-path worker fails
- **GIVEN** the `config-path` worker fails or times out
- **WHEN** `resolveBili23ConfigPath` runs
- **THEN** it falls back to `%USERPROFILE%/AppData/Local/Bili23-Downloader/Bili23-Downloader/config.json` and the existence check still uses only `fileExists`

#### Scenario: Credential check throws
- **GIVEN** the runner's `checkCredentials` rejects
- **WHEN** `bili:checkCredentials` handles the call
- **THEN** the response is `{ ok: false, code: 'BILI_LOGIN_CHECK_FAILED' }`

### Requirement: Login QR data is fetched from Bilibili's login endpoints by the worker
The `utilityProcess` login worker SHALL fetch the QR login URL and key from `https://passport.bilibili.com/x/passport-login/web/qrcode/generate` and poll `https://passport.bilibili.com/x/passport-login/web/qrcode/poll` with the returned `qrcode_key`, sending browser-like `User-Agent` and `Referer: https://www.bilibili.com/` headers, using Node `https` with a `CONNECT` tunnel (and `agent: false`) when `HTTPS_PROXY`/`HTTP_PROXY` is set in the environment. On HTTP 412 or a non-zero B 站 code, the worker SHALL report a readable failure instead of hanging.

#### Scenario: QR code generation returns URL and key
- **GIVEN** the generate endpoint returns `code: 0` with `url` and `qrcode_key`
- **WHEN** the worker handles the response
- **THEN** it posts `{ kind: 'qr', url, expiresAt: now + 180_000 }` and polls the key every 2 seconds

#### Scenario: Risk control responds 412
- **GIVEN** the generate endpoint responds HTTP 412
- **WHEN** the worker handles the response
- **THEN** it posts `done` with `ok: false`, a readable message mentioning B 站 rejected the request (HTTP 412), and stops polling

### Requirement: Cookie file is written in bili23 format
On a successful poll, the worker SHALL obtain the login cookies from the poll response and then write `cookie.json` atomically into the directory of the config path resolved by the runner, using `JSON.stringify(cookies, null, 2)` with UTF-8, containing only `SESSDATA`, `bili_jct`, `DedeUserID`, and `DedeUserID__ckMd5`, and MUST fail without writing if `SESSDATA` is missing. When the success `data.url` carries the cookies in its query string (legacy format), the worker SHALL parse them from the URL; when `data.url` is a Bilibili `crossDomain` ticket link (`https://passport.biligame.com/...` or `https://passport.bilibili.com/...`) without `SESSDATA=`, the worker SHALL request that link with the same browser headers (and the same HTTPS proxy tunnel when configured), accept both 2xx and 3xx responses without following redirects (a valid ticket answers 302 with the cookies on that response), and read the four cookie fields from the `Set-Cookie` response headers, refusing to request any other host. The written file SHALL be readable by `bili23` (same directory and JSON shape as `bili23 login qr`). The client SHALL NOT read an existing `cookie.json` or display any Cookie value.

#### Scenario: Legacy callback URL carries cookies in the query string
- **GIVEN** the poll returns `data.code: 0` with `data.url` containing `SESSDATA=...`
- **WHEN** the worker handles the success
- **THEN** it parses the four cookie fields from the URL query string and writes `cookie.json` without any further request

#### Scenario: crossDomain ticket link delivers cookies via Set-Cookie
- **GIVEN** the poll returns `data.code: 0` with `data.url` = `https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=...`
- **WHEN** the worker handles the success
- **THEN** it requests that URL with browser-like `User-Agent`/`Referer` headers, treats a 302 (or any 2xx/3xx) response as success without following the redirect, parses `SESSDATA`, `bili_jct`, `DedeUserID`, `DedeUserID__ckMd5` from the `Set-Cookie` response headers, and writes `cookie.json` as above

#### Scenario: Unexpected crossDomain host is not requested
- **GIVEN** the poll returns `data.code: 0` with `data.url` pointing at a host other than `passport.bilibili.com` or `passport.biligame.com`
- **WHEN** the worker handles the success
- **THEN** no request is made to that URL, the cookies are empty, and `writeCookieFile` fails with `BILI_LOGIN_COOKIE_MISSING` without writing `cookie.json`

#### Scenario: crossDomain exchange is rate-limited
- **GIVEN** the crossDomain ticket URL responds HTTP 412
- **WHEN** the worker handles the success
- **THEN** the poll rejects with `BILI_LOGIN_RISK_CONTROL` and the worker reports a readable failure without writing `cookie.json`

### Requirement: Login panel opens from the top navigation bar
The renderer SHALL render a persistent top navigation bar containing the application title `video2knowledge` and the B站 login entry. The login panel SHALL start collapsed and SHALL expand or collapse when the user activates the login entry, while keeping all existing login controls, statuses, and test ids inside the panel. When the login API is unavailable, the login container and entry SHALL be hidden while the navigation bar remains visible.

#### Scenario: Login entry toggles the login panel
- **GIVEN** valid settings and a preload API exposing login methods
- **WHEN** the application renders
- **THEN** the workspace shows a top navigation bar with title `video2knowledge` and a `login-entry` button, and the `login-panel` element is hidden
- **AND** clicking `login-entry` sets the login panel visible and `aria-expanded="true"`, and clicking it again hides the panel and sets `aria-expanded="false"`
- **AND** the login status, QR card, action controls, and log regions keep their existing test ids inside the panel

#### Scenario: Navigation bar remains when login API is absent
- **GIVEN** valid settings and no preload login API
- **WHEN** the application renders
- **THEN** the top navigation bar is visible with the application title
- **AND** the `login-panel-container` is hidden and no login entry is rendered
