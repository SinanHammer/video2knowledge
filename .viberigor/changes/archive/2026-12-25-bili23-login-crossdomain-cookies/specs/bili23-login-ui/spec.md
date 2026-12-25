## MODIFIED Requirements

### Requirement: Cookie file is written in bili23 format
On a successful poll, the worker SHALL obtain the login cookies from the poll response and then write `cookie.json` atomically into the directory of the config path resolved by the runner, using `JSON.stringify(cookies, null, 2)` with UTF-8, containing only `SESSDATA`, `bili_jct`, `DedeUserID`, and `DedeUserID__ckMd5`, and MUST fail without writing if `SESSDATA` is missing. When the success `data.url` carries the cookies in its query string (legacy format), the worker SHALL parse them from the URL; when `data.url` is a Bilibili `crossDomain` ticket link (`https://passport.biligame.com/...` or `https://passport.bilibili.com/...`) without `SESSDATA=`, the worker SHALL request that link with the same browser headers and read the four cookie fields from the `Set-Cookie` response headers, refusing to request any other host. The written file SHALL be readable by `bili23` (same directory and JSON shape as `bili23 login qr`). The client SHALL NOT read an existing `cookie.json` or display any Cookie value.

#### Scenario: Legacy callback URL carries cookies in the query string
- **GIVEN** the poll returns `data.code: 0` with `data.url` containing `SESSDATA=...`
- **WHEN** the worker handles the success
- **THEN** it parses the four cookie fields from the URL query string without any further request

#### Scenario: crossDomain ticket link delivers cookies via Set-Cookie
- **GIVEN** the poll returns `data.code: 0` with `data.url` = `https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=...`
- **WHEN** the worker handles the success
- **THEN** it requests that URL with browser-like `User-Agent`/`Referer` headers (through the configured HTTPS proxy tunnel when set), parses `SESSDATA`, `bili_jct`, `DedeUserID`, `DedeUserID__ckMd5` from the `Set-Cookie` response headers, and writes `cookie.json` as above

#### Scenario: Unexpected crossDomain host is not requested
- **GIVEN** the poll returns `data.code: 0` with `data.url` pointing at a host other than `passport.bilibili.com` or `passport.biligame.com`
- **WHEN** the worker handles the success
- **THEN** no request is made to that URL, the cookies are empty, and `writeCookieFile` fails with `BILI_LOGIN_COOKIE_MISSING` without writing `cookie.json`

#### Scenario: crossDomain exchange is rate-limited
- **GIVEN** the crossDomain ticket URL responds HTTP 412
- **WHEN** the worker handles the success
- **THEN** the poll rejects with `BILI_LOGIN_RISK_CONTROL` and the worker reports a readable failure without writing `cookie.json`
