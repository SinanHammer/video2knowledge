# Knowledge

- Worker `login` mode no longer spawns `bili23 --no-color login qr`; it calls B 站 `passport.bilibili.com/x/passport-login/web/qrcode/generate` + `/poll` through `src/external/bili-login-client.ts`.
- Generate URL needs `source=main-fe-header&go_url=https%3A%2F%2Fwww.bilibili.com%2F&web_location=333.1007`; headers need a desktop Chrome `User-Agent` and `Referer: https://www.bilibili.com/` or B 站 responds 412.
- Poll `data.code`: `0` success (callback `url` query carries `SESSDATA`/`bili_jct`/`DedeUserID`/`DedeUserID__ckMd5`), `86101` waiting, `86090` scanned-awaiting-confirmation, `86038` expired.
- Proxy tunnel on Node `https`: `createConnection` must be paired with `agent: false`; otherwise requests through `HTTPS_PROXY` get HTTP 412 even though direct works.
- `cookie.json` format matches `bili23` (`_LOGIN_COOKIE_KEYS`, `json.dump(..., ensure_ascii=False, indent=2)`): only the four fields, atomic tmp+rename, directory from `bili23 --no-color config path` (runner resolves and posts it with `{ kind: 'start', cookieDir }`).
- Renderer QR: `qrcode` npm package `QRCode.toString(url, { type: 'svg', margin: 4, errorCorrectionLevel: 'M', width: 220 })` returns a Promise in v1.5; kept inline SVG with white background and quiet zone.
- State machine: runner state gained `phase` (`idle|starting|waiting|scanned|expired|succeeded|failed|cancelled`), `qrUrl`, `expiresAt`; worker sends `qr`/`status`/`done` events; `bili:loginRefresh` + `refreshBiliLogin` added for expired QR regeneration.
- Vite/Rolldown now emits shared chunks `.vite/build/rolldown-runtime-*.cjs` and `.vite/build/login-contracts-*.cjs` because both worker and login-worker import `login-contracts`; both were added to `asarAllowedEntry`.
- `portable-package.test.ts` smoke test `taskkill`s the app then removes the temp dir; on Windows the dir can stay locked briefly, so cleanup retries with delay.
