# Knowledge

## 决策与取舍

- **D1 标题回填时机**：任务创建不做外部工作，`source.title` 在 `link` 阶段成功后才写入；渲染器用 `BV号 · P<n>` 回退，并在阶段运行轮询中调用 `refreshList()`，避免用户必须打开任务或重启才能看到标题。
- **D2 超时按作业类型区分**：`environment`/`link`/`probe-short-link`/`subtitle`/`package` 60s 有界；`material` 长视频下载不设超时，避免误杀 download，但 `fork`/`postMessage` 异常仍立即返回 `WORKER_CRASHED`。
- **D3 配置与凭据检查只做存在性判断**：`bili23 --no-color config path` 返回的是配置文件路径；其缺失时返回 `CONFIG_ERROR`（`needsUser:false`），`cookie.json` 缺失时返回 `CREDENTIALS_MISSING`（`needsUser:true`），两者都给出 `bili23 --no-color login qr` 指引，不读取任何凭据内容。
- **D4 50ms 退出宽限期**：Electron 可能先发 `exit` 再发 `message`，因此观察到 `exit 0` 即暂停超时判定，避免成功作业被误报 `WORKER_TIMEOUT`。

## 踩坑记录

- 本机 `bili23 3.0.0` 每次启动都会因 `orjson` 缺失回退到标准库 `json` 并打印警告，单次 `--version` / `config path` 约 3s，环境检查合计约 6s；这不是卡死。
- 真机 `config.json` 与 `cookie.json` 均缺失时，`bili23 parse` 因 WBI key 为 `None` 以退出码 4 崩溃；在 environment 阶段提前检查 `config.json` 可显著缩短反馈路径。
- Windows 并行高负载下 vitest 默认 5s 单测超时会偶发 `TestTimeoutError`，串行或提高 `--testTimeout` 可消除，非逻辑回归。
- `src/main/index.ts` 是 Electron 入口且含模块级 `app.whenReady()`，直接单测其内联 `runJob` 不可行；抽取 `src/main/stage-job-runner.ts` 注入 fake fork 是必要结构改动。

## 用户待办

- 在命令行手动执行 `bili23 --no-color login qr` 初始化 `config.json` 并扫码登录生成 `cookie.json`，然后重试环境检查。
- 已卡住的旧任务（`environment` `running`）在修复后的应用中重启会自动归一化为 `INTERRUPTED`，随后重试即可。
