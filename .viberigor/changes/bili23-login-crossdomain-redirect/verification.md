# Verification

## 起点
- HEAD `02774e7`。

## 验证
- `tests/unit/bili-login-client.test.ts` + `tests/unit/bili23-login-worker.test.ts`：23 passed（新增 302 crossDomain 与 `requestJson` 302 用例）。
- 全量 `$env:NO_COLOR='1'; npx vitest run --reporter=dot`：37 files / 434 passed / 3 skipped。
- `npm run lint`、`npm run typecheck`、`npm run make`：退出 0。

## 人工验收
- 需用户在打包版重新点「登录 B 站」扫码确认，验证 `cookie.json` 生成。
