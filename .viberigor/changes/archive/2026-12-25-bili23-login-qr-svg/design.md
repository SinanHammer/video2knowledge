# Design

## Context

- 现有实现（归档变更 `2026-12-25-bili23-login-ui`）：worker `src/worker/bili23-login-worker.ts` 以 `utilityProcess` 方式启动，`login` 模式 `spawn('bili23 --no-color login qr')`，把 stdout/stderr 清洗后作为 `chunk` 事件发回 runner；`src/main/bili23-login-runner.ts` 累积到 `output`（最多 16,000 字符）；渲染层 `src/renderer/login-panel.ts` 直接放进 `<pre class="login-output">`。
- 当前故障：Windows 非 TTY 下 `bili23` 的终端二维码走编码回退/ASCII 渲染，输出 `##` 字符画，用户看到“乱码”、不可扫码；面板只有 `running/done`，没有扫码/待确认/过期状态。
- 已核实的事实（2026-12-25）：
  - `GET https://passport.bilibili.com/x/passport-login/web/qrcode/generate?source=main-fe-header&go_url=https%3A%2F%2Fwww.bilibili.com%2F&web_location=333.1007` 返回 `{"code":0,"data":{"url":"https://account.bilibili.com/h5/account-h5/auth/scan-web?...&qrcode_key=<KEY>","qrcode_key":"<KEY>"}}`（实测 200）。
  - 轮询 `GET .../web/qrcode/poll?qrcode_key=<KEY>`，`data.code`：`0` 成功、`86101` 未扫码、`86090` 已扫码待确认、`86038` 已过期；成功时 `data.url` 携带 `SESSDATA`、`bili_jct`、`DedeUserID`、`DedeUserID__ckMd5`。
  - `bili23` 写入的 `cookie.json` 字段集合为 `("SESSDATA", "bili_jct", "DedeUserID", "DedeUserID__ckMd5")`（`src/cli/commands/login.py:63`），目录是 `bili23 --no-color config path` 输出的目录，写法 `json.dump(cookies, f, ensure_ascii=False, indent=2)` + 临时文件 + `os.replace`。
  - 缺 `Referer`/`User-Agent` 时该接口返回 412（之前 412 的根因），必须带浏览器级 `User-Agent` 与 `Referer: https://www.bilibili.com/`。
  - `src/main/index.ts` 已有 `resolveBili23ConfigPath()`（worker 跑 `bili23 --no-color config path`，15s 超时，失败回退 `%USERPROFILE%/AppData/Local/Bili23-Downloader/Bili23-Downloader/config.json`）。
  - `src/main/**` 禁止出现 `node:child_process` 与 `../external`；`src/worker/` 是唯一允许的外部调用出口。
- 规则约束（`.viberigor/rules/project.md`）：外部 `bili23` 只通过命令行调用；应用不读取/导入/显示/导出 Cookie。本变更按用户选择的方案 A 修改这两条口径，在同步阶段更新文档。

## Goals / Non-Goals

**Goals:**

- 二维码在主界面用标准二维码渲染（内联 SVG，白底黑码、带静区、约 240px）。
- 面板状态机：启动中 → 等待扫码（含剩余秒数）→ 已扫码待确认 → 已过期（可刷新）→ 登录成功 / 失败（可读原因）；取消与 180s 超时语义保留。
- 登录完成后写好 `cookie.json`（与 `bili23` 一致的目录和字段），`bili:checkCredentials` 仍只查存在性。
- 不破坏既有 IPC 契约、`src/main` 边界约束与打包白名单。

**Non-Goals:**

- 不做短信登录、密码登录、已有 Cookie 导入界面。
- 不读取/解析/显示/修改用户已有的 `cookie.json`（仅本次扫码成功后写入）。
- 不改 `bili23` 的 `parse`/`download`/环境检查等其它阶段。
- 不绕过 B 站风控（不做验证码、不做多账号池、不做自动重试风暴）。

## Impact Analysis

- **Direct changes**:
  - `src/external/bili-login-client.ts`（新增）：`generateQrCode()`、`pollQrCode(key)`、`parseLoginCookies(url)`、`writeCookieFile(dir, cookies)`，以及内部 `requestJson`（含代理隧道）。统一 `User-Agent`/`Referer`；超时与 412/网络错误映射成稳定错误码。
  - `src/shared/login-contracts.ts`：`LoginWorkerEvent` 扩为 `{ kind: 'qr', url, expiresAt }`、`{ kind: 'status', status }`、`{ kind: 'done', ok, code, cancelled?, message? }`；新增 `LoginPhase`、`BILI_LOGIN_QR_TTL_MS = 180_000`、`BILI_LOGIN_POLL_MS = 2_000`；新增 `LoginWorkerCommand = { kind: 'start', cookieDir } | { kind: 'stop' } | { kind: 'refresh' }`。
  - `src/worker/bili23-login-worker.ts`：`login` 模式不再 spawn `bili23`。收到 `start` 后调 `generateQrCode` → post `qr` → 每 2s `pollQrCode` → 状态变化才 post `status` → 成功时 `writeCookieFile(cookieDir, cookies)` 后 post `done {ok:true, code:0}`；收到 `refresh` 重新生成二维码（仅 `expired` 或手动）；收到 `stop` 停止并 post `done {cancelled:true}`。`config-path` 模式不变（仍 spawn `bili23 --no-color config path`）。
  - `src/main/bili23-login-runner.ts`：`Bili23LoginState` 增加 `phase: LoginPhase`、`qrUrl: string | null`、`expiresAt: number | null`；`start()` 里 `deps.configPath()` 异步解析目录后 post `{kind:'start', cookieDir}`；新增 `refresh()`（post `{kind:'refresh'}`）；`checkCredentials` 不变。
  - `src/main/ipc.ts` + `src/preload/index.ts`：新增 `bili:loginRefresh` 通道与 `refreshBiliLogin()` preload 方法（同一 `trusted(event)` 检查）。
  - `src/renderer/login-panel.ts` + `src/renderer/styles.css`：二维码卡片（内联 SVG）、状态文案、倒计时、刷新按钮、失败提示；原始日志折叠到 `<details>`。
  - `package.json`：新增 `qrcode`（及类型声明）。
- **Upstream / downstream and interfaces**：preload 原四个方法签名不变；新增 `refreshBiliLogin`。`LoginState` 新增字段带默认值。
- **Existing data and state**：`cookie.json`（本次写入，沿用 bili23 格式）；无 `task.json`/`settings.json` 变更。

## Decisions

- **D1 二维码渲染**：渲染层用 `qrcode` npm 包（纯 JS）生成内联 SVG（`toString(url, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' })`），不走 Canvas/图片文件。用户已确认新增该依赖。
- **D2 配置目录传递**：runner 在 `start()` 里用 `deps.configPath()`（已有异步，失败回退默认路径）得到 `config.json` 的路径，取 `dirname` 作为 `cookieDir`，post `{kind:'start', cookieDir}` 给 worker；worker 等 `start` 才生成二维码。缺 `deps.configPath` 时用与 `checkCredentials` 相同的默认路径。
- **D3 worker 写 `cookie.json`**：`src/main` 不做敏感写盘。worker 经 `src/external/bili-login-client.ts` 的 `writeCookieFile()` 写 `utf-8` JSON（`JSON.stringify(cookies, null, 2)`）、临时文件 + `rename` 原子替换。字段取 `SESSDATA`/`bili_jct`/`DedeUserID`/`DedeUserID__ckMd5`，`SESSDATA` 缺失即失败；写完后清空内存里的 cookie 值。
- **D4 过期与刷新**：`expiresAt = now + BILI_LOGIN_QR_TTL_MS`；轮询遇 `86038` 或到 `expiresAt` → post `status: 'expired'` 并停止轮询；面板显示「二维码已过期」+「刷新二维码」→ `bili:loginRefresh` → worker 重新 `generate` → 新 `qr` 事件。整体 180s 超时仍由 runner 既有定时器控制，刷新不重置整体超时。
- **D5 状态与输出**：`LoginState.output` 保留但不作主视图（`<details>` 排障日志：generate 失败、HTTP 状态、轮询摘要），绝不包含 cookie 值；`message` 显示当前 phase 中文文案。
- **D6 IPC**：新增 `bili:loginRefresh`（`trusted(event)`，缺 runner 同样 `BILI_LOGIN_UNAVAILABLE`）。preload 新增 `refreshBiliLogin`；`app.ts` 的 `renderLoginPanel` 调用不变，`LoginApi` 新增可选 `refreshBiliLogin?`。
- **D7 测试**：`tests/unit/bili23-login-worker.test.ts` 改为 mock `src/external/bili-login-client.ts`（不再断言 spawn）；新增 `tests/unit/bili-login-client.test.ts`（generate/poll/parse cookies/写文件/412 映射/代理隧道分支，注入请求函数与 env）；`tests/unit/bili23-login-runner.test.ts` 更新 state 形状；`tests/unit/renderer-login-panel.test.ts` 断言 `<svg>` 存在、状态文案切换、刷新按钮；`tests/integration/external-boundary.test.ts` 确认 `src/main` 不含 http/fetch。
- **D8 网络与代理**：`src/external/bili-login-client.ts` 用 Node 内置 `https`/`http`，不引入运行时依赖。`requestJson(url, {headers, timeoutMs})`：若 `HTTPS_PROXY`/`https_proxy`/`HTTP_PROXY`/`http_proxy` 存在，对该代理发 `CONNECT host:443`，成功后 `tls.connect({socket, servername})` 在 tunnel 上发 HTTPS 请求；无代理时直连 `https.request`。请求头固定 Chrome 桌面 UA 常量、`Referer: https://www.bilibili.com/`、`Accept: application/json`；超时 10s；HTTP 412 映射 `BILI_LOGIN_RISK_CONTROL`。
- **D9 状态流转**：`idle → starting → waiting ↔ scanned → succeeded | expired | failed | cancelled`。轮询 `86101`→`waiting`，`86090`→`scanned`（仅变更时发），`86038`→`expired`，`0`→`succeeded`。

## Compatibility

- preload API 原四个方法不变；新增 `refreshBiliLogin`。
- `LoginState` 新字段带默认值（`phase: 'idle'`, `qrUrl: null`, `expiresAt: null`）。
- `cookie.json` 格式与 `bili23` 兼容（同字段、同目录、同缩进）。
- 无数据库/迁移。

## Regression Scope

- 环境检查阶段（`bili23 --version` / `config path` / `cookie.json` 存在性）与 `probeBili23ConfigPath` 不变。
- `bili:checkCredentials`、`UNTRUSTED_SENDER`、`BILI_LOGIN_UNAVAILABLE`、`BILI_LOGIN_CHECK_FAILED` 行为不变。
- 打包白名单（asar 条目）与 `npm run make`。

## Rollback

- 删除 `src/external/bili-login-client.ts`，把 worker 恢复为 `spawn('bili23 --no-color login qr')`，回退 `login-contracts.ts`/`login-panel.ts`/`styles.css`/`ipc.ts`/`preload/index.ts`/`package.json` 到变更前提交；`cookie.json` 无需回退（与 bili23 格式一致）。验证：`npm test` 与 `npm run make`。

## Risks / Trade-offs

- **B 站接口变更/风控** → 错误可读化（412 提示“B 站拒绝了请求”），不自动重试风暴。
- **Cookie 写盘权限** → 临时文件 + rename 原子写；Windows 不设权限位；失败报 `phase: 'failed'`。
- **代理** → 已确认用 Node https + `CONNECT` 隧道读取 `HTTPS_PROXY`/`HTTP_PROXY`，无代理直连；本机两种都实测 200。
- **依赖新增** → `qrcode` 一个纯 JS 包进渲染层产物；`portable-package` 的 asar 白名单不受影响（渲染层产物在 `.vite/renderer/` 下）。

## Open Questions

无（依赖与代理两个问题用户已确认）。

## Checkpoints

- 阶段 3 任务清单确认后开始实现。
