# Proposal

## Why

用户实测：点击「登录 B 站」扫码并在手机确认后，面板报错「写入 cookie.json 失败：登录结果缺少 SESSDATA，未写入 cookie.json」。

复现：`node` 直连 `https://passport.bilibili.com/x/passport-login/web/qrcode/poll`（`data.code: 0` 的成功响应）后，`data.url` 为 `https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=...`（不含 `SESSDATA=` 查询参数），且成功响应本身不带 `Set-Cookie`；带浏览器 UA 请求该 crossDomain 链接时才由 `Set-Cookie` 头下发 `SESSDATA` / `bili_jct` / `DedeUserID` / `DedeUserID__ckMd5`。

根因（三问）：

- **产生处**：`src/external/bili-login-client.ts` 的 `pollQrCode` 在 `code === 0` 时调用 `parseLoginCookies(data.url)`；B 站 2026-08 起把成功 URL 改为 crossDomain 一次性票据链接（无 cookie 参数），`parseLoginCookies` 返回 `{}`，`writeCookieFile` 校验 `SESSDATA` 不存在而抛错 `BILI_LOGIN_COOKIE_MISSING`。
- **触发条件**：B 站改变登录成功响应格式后必现；此前（以及旧格式的 mock 单测）`data.url` 自带 `SESSDATA=...` 所以不出现。
- **开关**：在 `pollQrCode` 成功分支为「URL 不含 `SESSDATA=`」增加 crossDomain 兑换路径，从 `Set-Cookie` 取 4 个 cookie 后复现消失；把该分支撤掉，单测与真机复现回来。

## Classification

- **Type**: bugfix
- **Level**: L2（C2：改动 `src/external/bili-login-client.ts`、`src/worker` 的登录链路；R2：涉及 B 站账号 Cookie 的获取路径，但写入边界不变——仍只写 `cookie.json`，不读/不显示/不导出）

## What Changes

- `pollQrCode` 的成功分支：`data.url` 含 `SESSDATA=` 时沿用旧 URL 查询参数解析；否则（`https://passport.biligame.com/.../crossDomain?ticket=...`）用与 `generate`/`poll` 相同的请求器（含代理隧道、10s 超时、412/HTTP 错误映射）GET 该链接（**只允许 `passport.bilibili.com` 与 `passport.biligame.com` 主域名，不跟随 3xx 跳转**），把响应 `Set-Cookie` 头解析为 4 个字段并合并。
- `requestJson` 不再统一抛 412，由 `generateQrCode`/`pollQrCode`/crossDomain 请求各自映射 `BILI_LOGIN_RISK_CONTROL`（行为不变，文案不变）。
- 未改动：`cookie.json` 位置/格式/字段/原子写、成功/失败文案、状态机、IPC 契约、渲染层、qr 生成；应用仍不读取既有 cookie。

## Existing Behavior To Preserve

- `bili:loginStart` / `bili:loginStop` / `bili:loginState` / `bili:checkCredentials` 通道与返回外壳不变；`bili:loginRefresh` 不变。
- `writeCookieFile` 只写 `SESSDATA`/`bili_jct`/`DedeUserID`/`DedeUserID__ckMd5`，缺 `SESSDATA` 不写文件并报 `BILI_LOGIN_COOKIE_MISSING`。
- 412 映射为 `BILI_LOGIN_RISK_CONTROL`（「B 站拒绝了登录请求（HTTP 412），请稍后重试。」）；非 2xx 映射 `BILI_LOGIN_HTTP_ERROR`；网络错误映射 `BILI_LOGIN_NETWORK`。
- `src/main/**` 无 `node:child_process`、无 `../external/`；外部请求只在 `src/worker` + `src/external/`。
- 打包白名单 `asarAllowedEntry` 不变。

## Acceptance Criteria

1. 单测：`pollQrCode` 在 `data.url` 为 `https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=xxx` 且 crossDomain 响应带多个 `Set-Cookie` 时，返回 `succeeded` 与合并后的 4 个 cookie（旧的 `data.url` 带 `SESSDATA=` 的用例回归不变）。
2. 单测：crossDomain 响应没有 `Set-Cookie`/`SESSDATA` 时 `pollQrCode` 仍返回 `succeeded`（cookies 为空），上层 `writeCookieFile` 报 `BILI_LOGIN_COOKIE_MISSING` 且不写文件（保留现有错误信息）。
3. 单测：crossDomain URL 不在允许域名（如 `https://evil.example/crossDomain?ticket=x`）时不发起请求、不泄露 ticket（返回空 cookies）。
4. 打包版实测：点「登录 B 站」→ 面板 `waiting`；扫码确认后 `cookie.json` 生成（含 4 个字段）→ 面板 `succeeded`。
5. `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 通过；`tests/integration/portable-package.test.ts` 的 asar 白名单不变。

## Capabilities

### Modified Capabilities

- `bili-login-http-client`：`pollQrCode` 成功分支兼容 B 站 crossDomain 登录成功响应（Set-Cookie 兑换）。
- `bili23-login-ui`：登录成功写 `cookie.json` 的场景在 crossDomain 响应下成立（行为不变，仅数据来源补齐）。

## Source

- 用户在本会话反馈的报错原文：「写入 cookie.json 失败：登录结果缺少 SESSDATA，未写入 cookie.json; 扫码登录后出现这个报错」。
- 外部证据：B 站 2026-08 起网页扫码登录成功响应改为 crossDomain 票据链接 + `Set-Cookie`（公开 PR `jackwener/bilibili-cli#27`）；本机 node 实测 generate/poll 响应与 crossDomain 302/Set-Cookie 行为。

## Impact

- **代码**：`src/external/bili-login-client.ts`（主要）、`tests/unit/bili-login-client.test.ts`。
- **文档/规则**：`.viberigor/specs/bili23-login-ui/spec.md`、`.viberigor/specs/bili-login-http-client/spec.md`（如已有）、归档 `knowledge.md`。
- **数据/安全**：不新增 cookie 读取；crossDomain 请求不跟随跳转、只允许 B 站 passport 主域名、不打印 cookie 值或 ticket。
