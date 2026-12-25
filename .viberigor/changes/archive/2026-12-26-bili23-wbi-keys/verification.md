# Verification

## 起点
- HEAD `af145e1`（工作区干净）。

## 现场排查证据
- 任务目录 `C:\Users\ThinkPad\Desktop\20261225T150939-BV14TUozyEh8-p1\task.json`：environment 成功（bili23 3.0.0），link 第 2 次尝试失败 `LINK_PARSE_FAILED`。
- `bili23 --no-color login status`：退出 0，显示已登录；`cookie.json` 存在且仅含 4 个 cookie 字段（未读取/打印值）。
- 原始 `bili23 --no-color parse "https://www.bilibili.com/video/BV14TUozyEh8?p=1" --json`：退出 4，stderr traceback：
  - `util/parse/parser/video.py:279 get_video_info` → `util/parse/parser/base.py:48 enc_wbi`
  - `TypeError: unsupported operand type(s) for +: 'NoneType' and 'NoneType'`
- `config.json` 缺 `img_key`/`sub_key`；`bili23 config list` 无这两个键；`config get img_key` 退出 9 未知配置项；3.0.0 源码中没有 CLI 路径写入这两个键。
- 实际 API 响应（带 cookie、经本机代理）：
  - `GET https://api.bilibili.com/x/web-interface/nav`：HTTP 200，code 0，`isLogin: true`，返回 32 位 `wbi_img` key。
  - `GET https://api.bilibili.com/x/web-interface/wbi/view?bvid=BV14TUozyEh8&...`（按 bili23 同样算法签名）：HTTP 200，code 0，标题正确，duration 2985，pages 1。
  - `GET https://www.bilibili.com/video/BV14TUozyEh8?p=1`：HTTP 200，text/html，标题正确，长度 386642。
  - 无 cookie 请求 nav：HTTP 200，code -101，`isLogin: false`，仍返回 `wbi_img` key。
- 写入 nav 返回的 `img_key`/`sub_key` 到 `config.json` 后：`bili23 --no-color parse` 对 `BV14TUozyEh8?p=1`（24 集）与 `BV1vm411Z7ZN?p=25`（200 集）均退出 0 并输出合法 JSON（此前失败，撤掉 key 可复现退出 4）。

## 自动化验证
- 新增/更新测试：
  - `tests/unit/bili23-client.test.ts`：WBI key 写入并保留其它字段、download 前刷新旧 key、nav 失败时保持原配置继续 parse；共 30 个用例。
  - `tests/unit/bili-wbi-client.test.ts`：nav 请求参数、`code:-101` 下解析 `wbi_img`、异常 payload 返回 null。
- 相关单测：`npx vitest run tests/unit/bili23-client.test.ts tests/unit/bili-wbi-client.test.ts tests/unit/bili-login-client.test.ts` → 3 files / 44 passed。
- 真实环境临时用例（已删除）：先移除真实 `config.json` 的 `img_key`/`sub_key`，调用真实 `new Bili23Client().parseLink('https://www.bilibili.com/video/BV14TUozyEh8?p=1', 1)` → 通过，返回有效标题/bvid，`config.json` 被写回 32 位 `img_key`/`sub_key`。耗时约 6.7s。
- 全量：`$env:NO_COLOR='1'; npx vitest run --reporter=dot` → 38 files / 440 passed / 3 skipped，退出 0。
- `npm run lint`、`npm run typecheck`、`npm run make`：退出 0，打包产物更新到 `out/video2knowledge-win32-x64/video2knowledge.exe`。
- 范围确认：用户选择「先只交付解析修复」，下载素材阶段的 bili23 3.0.0 CLI 不兼容记为范围外问题 `I-001`（`.viberigor/issues.md`），不在本次修复。
- 全量结果见执行段 19。
