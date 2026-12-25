# Design

## Context

- 用户选择「一键拉起登录（推荐）」：主进程侧启动 `bili23 --no-color login qr`，在客户端内展示二维码/输出并由用户扫码，无需外部终端。
- 既有约束来自 `.viberigor/rules/project.md` 与 `tests/integration/external-boundary.test.ts`：`src/main/**` 任何文件不得出现 `node:child_process`、`from '../external/'` 或 `src/external` 字样（包括注释）；外部进程只能由 `src/worker`（`utilityProcess`）启动。
- `src/worker/stage-worker.ts` 已有 `utilityProcess` 入口模式；`src/main/stage-job-runner.ts` 已有 fork/message/exit/timeout 模式可参照。
- 打包白名单 `tests/integration/portable-package.test.ts:87` 只允许 `.vite/build/(main|preload|worker|evidence-package-*).cjs`。

## Decisions

- **D1 独立 worker 入口而非复用 stage-worker**：新增 `src/worker/bili23-login-worker.ts`，由 `forge.config.mjs` 注册为 Vite 入口 `login-worker`，产出 `.vite/build/login-worker.cjs`。理由：登录是长驻交互流程（最长 180s、需 `stop` 消息），与阶段作业的请求-响应模型不同；独立入口避免给 stage worker 增加模式分支。代价：打包白名单需加入 `login-worker.cjs`（及可能的 `bili23-login-worker-*.cjs` 共享 chunk）。
- **D2 worker 承担全部 `child_process` 访问**：`startLoginWorker(port, deps)` 内 `spawn(command, args, options)`；Windows 通过 `shell: true` + `quoteWindowsArg` 拼 `bili23 --no-color login qr`（`bili23` 是 Python 控制台脚本 `.exe`，直接 spawn 在某些环境需 shell）；POSIX 直传 argv。`deps` 可注入 `spawn/platform/env/exit/argv/mode` 便于单测。模块加载时若存在 `process.parentPort` 则自动启动。
- **D3 worker 双模式 `login` / `config-path`**：`loginWorkerModeFromArgv(argv)` 在 argv 含 `--config-path` 时选 `config-path`（执行 `bili23 --no-color config path`）。主进程 `resolveBili23ConfigPath()` 通过 `createConfigPathWorkerLauncher` 与 `probeBili23ConfigPath(startWorker, 15_000)` 获取配置路径，失败回退 `%USERPROFILE%/AppData/Local/Bili23-Downloader/Bili23-Downloader/config.json`。
- **D4 主进程运行器 `src/main/bili23-login-runner.ts`**：`createBili23LoginRunner(deps)` 返回 `{ getState, start, stop, checkCredentials }`；`deps.startWorker(onEvent)` 返回 `Bili23LoginWorkerHandle`（`on('message'|'exit')`、`postMessage`、`kill`）；`deps.fileExists`、`deps.configPath`、`deps.now/setTimer/clearTimer/exitGraceMs` 可注入。`start()` 同步返回 `{ ok: true, state }`（`running: true`）；`startWorker` 同步抛错 → `finish(-1, '启动 bili23 失败：…')`。180s 定时器触发时发 `{ kind: 'stop' }`（失败则 `kill()`），追加「登录等待超时，已结束本次登录流程。」并 `finish(-2, …)`。收到 `{ kind: 'done', cancelled: true }` → `finish(null, '已取消登录。')`。收到 `exit` 时设 50ms 宽限期 timer（`code === 0` 也仅等待 done，不直接 finish），防止 Electron 先发 `exit` 后发 `message`。
- **D5 输出脱敏与截断**：worker `sanitizeLoginOutput` 去 ANSI CSI 序列与控制字符；运行器 `appendChunk` 保留最近 16,000 字符；`done.output` 非空时也拼接。
- **D6 IPC 与 preload**：preload 新增 `startBiliLogin`→`bili:loginStart`、`stopBiliLogin`→`bili:loginStop`、`getBiliLoginState`→`bili:loginState`、`checkBiliCredentials`→`bili:checkCredentials`。`ipc.ts` 的 `IpcDependencies` 增加可选 `biliLoginRunner`；所有 handler 走 `trusted(event, handler)`；缺 runner 统一返回 `{ ok: false, code: 'BILI_LOGIN_UNAVAILABLE', message: 'B 站登录不可用。' }`；`checkCredentials` 抛错映射 `BILI_LOGIN_CHECK_FAILED`。
- **D7 渲染器面板 `src/renderer/login-panel.ts`**：`renderLoginPanel(container, api, onCredentialsChanged?)`；元素 `data-testid`: `login-panel`、`login-status`、`login-start`、`login-stop`、`login-refresh`、`login-output`；`section.dataset.running`/`dataset.credentials`；运行中 1s 轮询；`window.__loginPanelCleanup` 注册与清理。`app.ts` 在 `ApplicationApi` 合并 `Partial<LoginApi>`，4 个方法都存在才挂载，否则 `loginContainer.hidden = true`。
- **D8 布局**：`.workspace` 改为 3 行网格（`auto 1fr` 或类似，见 `styles.css`），`.login-panel-container` 跨整行在顶部，sidebar/browser 位于下方两列。

## Alternatives Considered

- 复用 `stage-worker` 加 `login` 模式：少一个打包入口，但混淆两类作业模型且需改 stage worker 契约；未选。
- 主进程直接 `spawn`（经 `src/external` 适配）：违反外部边界红线，`external-boundary.test.ts` 失败；未选。
- 用第三方 npm 库渲染二维码图片：`bili23 login qr` 本身输出终端字符二维码，直接 `<pre>` 展示已满足需求；未选。

## Risks

- `login-worker.cjs` 若被 Vite 拆出共享 chunk（如 `bili23-login-worker-*.cjs`），asar 白名单需同步；当前构建产物只有 `login-worker.cjs`，白名单已预置两种形态。
- Windows 下 `spawn` 带 shell 的引号/取消（kill 子 shell 树）在真机 `bili23` 上未验证（本机 `bili23` 因 Python 3.14 缺 `orjson` 崩溃），仅有 fake spawn 单测。
- `bili:loginState` 等只读不触发新进程，轮询开销可忽略。
