# Proposal

## Why

修复 crossDomain 兑换后真机扫码报「轮询扫码状态失败：B 站登录接口返回 HTTP 302。」。

## Root Cause

- 有效 crossDomain 票据请求返回 302（跳转 `https://www.bilibili.com`），登录 cookie 在 302 响应本身的 `Set-Cookie` 头里。
- `fetchCrossDomainCookies` 只接受 2xx，且生产路径 `requestJson` 先对非 2xx 抛 `BILI_LOGIN_HTTP_ERROR`（并丢弃 `setCookie`），导致 302 被当失败。

## Fix

- `BiliLoginRequestOptions` 增加可选 `acceptRedirectStatus`；`requestJson` 在该选项下接受 3xx 并透传 `setCookie`。
- `fetchCrossDomainCookies` 传 `acceptRedirectStatus: true`，接受 2xx/3xx 并解析 `Set-Cookie`；412 仍映射 `BILI_LOGIN_RISK_CONTROL`，其余非 2xx/3xx 映射 `BILI_LOGIN_HTTP_ERROR`。
- 单测覆盖 302 兑换成功与 `requestJson` 302 透传/默认拒绝。

## Acceptance

- 真机扫码确认后 crossDomain 302 响应被解析出 4 个 cookie 并写入 `cookie.json`。
- 非 2xx/3xx 与 412 错误行为不变。
