# bili23-login-ui Specification

## Purpose

定义 video2knowledge 桌面客户端内的 B 站登录能力：在界面中一键拉起 `bili23 --no-color login qr`，展示二维码/输出、支持取消与超时，登录成功后只检查 `cookie.json` 是否存在（不读取内容）。

## Requirements

### Requirement: Desktop client can launch the bili23 QR login flow in-app
The renderer SHALL expose a "B 站登录" panel that starts `bili23 --no-color login qr` through a local IPC channel (`bili:loginStart`) instead of only showing a terminal command, SHALL stream sanitized output (including the terminal QR code) into a read-only `<pre>`, SHALL allow cancelling the running login (`bili:loginStop`), and SHALL poll login state (`bili:loginState`) while running. The external process SHALL be launched only from a `utilityProcess` worker (`login-worker.cjs`), never from the main layer directly.

#### Scenario: User starts login from the panel
- **GIVEN** the preload API exposes the four login methods
- **WHEN** the user clicks `login-start`
- **THEN** the client calls `bili:loginStart`, the runner starts the login worker in `login` mode, and the panel shows status and streamed output while `running` is true

#### Scenario: Login produces output and exits successfully
- **GIVEN** the login worker emits `output` chunks and then `{ kind: 'done', ok: true, code: 0 }`
- **WHEN** the runner handles those events
- **THEN** the accumulated output is kept (last 16,000 characters, ANSI/control characters stripped) and the state becomes `running: false, code: 0` with a message prompting a credential check

#### Scenario: User cancels a running login
- **GIVEN** a login is running
- **WHEN** the user clicks `login-stop` (or timeout elapses with `BILI_LOGIN_TIMEOUT_MS = 180_000`)
- **THEN** `{ kind: 'stop' }` is posted to the worker and the state ends with `code: null` for cancel or `code: -2` for timeout

#### Scenario: Login API is unavailable or called from an untrusted origin
- **GIVEN** a renderer without the login API or an IPC sender whose origin is not in the allowlist
- **WHEN** the app renders or a login channel is invoked
- **THEN** the login container is hidden and the IPC call is rejected; without a runner the result is `{ ok: false, code: 'BILI_LOGIN_UNAVAILABLE' }`

### Requirement: Login panel reflects credential file existence without reading it
After a login command exits with code `0`, the renderer SHALL call `bili:checkCredentials`, which SHALL only test whether `cookie.json` exists next to the resolved `bili23` config path (via `bili23 --no-color config path` run from the worker in `config-path` mode, falling back to the per-user default). The client MUST NOT read, import, display, or export Cookie contents.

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
