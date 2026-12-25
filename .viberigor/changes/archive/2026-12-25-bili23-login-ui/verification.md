# 验证记录：bili23-login-ui

任务起点提交：`5a360f8`

## 任务验证

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 登录契约与运行器 | `npx vitest run tests/unit/bili23-login-runner.test.ts` | 通过 | 覆盖启动、输出拼接/截断、done 正常/非零/取消、startWorker 抛错、180s 超时、`checkCredentials`、`probeBili23ConfigPath` 成功/失败/抛错 |
| 1.2 login worker | `npx vitest run tests/unit/bili23-login-worker.test.ts` | 通过 | 覆盖 POSIX/Windows 调用、脱敏、done、spawn 抛错/error 事件、stop 取消、`--config-path` 模式、argv 模式选择 |
| 1.3 主进程接线与边界 | `npx vitest run tests/integration/external-boundary.test.ts`；`npm run make` | 通过 | `src/main/**` 无 `node:child_process` 字样；构建产出 `.vite/build/login-worker.cjs`并按白名单进入 asar |
| 2.1 IPC 与 preload | `npx vitest run tests/integration/ipc-security.test.ts` | 通过 | 4 通道/API 白名单、invoke 次数、远程 origin 拒绝、缺 runner `BILI_LOGIN_UNAVAILABLE`、`checkCredentials` 抛错映射 |
| 3.1 渲染器面板 | `npx vitest run tests/unit/renderer-login-panel.test.ts tests/unit/renderer-task-panel.test.ts` | 通过 | 挂载 login-panel、start/stop/refresh、轮询、`code===0` 刷新凭据；缺 API 时隐藏容器 |
| 4.1 全量检查与归档 | `npm run lint`、`npm run typecheck`、`npm test`、`npm run make` | 通过 | 见下 |

## 规格一致性

对照 `specs/bili23-login-ui/spec.md`：

| 场景 | 实现落点 | 结论 |
|---|---|---|
| User starts login from the panel | `src/renderer/login-panel.ts`、`src/main/ipc.ts`、`src/main/bili23-login-runner.ts`、`src/worker/bili23-login-worker.ts` | 一致 |
| Login produces output and exits successfully | `bili23-login-worker.ts` `sanitizeLoginOutput`、`bili23-login-runner.ts` `appendChunk`/`finish`、`login-panel.ts` `refreshCredentials` | 一致 |
| User cancels a running login | `bili23-login-worker.ts` `stop` 处理、`bili23-login-runner.ts` `stop()`/超时 `-2` | 一致 |
| Login API is unavailable or untrusted origin | `ipc.ts` `trusted()`、`loginUnavailable()`；`app.ts` 隐藏容器 | 一致 |
| Credentials file exists after login | `bili23-login-runner.ts` `checkCredentials()` 仅 `fileExists(cookie.json)`；`login-panel.ts` 状态提示 | 一致 |
| Config-path worker fails | `index.ts` `resolveBili23ConfigPath()` 回退默认路径；`probeBili23ConfigPath` 15s 超时 | 一致 |
| Credential check throws | `ipc.ts` `BILI_LOGIN_CHECK_FAILED` | 一致 |

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`、`npm run typecheck` | 通过 | 无 | 无 |
| 单元 | `npx vitest run tests/unit/` | 通过 | 无 | 无 |
| 集成 | `npx vitest run tests/integration/`（排除包装测试） | 通过 | 无 | 无 |
| 兼容性回归 | 全量 `npx vitest run` | 412 passed / 3 skipped（35 文件） | 无 | 无 |
| 端到端 | `npm run make` | 通过 | 无 | 无 |
| 性能与安全 | `ipc-security.test.ts`、`external-boundary.test.ts` | 通过 | 无 | 无 |

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| 阶段 5 发现 `src/main/index.ts` 残留 `node:child_process` 字样导致 `external-boundary.test.ts` 失败 | 测试 | 已清理注释与 import，改用 worker 探测 config path |
| `probeBili23ConfigPath` 需要 worker 入口与构建注册 | 设计 | 已在 `forge.config.mjs` 注册 `login-worker`，并同步 `portable-package.test.ts` 白名单 |

## QA

未做真实浏览器/GUI 验证（无浏览器自动化工具）；由 jsdom 渲染测试（`renderer-login-panel.test.ts`、`renderer-task-panel.test.ts`）与主进程/worker 单测覆盖。真机 `bili23`（3.0.0）因 Python 3.14 缺 `orjson` 故障，未能完成端到端扫码实测，已用 fake spawn 验证调用参数与输出流转。

## 验收条件

| 验收条件 | 证据 | 结论 |
|---|---|---|
| AC1 面板挂载、start/stop/poll/凭据刷新 | `renderer-login-panel.test.ts`、`renderer-task-panel.test.ts` | 满足 |
| AC2 缺 API 隐藏且既有测试不回归 | `renderer-task-panel.test.ts` `hides the login panel...` | 满足 |
| AC3 运行器单测 | `bili23-login-runner.test.ts` 全绿 | 满足 |
| AC4 worker 单测 | `bili23-login-worker.test.ts` 全绿 | 满足 |
| AC5 IPC 安全测试 | `ipc-security.test.ts` 全绿 | 满足 |
| AC6 外部边界 | `external-boundary.test.ts` 全绿 | 满足 |
| AC7 lint/typecheck/test/make | 见回归验证 | 满足 |

## 未覆盖的范围

- 真机 `bili23` 登录二维码实际渲染与扫码流程未验证（本机 `bili23` 启动崩溃）。
- Windows shell 下取消登录对子进程树的终止行为未在真机验证，仅单测覆盖 `stop` 消息。
- GUI 实际窗口像素未人工确认。

## 交付

变更说明：客户端新增「B 站登录」面板，可一键拉起 `bili23 --no-color login qr` 并展示二维码/输出，结束后自动检查 `cookie.json` 存在性；不读取 Cookie 内容。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 是 | `.viberigor/specs/bili23-login-ui/spec.md` |
| PR | 否 | 未推送/未开 PR（需用户当次明确同意） |
| 合并 | 否 | 未合并 |
| 发布 | 否 | 未发布 |
| 发布后验证 | 否 | — |

本任务记下的范围外问题：无。
