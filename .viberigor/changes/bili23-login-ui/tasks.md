# Tasks

## 1. 主进程登录运行器与 worker

- [x] 1.1 新增登录契约与运行器，实现启动/输出/取消/超时/凭据存在性检查
  - Files: `src/shared/login-contracts.ts`, `src/main/bili23-login-runner.ts`, `src/main/login-worker-fork.ts`, `tests/unit/bili23-login-runner.test.ts`
  - Steps: 先写失败测试（启动、输出、done 正常/非零/取消、startWorker 抛错、180s 超时、checkCredentials、probeBili23ConfigPath 成功/失败/启动抛错）→ 实现 → 运行检查
  - Verify: `npx vitest run tests/unit/bili23-login-runner.test.ts`, `npm run typecheck`

- [x] 1.2 新增 login worker 入口，承担 `node:child_process`，支持 `login`/`config-path` 双模式与输出脱敏
  - Files: `src/worker/bili23-login-worker.ts`, `tests/unit/bili23-login-worker.test.ts`
  - Steps: 先写失败测试（POSIX/Windows 调用、脱敏、done、spawn 抛错与 error 事件、stop 取消、config-path 模式、argv 模式选择）→ 实现 → 运行检查
  - Verify: `npx vitest run tests/unit/bili23-login-worker.test.ts`, `npm run typecheck`

- [x] 1.3 主进程接入 worker 路径，清理 `src/main/index.ts` 中 `node:child_process` 残留，通过外部边界测试
  - Files: `src/main/index.ts`, `forge.config.mjs`, `tests/integration/portable-package.test.ts`
  - Steps: `resolveBili23ConfigPath()` 使用 `probeBili23ConfigPath(createConfigPathWorkerLauncher(...))` → 注册 `login-worker` Vite 入口 → 更新 asar 白名单 → 运行检查
  - Verify: `npx vitest run tests/integration/external-boundary.test.ts`

## 2. IPC 与 preload 通道

- [x] 2.1 新增 4 个登录 IPC 通道（origin 校验、缺 runner 兜底、凭据检查错误映射）与 preload API
  - Files: `src/main/ipc.ts`, `src/preload/index.ts`, `tests/integration/ipc-security.test.ts`
  - Steps: 先写失败测试（通道/API 白名单、invoke 次数、远程 origin 拒绝、缺 runner 返回 `BILI_LOGIN_UNAVAILABLE`、checkCredentials 抛错）→ 实现 → 运行检查
  - Verify: `npx vitest run tests/integration/ipc-security.test.ts`

## 3. 渲染器登录面板与布局

- [x] 3.1 新增登录面板（按钮、状态、输出、轮询、清理），在 `app.ts` 容错挂载，更新样式网格
  - Files: `src/renderer/login-panel.ts`, `src/renderer/app.ts`, `src/renderer/styles.css`, `tests/unit/renderer-login-panel.test.ts`, `tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败测试（挂载 login-panel、点击 start 调用 API、轮询、stop、refresh、输出展示、`code === 0` 刷新凭据；缺 API 时隐藏容器）→ 实现 → 运行检查
  - Verify: `npx vitest run tests/unit/renderer-login-panel.test.ts tests/unit/renderer-task-panel.test.ts`

## 4. 全量验证、规格同步与归档

- [x] 4.1 全量检查、构建打包、规格同步与归档
  - Files: `.viberigor/specs/`, `.viberigor/changes/bili23-login-ui/`, `.viberigor/state/workflow-state.md`
  - Steps: `npm run lint` → `npm run typecheck` → `npm test` → `npm run make` → 同步正式规格 → 完成 `verification.md`/`knowledge.md` → 归档
  - Verify: 全部命令退出 0；需求目录移入 `archive/`
  - Depends on: 1.1, 1.2, 1.3, 2.1, 3.1
