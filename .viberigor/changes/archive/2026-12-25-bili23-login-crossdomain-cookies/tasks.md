# Tasks

## 1. crossDomain 登录成功响应兼容

- [x] 1.1 `src/external/bili-login-client.ts`：`BiliLoginHttpResponse` 增加可选 `setCookie`；`requestOnce` 收集 `set-cookie` 响应头；新增 `parseSetCookieHeaders` 与 `fetchCrossDomainCookies`（仅允许 `passport.bilibili.com`/`passport.biligame.com` 的 HTTPS 链接，412→`BILI_LOGIN_RISK_CONTROL`，非 2xx→`BILI_LOGIN_HTTP_ERROR`）；`pollQrCode` 成功分支在 `data.url` 不含 `SESSDATA=` 时兑换 crossDomain 链接。
  - Files: `src/external/bili-login-client.ts`
  - Steps: 先在 `tests/unit/bili-login-client.test.ts` 写失败用例（crossDomain 兑换成功、非 B 站域名不请求、无 SESSDATA 返回空 cookies、crossDomain 412）→ 实现 → 跑单测
  - Verify: `npx vitest run tests/unit/bili-login-client.test.ts` 通过
- [x] 1.2 全量验证：`npm test`、`npm run lint`、`npm run typecheck`、`npm run make`；打包版 Playwright 启动到 `waiting`。
  - Files: 无（验证）
  - Steps: 四条命令逐一运行并记录结果
  - Verify: 全部退出 0；`tests/integration/external-boundary.test.ts` 通过
  - Depends on: 1.1

## 2. 规格同步与归档

- [x] 2.1 规格同步（合并 `specs/bili23-login-ui/spec.md` 到 `.viberigor/specs/bili23-login-ui/spec.md`）、写 `verification.md`、归档并更新执行记录。
  - Files: `.viberigor/specs/bili23-login-ui/spec.md`, `.viberigor/changes/bili23-login-crossdomain-cookies/verification.md`, `.viberigor/state/workflow-state.md`
  - Steps: 写验证记录 → 合并规格 → `git mv` 归档 → 提交
  - Verify: 正式规格含 crossDomain 场景；归档目录存在
  - No test needed: 文档改动
  - Depends on: 1.2
