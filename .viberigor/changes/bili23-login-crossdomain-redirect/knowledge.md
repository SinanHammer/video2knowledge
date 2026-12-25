---
modules: login, external-client
tags: bilibili, login, qrcode, crossdomain, redirect, set-cookie
---

# Knowledge

- 现象：crossDomain 兑换后报「轮询扫码状态失败：B 站登录接口返回 HTTP 302。」
- 根因：有效票据请求 crossDomain 链接返回 302（Location 为 `https://www.bilibili.com`），cookie 在 302 响应的 `Set-Cookie` 头；此前实现只接受 2xx 且 `requestJson` 先抛 HTTP 302 并丢弃 `setCookie`。
- 有效方案：`BiliLoginRequestOptions.acceptRedirectStatus` 让 `requestJson` 接受 3xx 并返回 `setCookie`；`fetchCrossDomainCookies` 传 `acceptRedirectStatus: true`，按 2xx/3xx 解析 `Set-Cookie`，不跟随跳转。
- 注意：请求层 (`requestOnce`) 不跟随重定向，务必保持，否则会丢失 302 上的 `Set-Cookie`。
