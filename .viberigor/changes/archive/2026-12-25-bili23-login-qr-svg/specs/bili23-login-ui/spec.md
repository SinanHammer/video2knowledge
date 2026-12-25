# Spec Delta

## Purpose

客户端内的 B 站登录面板：由 worker 直连 B 站扫码登录接口，在界面用标准二维码渲染登录二维码并展示等待扫码/已扫码待确认/已过期/成功/失败状态，扫码成功后把 Cookie 写入 `cookie.json`（与 bili23 一致），仍不读取或展示既有 Cookie 内容。

## MODIFIED Requirements

### Requirement: Desktop client can launch the bili23 QR login flow in-app
The renderer SHALL expose a "B 站登录" panel that starts a QR login through a local IPC channel (`bili:loginStart`) instead of only showing a terminal command, SHALL display the login QR code as a standard QR image (illuminated pattern rendered locally, not terminal character art) together with a status describing the current login phase, SHALL allow cancelling the running login (`bili:loginStop`), refreshing an expired QR code (`bili:loginRefresh`), and SHALL poll login state (`bili:loginState`) while running. The external B 站 login requests SHALL be issued only from a `utilityProcess` worker (`login-worker.cjs`), never from the main layer directly.

#### Scenario: User starts login from the panel
- **GIVEN** the preload API exposes the login methods
- **WHEN** the user clicks `login-start`
- **THEN** the client calls `bili:loginStart`, the runner starts the login worker in `login` mode, and the panel shows the startup status while `running` is true

#### Scenario: QR code is rendered as a standard image
- **GIVEN** the login worker emits `{ kind: 'qr', url, expiresAt }` for a B 站 login URL
- **WHEN** the runner updates state and the panel renders
- **THEN** the panel shows an inline SVG QR code whose modules encode `url`, with a white background and at least a 4-module quiet zone, and the status reports that the user should scan it

#### Scenario: Login phase changes are reflected
- **GIVEN** the login worker is polling the QR status
- **WHEN** the poll reports waiting (`86101`), scanned-awaiting-confirmation (`86090`), expired (`86038`)
- **THEN** the panel status reports the corresponding phase ("等待扫码" / "已扫码，请在手机上确认" / "二维码已过期") without requiring a restart

#### Scenario: Expired QR code is refreshed
- **GIVEN** the login is in the `expired` phase
- **WHEN** the user clicks `login-refresh`
- **THEN** the client calls `bili:loginRefresh`, the worker requests a new QR code, and the panel shows the new QR code with a fresh countdown

#### Scenario: Login succeeds and credentials file is written
- **GIVEN** the user confirms the login on the phone and the poll returns status `0` with a callback URL carrying `SESSDATA`
- **WHEN** the worker handles the success
- **THEN** the worker writes `cookie.json` into the resolved config directory with `SESSDATA`, `bili_jct`, `DedeUserID`, `DedeUserID__ckMd5`, posts `done` with `ok: true, code: 0`, and the runner's state becomes `running: false, code: 0` with a message prompting a credential check

#### Scenario: User cancels a running login
- **GIVEN** a login is running
- **WHEN** the user clicks `login-stop` (or timeout elapses with `BILI_LOGIN_TIMEOUT_MS = 180_000`)
- **THEN** `{ kind: 'stop' }` is posted to the worker and the state ends with `code: null` for cancel or `code: -2` for timeout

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

## ADDED Requirements

### Requirement: Login QR data is fetched from Bilibili's login endpoints by the worker
The `utilityProcess` login worker SHALL fetch the QR login URL and key from `https://passport.bilibili.com/x/passport-login/web/qrcode/generate` and poll `https://passport.bilibili.com/x/passport-login/web/qrcode/poll` with the returned `qrcode_key`, sending browser-like `User-Agent` and `Referer: https://www.bilibili.com/` headers, using HTTPS with a `CONNECT` tunnel when `HTTPS_PROXY`/`HTTP_PROXY` is set in the environment. On HTTP 412 or a non-zero B 站 code, the worker SHALL report a readable failure instead of hanging.

#### Scenario: QR code generation returns URL and key
- **GIVEN** the generate endpoint returns `code: 0` with `url` and `qrcode_key`
- **WHEN** the worker handles the response
- **THEN** it posts `{ kind: 'qr', url, expiresAt }` and starts polling the key every 2 seconds

#### Scenario: Risk control responds 412
- **GIVEN** the generate endpoint responds HTTP 412
- **WHEN** the worker handles the response
- **THEN** it posts `done` with `ok: false`, a readable message mentioning B 站 rejected the request, and stops polling

### Requirement: Cookie file is written in bili23 format
On a successful poll, the worker SHALL write `cookie.json` atomically into the directory of the config path resolved by the runner, using `JSON.stringify(cookies, null, 2)` with UTF-8, containing only `SESSDATA`, `bili_jct`, `DedeUserID`, and `DedeUserID__ckMd5`, and MUST fail without writing if `SESSDATA` is missing. The written file SHALL be readable by `bili23` (same directory and JSON shape as `bili23 login qr`). The client SHALL NOT read an existing `cookie.json` or display any Cookie value.
