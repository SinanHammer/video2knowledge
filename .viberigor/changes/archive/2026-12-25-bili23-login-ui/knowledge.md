# Knowledge

## 决策与取舍

- **D1 独立 login-worker 入口**：`forge.config.mjs` 新增 `login-worker: 'src/worker/bili23-login-worker.ts'`，产出 `.vite/build/login-worker.cjs`。打包白名单 `portable-package.test.ts` 需同步加入 `login-worker.cjs` 与 `bili23-login-worker-*.cjs`。
- **D2 `node:child_process` 只在 worker 内**：`src/main/**` 不得出现该字样（含注释），边界测试 `external-boundary.test.ts` 用正则扫描源码文本。主进程通过 `utilityProcess.fork` 启动 worker。
- **D3 worker 双模式**：`login`（`bili23 --no-color login qr`）与 `config-path`（`bili23 --no-color config path`，argv 含 `--config-path`）。Windows 走 `shell: true` + 引号拼接；POSIX 直传 argv。
- **D4 运行器状态机**：`start()` 同步返回；`done` 事件驱动结束；180s 超时 `code = -2`；取消 `code = null`；`exit` 观察到后给 50ms 宽限期等待 `done` 消息，避免 Electron 事件顺序问题。
- **D5 容错挂载**：`app.ts` 仅当 preload 4 个登录方法都存在时才挂载面板，否则隐藏容器，兼容既有测试 mock。

## 踩坑记录

- 本机 `bili23 3.0.0`（Python 3.14）每次启动都因缺 `orjson` 报错并约 5.8s 退出，无法真机端到端验证登录。
- PowerShell 中 `node -e` 带双引号的脚本容易被转义破坏，检查构建产物用临时 `.mjs` 文件更稳。
- `tests/unit/task-lock.test.ts` 的 `state` 用例在并行高负载下偶发 `'corrupt'` 而非 `'occupied'`，单独复跑通过，属时序偶发。

## 用户待办

- 在可用 `bili23` 环境（Python 3.12 等满足依赖的版本）中实际点击「登录 B 站」完成扫码，确认 `cookie.json` 生成后重试环境检查。
- 推送/开 PR/合并/发布需用户当次明确同意。
