# Proposal

## Why

环境检查失败后，客户端只给出终端命令指引 `bili23 --no-color login qr`（上一变更 `task-title-and-worker-timeout` 引入）。桌面用户必须离开应用打开终端手动运行，回到应用再重试；体验割裂，且真机 `bili23` 启动慢、输出容易被终端关闭丢失。用户在「一键拉起登录（推荐）」选项下确认：在客户端界面内发起登录流程、展示二维码/输出，结束后自动检查 `cookie.json` 是否生成。

## Classification

- **Type**: feature
- **Level**: L2：新增 renderer 面板、preload/IPC 通道与一个仅做登录拉起的主进程运行器 + 第二个 worker 入口；不改 `task.json`、阶段状态语义或既有 IPC 通道契约。

## What Changes

1. **客户端「B 站登录」面板**：在侧栏上方新增登录区域（`src/renderer/login-panel.ts`），含「登录 B 站」「取消登录」「检查登录状态」按钮、状态文案与只读输出区。
2. **一键拉起**：点击「登录 B 站」→ preload `startBiliLogin()` → IPC `bili:loginStart`（走既有 `trusted()` origin 校验）→ `createBili23LoginRunner().start()` → 通过 `utilityProcess.fork` 启动 `login-worker.cjs`。worker 内以 shell 方式执行 `bili23 --no-color login qr`（仅 `src/worker/bili23-login-worker.ts` 接触 `node:child_process`，主进程不直接启动外部进程，遵守外部边界红线）。
3. **输出展示与脱敏**：worker 将 stdout/stderr 分块回传 `{ kind: 'output', chunk }`；主进程运行器与 worker 均去除 ANSI 转义与控制字符、截断至最近 16,000 字符，面板用 `<pre>` 显示（二维码以字符画复用项目现有依赖，不引入图像库）。
4. **取消与超时**：面板「取消登录」→ `bili:loginStop` → `runner.stop()`（发送 `{ kind: 'stop' }`，worker kill 子进程并回 `{ cancelled: true }`）；运行超过 `BILI_LOGIN_TIMEOUT_MS = 180_000` 自动结束并标记 `code = -2`、`message` 含「登录等待超时」。
5. **状态查询与轮询**：`getBiliLoginState()` → `bili:loginState`；面板在 `running` 期间每秒轮询一次，非运行后停止轮询。
6. **凭据检查**：worker 支持 `--config-path` 模式执行 `bili23 --no-color config path`（15s 超时），主进程 `resolveBili23ConfigPath()` 通过该模式获取配置路径，失败回退 `%USERPROFILE%/AppData/Local/Bili23-Downloader/Bili23-Downloader/config.json`；`checkCredentials()` 只调用 `fileExists(<configDir>/cookie.json)`，不读取内容。登录流程 `code === 0` 时面板自动调用 `checkBiliCredentials()` 并更新提示。
7. **构建与打包**：`forge.config.mjs` 的 Vite 入口新增 `login-worker`（`src/worker/bili23-login-worker.ts`）；打包测试 `asarAllowedEntry` 白名单加入 `login-worker.cjs` 及 `bili23-login-worker-*.cjs`。

## Existing Behavior To Preserve

- 信任边界：不读取、不导入、不显示、不导出任何 Cookie 内容；`checkCredentials` 只做 `cookie.json` 存在性检查。
- IPC 安全：所有新通道走 `trusted()` origin 校验；缺少 runner 时返回 `{ ok: false, code: 'BILI_LOGIN_UNAVAILABLE' }`。
- 既有契约：`task.json`、阶段状态语义（`running` 只表示外部进程/worker 在跑）、既有通道名与响应形状不变。
- 容错挂载：preload 缺少 4 个登录方法时（大量既有测试 mock），`app.ts` 隐藏 `login-panel-container`，不破坏既有渲染与测试。
- 外部边界红线：`src/main/**` 不得出现 `node:child_process`、不得 import `src/external/`；外部进程只能由 worker 启动。
- 打包白名单：`.vite/build/(main|preload|worker|login-worker).cjs` 及 `evidence-package-*.cjs` 之外的文件会被 `tests/integration/portable-package.test.ts` 拒绝。

## Acceptance Criteria

1. 渲染器在 preload 提供登录 API 时挂载 `login-panel`，点击 `login-start` 调用 `startBiliLogin`，运行中显示 `取消登录` 并每秒轮询 `getBiliLoginState`，`code === 0` 时调用 `checkBiliCredentials` 并展示「已检测到登录凭据」或「尚未检测到登录凭据」。
2. 面板在 preload 缺少登录 API 时隐藏容器且既有 `renderer-task-panel` 测试不回归。
3. `createBili23LoginRunner` 单测覆盖：启动、输出拼接与截断、`done` 正常/非零/取消、`startWorker` 同步抛错映射 `code = -1`、180s 超时 `code = -2`、`checkCredentials` 只检查同目录 `cookie.json`、`probeBili23ConfigPath` 成功/失败/启动抛错。
4. `startLoginWorker` 单测覆盖：POSIX 直传 `['--no-color','login','qr']`、Windows shell 引号拼接、输出脱敏（去 ANSI/控制字符）、`done` 正常与异常退出、`spawn` 抛错与 `error` 事件、`stop` 消息取消、`--config-path` 模式与 `loginWorkerModeFromArgv`。
5. IPC 安全测试覆盖 4 个新通道：远程 origin 被拒绝；无 runner 返回 `BILI_LOGIN_UNAVAILABLE`；`bili:checkCredentials` 抛错返回 `BILI_LOGIN_CHECK_FAILED`；preload API 白名单与方法集合更新。
6. `tests/integration/external-boundary.test.ts` 通过（`src/main/**` 无 `node:child_process` 字样/import）。
7. `npm run typecheck`、`npm run lint`、`npm test` 全量通过；`npm run make` 产出含 `login-worker.cjs` 的 asar，`portable-package.test.ts` 的 asar 白名单测试通过。
