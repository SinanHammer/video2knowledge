# Tasks

## 1. 契约与外部登录客户端

- [x] 1.1 扩展 `src/shared/login-contracts.ts`：新增 `LoginPhase`、`LoginWorkerCommand`、`BILI_LOGIN_QR_TTL_MS`、`BILI_LOGIN_POLL_MS`；扩展 `LoginWorkerEvent` 为 `qr`/`status`/`done`（并保留 `output` 用于排障日志）。
  - Files: `src/shared/login-contracts.ts`
  - Steps: 先写/更新契约单测（类型 + 常量值）→ 修改契约 → `npm run typecheck`
  - Verify: `tests/unit/login-contracts.test.ts`（如无则新建）与 `npm run typecheck` 通过
- [x] 1.2 新增 `src/external/bili-login-client.ts`：`generateQrCode()`、`pollQrCode(key)`、`parseLoginCookies(url)`、`writeCookieFile(dir, cookies)`、`requestJson`（含 `HTTPS_PROXY`/`HTTP_PROXY` CONNECT 隧道、10s 超时、412 映射 `BILI_LOGIN_RISK_CONTROL`、浏览器 UA + Referer）。
  - Files: `src/external/bili-login-client.ts`
  - Steps: 先写 `tests/unit/bili-login-client.test.ts`（注入 `env`/请求函数：generate 200、poll 各状态码、412、cookies 解析、写文件原子性与字段过滤、缺 SESSDATA 失败、代理隧道分支）→ 实现 → 跑该测试
  - Verify: `npx vitest run tests/unit/bili-login-client.test.ts` 通过；`npm run typecheck` 通过
  - Depends on: 1.1

## 2. Worker 与 runner

- [x] 2.1 重写 `src/worker/bili23-login-worker.ts` 的 `login` 模式：不再 spawn `bili23`；等待 `{kind:'start', cookieDir}` → 生成二维码 → 2s 轮询 → 状态变化 post `status` → 成功写 `cookie.json` 后 post `done{ok:true,code:0}`；`refresh` 重新生成；`stop` 停止并 post cancelled；`config-path` 模式保持原样。
  - Files: `src/worker/bili23-login-worker.ts`, `tests/unit/bili23-login-worker.test.ts`
  - Steps: 先改写失败测试（mock 客户端模块，断言事件序列）→ 实现 → 跑单测
  - Verify: `npx vitest run tests/unit/bili23-login-worker.test.ts` 通过
  - Depends on: 1.2
- [x] 2.2 更新 `src/main/bili23-login-runner.ts`：state 增加 `phase`/`qrUrl`/`expiresAt`；`start()` 解析 `configPath` 取目录后 post `start`；新增 `refresh()`；处理 `qr`/`status`/`done` 事件；保持 `checkCredentials` 与超时/退出行为。
  - Files: `src/main/bili23-login-runner.ts`, `tests/unit/bili23-login-runner.test.ts`
  - Steps: 先写失败测试（qr 事件写入 state、status 映射、refresh 调用 postMessage、超时/取消不变）→ 实现 → 跑单测
  - Verify: `npx vitest run tests/unit/bili23-login-runner.test.ts` 通过
  - Depends on: 2.1
- [x] 2.3 IPC + preload：新增 `bili:loginRefresh` 与 `refreshBiliLogin`，沿用 `trusted(event)` 与 `BILI_LOGIN_UNAVAILABLE`；更新相关单测。
  - Files: `src/main/ipc.ts`, `src/preload/index.ts`, `src/renderer/app.ts`（类型合并）, `tests/unit/ipc.test.ts`（若存在）
  - Steps: 先写失败测试（untrusted 拒绝、缺 runner 返回 unavailable、正常调用 `refresh()`）→ 实现 → 跑相关单测
  - Verify: `npx vitest run tests/unit/` 中 ipc/preload 相关测试通过
  - Depends on: 2.2

## 3. 渲染层的二维码与状态

- [x] 3.1 `package.json` 添加 `qrcode` 依赖（及其类型）并 `npm install`；确认不破坏 `npm run make`。
  - Files: `package.json`, `package-lock.json`
  - Steps: `npm install qrcode` → `npm run typecheck` → `npm run make`（或 build）
  - Verify: `package.json` 有 `qrcode`，依赖安装成功
- [x] 3.2 重写 `src/renderer/login-panel.ts` 与 `styles.css`：内联 SVG 二维码卡片（`toString(url, {type:'svg', margin:4, errorCorrectionLevel:'M'})` 或等价）、状态文案（等待扫码/已扫码待手机确认/二维码已过期/登录成功/失败/已取消）、剩余秒数倒计时、刷新按钮（仅 expired/失败可点）、日志折叠 `<details>`。
  - Files: `src/renderer/login-panel.ts`, `src/renderer/styles.css`, `tests/unit/renderer-login-panel.test.ts`
  - Steps: 先写失败测试（`<svg>` 存在且含二维码模块、各 phase 文案、刷新按钮触发 `refreshBiliLogin`、过期显示刷新）→ 实现 → 跑单测
  - Verify: `npx vitest run tests/unit/renderer-login-panel.test.ts` 通过；`npm run lint`、`npm run typecheck` 通过
  - Depends on: 2.3, 3.1

## 4. 边界与打包回归

- [x] 4.1 检查 `tests/integration/external-boundary.test.ts` 与 `tests/integration/portable-package.test.ts`：`src/main` 不含 http/fetch/child_process，asar 条目仍通过；按需补断言（渲染层产物含 qrcode）。
  - Files: `tests/integration/external-boundary.test.ts`, `tests/integration/portable-package.test.ts`
  - Steps: 先跑现有测试确认失败点 → 补断言 → 重跑
  - Verify: `npx vitest run tests/integration/external-boundary.test.ts tests/integration/portable-package.test.ts` 通过
  - Depends on: 3.2

## 5. 文档与规格同步

- [x] 5.1 更新正式规格与架构/规则文档：`.viberigor/specs/bili23-login-ui/spec.md`（合并本变更需求块）、`.viberigor/rules/project.md`（“外部 bili23 只通过命令行调用”→“登录除外：应用可直连 B 站登录接口并写 cookie.json”；“不读取 Cookie”补充“允许写入本次登录所得 Cookie”）、`.viberigor/artifacts/project/architecture/architecture.md`（登录链路改由应用直连接口 + 写 cookie.json）。
  - Files: `.viberigor/specs/bili23-login-ui/spec.md`, `.viberigor/rules/project.md`, `.viberigor/artifacts/project/architecture/architecture.md`
  - Steps: 本次变更验证通过后做规格同步（vr-spec-sync）→ 再改规则/架构文档 → 提交
  - Verify: 文档与代码一致；`node .agents/skills/vr-onboard/scripts/manifest.mjs verify`（如可用）通过
  - Depends on: 4.1
  - No test needed: 文档改动，无运行时行为

## 6. 全量验证与交付

- [x] 6.1 全量运行 `npm test`、`npm run lint`、`npm run typecheck`、`npm run make`；记录到 `verification.md`；归档变更到 `.viberigor/changes/archive/YYYY-MM-DD-bili23-login-qr-svg/`。
  - Files: `.viberigor/changes/bili23-login-qr-svg/verification.md`, `.viberigor/state/workflow-state.md`
  - Steps: 全量命令 → 写 verification → `git mv` 归档 → 提交
  - Verify: 四条命令全绿；归档目录存在
  - Depends on: 5.1
  - No test needed: 执行与记录
