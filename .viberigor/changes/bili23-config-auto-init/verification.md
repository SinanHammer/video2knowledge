# Verification

## 起点
- HEAD `a38e5ff`（工作区另有未提交的登录成功面板修复）。

## 环境检查排查
- `probeEnvironment` 依次执行 `bili23 --version`、`bili23 --no-color config path`、检查 `config.json` 存在、检查同目录 `cookie.json` 存在（`src/external/bili23-client.ts`）。
- 现场 `%LOCALAPPDATA%\Bili23-Downloader\Bili23-Downloader\`：`cookie.json` 存在（22:31 登录写入），`config.json` 缺失 → `CONFIG_ERROR`。
- bili23 源码 `util/common/config.py`：`Config.load()` 在文件不存在时直接返回默认值、不保存；`cli/commands/login.py` 的 `_save_cookies` 只写 `cookie.json`。因此 `bili23 --no-color login qr` 不会生成 `config.json`。
- 已执行 `bili23 --no-color config set video_quality_id 80`，生成 `config.json`（811 字节）；随后 `bili23 --version` 输出 `bili23 3.0.0`、`config path` 正常、`config.json` 与 `cookie.json` 均存在。

## 自动化验证
- `tests/unit/bili23-client.test.ts` + `tests/unit/download-contracts.test.ts`：35 passed。
- `tests/unit/renderer-login-panel.test.ts`：5 passed。
- 全量 `$env:NO_COLOR='1'; npx vitest run --reporter=dot`：37 files / 435 passed / 3 skipped（首轮出现已知 flaky 单测失败，重跑通过）。
- `npm run lint`、`npm run typecheck`、`npm run make`：退出 0。
- 真实 bili23 环境探测（临时用例调用 `new Bili23Client().probeEnvironment()`）：返回 `{ ok: true, version: '3.0.0', cookieConfigured: true }`。
