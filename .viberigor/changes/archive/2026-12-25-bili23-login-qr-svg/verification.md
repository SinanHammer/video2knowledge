# Verification

- Date: 2026-12-25
- Change: `bili23-login-qr-svg`
- Branch: current working branch (no worktree)

## Verification Results

| Item | Command | Result |
|---|---|---|
| Unit tests | `npx vitest run --reporter=dot` | 37 files, 427 passed, 3 skipped |
| Lint | `npm run lint` | pass (0 errors) |
| Typecheck | `npm run typecheck` | pass |
| Packaging | `npm run make` | pass (zip artifact at `out/make`) |
| Portable package | `VIDEO2KNOWLEDGE_PACKAGING=1 npx vitest run tests/integration/portable-package.test.ts` | 3 passed, 1 skipped |
| Live generate (direct) | `generateQrCode({ env: {} })` | ok, returns `url` + `qrcode_key` |
| Live generate (proxy tunnel) | `generateQrCode()` with `HTTPS_PROXY=http://127.0.0.1:7897` | ok after adding `agent: false`; before fix HTTP 412 |

## Focused Test Evidence

- `tests/unit/login-contracts.test.ts` — 4 tests: constants (`180_000` / `2_000`), event/command unions, phases.
- `tests/unit/bili-login-client.test.ts` — 10 tests: generate headers/URL, 412 → `BILI_LOGIN_RISK_CONTROL`, non-zero code mapping, poll waiting/scanned/expired/succeeded, unknown poll status, poll 412, cookie parsing of the four fields, atomic `cookie.json` write with field filtering, replacement and missing-SESSDATA rejection.
- `tests/unit/bili23-login-worker.test.ts` — 8 tests: `start` → `qr` event, status changes only, success writes `cookie.json` and `done{ok:true,code:0}`, generate failure → readable `done`, `stop` → cancelled and polling halts, `refresh` regenerates, `config-path` mode unchanged, argv mode selection.
- `tests/unit/bili23-login-runner.test.ts` — 19 tests: includes state `phase/qrUrl/expiresAt`, posting `{ kind: 'start', cookieDir }` from `configPath`, `qr`/`status` event mapping, `refresh()` posting `{ kind: 'refresh' }` and resetting QR.
- `tests/unit/renderer-login-panel.test.ts` — 5 tests: inline `<svg>` with `<path>` and white quiet zone, countdown text, scanned/expired phases + refresh button calling `refreshBiliLogin`, success flow triggers `checkBiliCredentials`, collapsed `<details>` log, start failure recovery.
- `tests/integration/ipc-security.test.ts` — updated channel list includes `bili:loginRefresh` and preload `refreshBiliLogin`; untrusted sender rejected.
- `tests/integration/external-boundary.test.ts` — new test: HTTP login client only in `src/external` using `node:https` with `Referer` and `passport.bilibili.com`; `src/main` has no `node:https`/`passport.bilibili.com`; worker imports the client and no longer spawns `login qr`.
- `tests/integration/portable-package.test.ts` — `asarAllowedEntry` extended with `rolldown-runtime-*.cjs` and `login-contracts-*.cjs`; smoke cleanup made retry-tolerant.

## Notes

- Proxy path regression found during live probe: `https.request` with custom `createConnection` needed `agent: false`; without it the proxy-tunneled request got HTTP 412 while direct worked. Fixed in `src/external/bili-login-client.ts` and re-verified live.
- `store`/`task.json` contracts untouched.
- Existing `cookie.json` is not read; `checkCredentials` still only checks existence.
