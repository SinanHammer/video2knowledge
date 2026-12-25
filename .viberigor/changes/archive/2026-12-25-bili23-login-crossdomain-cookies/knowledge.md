modules: login, external-client
tags: bilibili, login, qrcode, crossdomain, set-cookie
---

# Knowledge

- 现象：B 站扫码确认后报「写入 cookie.json 失败：登录结果缺少 SESSDATA，未写入 cookie.json。」
- 根因：B 站 2026-08 起 WEB 扫码登录成功响应 `data.url` 从带 `SESSDATA=` 查询参数的回调链接改为 `https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=...` 一次性票据链接；`poll` 响应本身不带 `Set-Cookie`，cookie 要通过带浏览器 UA 请求该 crossDomain 链接从 `Set-Cookie` 响应头取。`parseLoginCookies(data.url)` 因此返回 `{}`。
- 失败的尝试：无（直接按响应结构定位）。
- 有效的方案：`src/external/bili-login-client.ts` 的 `pollQrCode` 成功分支先按旧格式从 URL 解析；不含 `SESSDATA` 时调用 `fetchCrossDomainCookies`（仅允许 `passport.bilibili.com`/`passport.biligame.com` 的 HTTPS 链接，复用 `requestJson` 的代理隧道/超时/412 映射；`requestOnce` 收集 `set-cookie` 头；`parseSetCookieHeaders` 只取 4 个字段）。
- 注意：`requestOnce` 不跟随 3xx；crossDomain 伪造票据实测 302 到 `www.bilibili.com` 且无 `Set-Cookie`，真实票据兑换的 `Set-Cookie` 在 crossDomain 响应本身；若 B 站将来把 cookie 放到跳转后下发，需要再调整。
