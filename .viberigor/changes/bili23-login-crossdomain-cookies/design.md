# Design

## Context

- 相关经验：`archive/2026-12-25-bili23-login-qr-svg/`（worker 直连 `passport.bilibili.com` 的 generate/poll；`utilityProcess` 消息需解包 `{ data, ports }` 信封）与 `archive/2026-12-25-bili23-login-ui/`。
- 现状：`src/external/bili-login-client.ts` 的 `pollQrCode` 在 `data.code === 0` 时只调用 `parseLoginCookies(data.url)`，从 URL 查询参数取 `SESSDATA` 等 4 个字段；`writeCookieFile` 缺 `SESSDATA` 抛 `BILI_LOGIN_COOKIE_MISSING`（「登录结果缺少 SESSDATA，未写入 cookie.json。」）。
- B 站 2026-08 起把 WEB 扫码登录成功响应的 `data.url` 从「带 cookie 查询参数的回调链接」改为一次性票据链接 `https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=...`；`SESSDATA`/`bili_jct`/`DedeUserID`/`DedeUserID__ckMd5` 改为在带浏览器 UA 请求该链接时通过 `Set-Cookie` 响应头下发（`poll` 成功响应本身不带 `Set-Cookie`，已实测）。
- `src/main/**` 不能引入 `../external`；外部 HTTP 只在 `src/external/bili-login-client.ts` 与 `src/worker` 内发生，本次不新增出口。

## Goals / Non-Goals

**Goals:**

- `pollQrCode` 同时支持旧格式（URL 带 `SESSDATA=`）与新格式（crossDomain 票据链接 + `Set-Cookie`）。
- 不改变 `cookie.json` 的写入位置、字段、格式、原子性与缺失报错。
- 不引入新运行时依赖、不改 IPC/渲染层/`src/main`。

**Non-Goals:**

- 不跟随 crossDomain 的 3xx 跳转到 `www.bilibili.com`（票据兑换所需的 `Set-Cookie` 在 crossDomain 响应本身）；不做跨站重定向跟随测试。
- 不做多域名探测、不尝试其它登录接口、不做风控绕过。

## Impact Analysis

- **Direct changes**：
  - `src/external/bili-login-client.ts`：
    - `BiliLoginHttpResponse` 新增可选 `setCookie?: string[]`；`requestOnce` 从 `response.headers['set-cookie']` 收集。
    - `requestJson` 保留原 HTTP 状态校验（不再在 crossDomain 请求路径上新增特例）。
    - 新增内部 `parseSetCookieHeaders(setCookie)`（只取 `SESSDATA`/`bili_jct`/`DedeUserID`/`DedeUserID__ckMd5`，首段 `name=value`，`decodeURIComponent` 容错）与 `fetchCrossDomainCookies(callbackUrl, request, env)`：仅当 `callbackUrl` 为 `https:` 且 hostname ∈ {`passport.bilibili.com`, `passport.biligame.com`} 时发出请求；请求复用传入的 `request`（测试可注入）与 `BILI_LOGIN_HEADERS`/10s 超时/`HTTPS_PROXY` 隧道路径；412 → `BILI_LOGIN_RISK_CONTROL`，非 2xx → `BILI_LOGIN_HTTP_ERROR`。
    - `pollQrCode` 成功分支：先 `parseLoginCookies(data.url)`；含 `SESSDATA` 则用之（旧格式）；否则调用 `fetchCrossDomainCookies`。
  - `tests/unit/bili-login-client.test.ts`：新增 4 个用例（crossDomain 兑换成功、非 B 站域名不请求、无 SESSDATA 时返回空 cookies、crossDomain 412 映射）。
- **Upstream / downstream and interfaces**：`PollResult`、`LoginCookies`、`BiliLoginRequest`、`BiliLoginRequestOptions` 不变；`BiliLoginHttpResponse` 新增可选 `setCookie`（仅内部类型，测试 mock 可不提供）。
- **Existing data and state**：无 `task.json`/`settings.json`/`cookie.json` 格式变化；`cookie.json` 仍只由 worker 在本次登录成功后写入。

## Decisions

- **D1 crossDomain 兑换放在 `src/external/bili-login-client.ts` 的 `pollQrCode` 内**，而不是 worker：worker 不需要知道 B 站响应格式差异；现有 worker 单测 mock 的是 `pollQrCode` 返回 `PollResult`，不受影响。
- **D2 允许域名白名单**：只请求 `passport.bilibili.com` / `passport.biligame.com` 的 HTTPS 链接；其它 `data.url` 不发起请求且返回空 cookies（避免把票据发给非 B 站主机；也避免意外外连）。
- **D3 不做跨站跳转跟随**：`requestOnce` 目前不跟随 3xx（解析 JSON 得到 `null`）；crossDomain 模拟有效票据实测返回 302 到 `www.bilibili.com` 且**无 `Set-Cookie`**，有效票据的兑换由真实登录触发，不在本变更的自动化复现范围；`Set-Cookie` 在 crossDomain 响应头本身。`fetchCrossDomainCookies` 对 `status < 300` 视为成功并解析 `setCookie`，`300–399` 由 `requestJson` 现有 2xx 校验映射为 `BILI_LOGIN_HTTP_ERROR`（真实场景不会走到）。
- **D4 报错与日志**：兑换失败抛出与现有 `BILI_LOGIN_*` 同族的可读错误，由 worker 现有 `catch` 转成 `done{ok:false,message}`（「查询扫码状态失败：…」）；不打印 cookie 值或 ticket。若兑换成功但响应无 `SESSDATA`，`pollQrCode` 返回 `succeeded` + 已有 cookies，由 `writeCookieFile` 抛 `BILI_LOGIN_COOKIE_MISSING`（保留用户看到的错误文案作为兜底）。
- **D5 `parseLoginCookies` 保持导出与旧行为**，新增逻辑不改变旧格式解析结果。

## Compatibility

- IPC/通道/状态机/渲染层不变；`cookie.json` 格式、目录、字段不变。
- `requestJson` 行为不变（HTTP 412/非 2xx/网络错误映射不变）。
- `BiliLoginHttpResponse.setCookie` 可选，旧测试 mock 无需改动。

## Regression Scope

- `tests/unit/bili23-login-worker.test.ts`（mock `pollQrCode`）与 `tests/unit/bili-login-client.test.ts` 全部通过。
- `tests/integration/external-boundary.test.ts`（`src/main` 不新增外部出口）、`tests/integration/portable-package.test.ts`（asar 白名单不变）。
- 打包版启动并进入 `waiting` 面板（Playwright，同执行段 15 方式）。

## Rollback

回退本次 `src/external/bili-login-client.ts` 与 `tests/unit/bili-login-client.test.ts` 的改动（`git revert` 对应提交）即可恢复旧行为；`cookie.json` 无需回退。

## Risks / Trade-offs

- **B 站接口再次变更** → 兑换失败时抛可读错误，不写 `cookie.json`，用户可重试。
- **crossDomain 请求跟随/不跟随** → 已按实测选择不跟随跳转；若 B 站未来改为在跳转后下发 cookie，需要再调整（范围外，记录在 knowledge）。
- **票据泄漏** → 只在白名单主机上发起请求；不写日志。

## Open Questions

无。

## Checkpoints

- 单任务 L2：单测 → 实现 → 全量测试/lint/typecheck/make → 规格同步 → 归档。
