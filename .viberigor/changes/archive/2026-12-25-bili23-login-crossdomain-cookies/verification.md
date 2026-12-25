# Verification

## 任务起点
- HEAD `e7d009d`（本次修复未提交前起点）。

## 复现与根因（vr-debug）
- **复现**：`npx vitest run tests/unit/bili-login-client.test.ts`（新增用例 `exchanges the crossDomain ticket link for Set-Cookie login cookies` 在修复前失败：`cookies` 为 `{}`）；真机：打包版点击「登录 B 站」→ 手机扫码确认 → 面板「写入 cookie.json 失败：登录结果缺少 SESSDATA，未写入 cookie.json。」。
- **探查证据**：node 直连 `passport.bilibili.com/x/passport-login/web/qrcode/poll`（未扫码 `data.code 86101`）响应无 `Set-Cookie`；`passport.biligame.com/x/passport-login/web/crossDomain?ticket=bogus` 返回 302 到 `https://www.bilibili.com` 且无 `Set-Cookie`；公开 PR `jackwener/bilibili-cli#27` 记录 2026-08 起成功 `data.url` 换成 crossDomain 票据链接、cookie 通过请求该链接的 `Set-Cookie` 头下发。
- **三问**：产生处 `pollQrCode` 成功分支只调用 `parseLoginCookies(data.url)`；触发条件是 B 站改版后 `data.url` 无 `SESSDATA=`；开关是成功分支新增 crossDomain 兑换（新增单测修复前失败、修复后通过）。

## 任务验证
- `tests/unit/bili-login-client.test.ts` + `tests/unit/bili23-login-worker.test.ts`：22 passed。
- 全量 `$env:NO_COLOR='1'; npx vitest run --reporter=dot`：37 files / 433 passed / 3 skipped。
- `npm run lint`、`npm run typecheck`：退出 0。
- `npm run make`：退出 0。
- 打包版 Playwright 实测：`out\video2knowledge-win32-x64\video2knowledge.exe`（独立 `--user-data-dir`，预置 `settings.json` 指向临时任务根目录）点击 `[data-testid="login-start"]` 后 `[data-testid="login-panel"]` 为 `data-phase="waiting"`、`[data-testid="login-qr"] svg` 存在（220×220），状态「请使用手机哔哩哔哩客户端扫码登录。」。
- `tests/integration/external-boundary.test.ts` 在本次全量中通过（src/main 未改动）。

## 未覆盖 / 人工验收
- 真机扫码确认后的 crossDomain 兑换与 `cookie.json` 生成需用户在打包版实际扫码确认（本轮自动化未真实登录，仅验证到 `waiting` 与 crossDomain 单测）。

## 交付
- 规格同步：`.viberigor/specs/bili23-login-ui/spec.md` 已更新 `Cookie file is written in bili23 format` 需求及 4 个 crossDomain 场景。
- 变更说明：`pollQrCode` 成功分支兼容 B 站 crossDomain 票据链接（`Set-Cookie` 取 4 个 cookie），旧 URL 格式不变；`BiliLoginHttpResponse` 新增可选 `setCookie`。
- PR / 合并 / 发布：未做（需用户当次明确同意）；推送同样待用户同意。
