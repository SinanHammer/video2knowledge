# Proposal

## Why

用户任务 `20261225T150939-BV14TUozyEh8-p1` 在「解析链接」阶段失败，错误码 `LINK_PARSE_FAILED`。

现场证据：

- `bili23 --version` 为 `3.0.0`；`bili23 --no-color login status` 返回已登录（cookie 有效）；代理可用。
- 直接执行 `bili23 --no-color parse "https://www.bilibili.com/video/BV14TUozyEh8?p=1" --json` 退出码 4，stderr traceback 指向 `util/parse/parser/base.py:48` 的 `enc_wbi`：`config.get("img_key") + config.get("sub_key")` 两边都是 `None`，抛 `TypeError`。
- `config.json` 由上一轮 `bili23 --no-color config set video_quality_id 80` 初始化，只含默认键，不含 `img_key`/`sub_key`；bili23 3.0.0 CLI 的 `config set` 也不接受这两个未知键，`parse`/`download` 路径中没有任何代码从 nav 接口取 WBI key 并写入配置。
- 目标视频与链接本身正常：带 cookie 请求 `api.bilibili.com/x/web-interface/nav` 返回 HTTP 200 / code 0 / isLogin true；用 nav 返回的 WBI key 签名请求 `x/web-interface/wbi/view?bvid=BV14TUozyEh8` 返回 HTTP 200 / code 0（标题「全网最全！50分钟全面掌握 AI 时代 GitHub～【附完整文档】」，UP 主 秋芝2046）；视频页面返回 HTTP 200 且标题正确。不存在风控、反爬、链接失效或 HTML 异常页。
- 将 nav 返回的 `img_key`/`sub_key` 写入 `config.json` 后，`bili23 --no-color parse` 对目标任务和另一历史任务均退出 0 并返回完整 JSON。

根因（产生处）：`src/external/bili23-client.ts` 的 `parseLink()` 直接调用 `bili23 parse`，未保证 bili23 3.0.0 的 WBI key 已写入 `config.json`；bili23 的 `ParseError(exit_code=4)` 被 `bili23ExitCodeToError(4)` 映射为 `LINK_PARSE_FAILED`，用户看到的是误导性的链接解析失败提示。

## Classification

- **Type**: bugfix
- **Level**: L2（C2/R2）。仅改 `src/external` 适配层与测试，不改 IPC、`task.json` 或 `cookie.json` 契约。

## What Changes

1. 新增 `src/external/bili-wbi-client.ts`：无 cookie 请求 `https://api.bilibili.com/x/web-interface/nav`，允许 code `-101` 的业务响应，从 `data.wbi_img.img_url` / `sub_url` 提取 `img_key`、`sub_key`。
2. `Bili23Client.parseLink()` 与 `downloadEpisode()` 调用 bili23 前先通过 `config path` 定位 `config.json`，把最新 WBI key 原子合并写回（保留其它字段，不改 `cookie.json`）。key 未变化时不写文件；nav 请求或写文件失败时保持现有配置并继续调用 bili23，由 bili23 的真实退出码决定阶段结果。
3. 规格同步 `.viberigor/specs/bili23-download/spec.md`，补充 WBI key 刷新要求与场景。

## Existing Behavior To Preserve

- 不读取、不修改、不显示 `cookie.json` 内容；`cookie.json` 仍只由登录流程写入。
- `LINK_PARSE_FAILED`、`NETWORK_ERROR`、`CREDENTIALS_REQUIRED` 等退出码映射与 `task.json` 结构不变。
- 环境检查仍只检查 `config.json`/`cookie.json` 存在性并自动初始化 `config.json`。
- bili23 调用的成功判定仍只看退出码与产物校验。

## Acceptance Criteria

1. `config.json` 缺少 `img_key`/`sub_key` 时，调用 `parseLink()` 前会从 nav 获取并写入这两个键，保留其它字段，随后 bili23 parse 成功。
2. `img_key`/`sub_key` 过期时，调用 `downloadEpisode()` 前会更新为最新值。
3. nav 请求失败或返回异常时，现有 `config.json` 不变，bili23 仍被调用；真实环境 `parseLink('https://www.bilibili.com/video/BV14TUozyEh8?p=1', 1)` 返回成功且元数据有效。
4. 单元测试、全量测试、`npm run lint`、`npm run typecheck`、`npm run make` 通过。

## Capabilities

### Modified Capabilities

- `bili23-download`: 增加 parse/download 前刷新 bili23 WBI key 的行为要求。

## Impact

- 直接改动 `src/external/bili23-client.ts`、`src/external/bili-login-client.ts`、`src/external/bili-wbi-client.ts` 及对应单测。
- 外部状态：会在 bili23 的 `config.json` 中维护 `img_key`/`sub_key` 两个字段；不触碰 `cookie.json`。
- 仍需注意：bili23 3.0.0 CLI 的 `download` 命令会把 `parse` 返回的空 `video_qualities` 列表交给画质校验并退出 4，且 `_run_download` 为占位实现，属于后续 material 阶段的版本兼容问题，不在本次 link 失败范围里修改。用户已确认本次只交付解析修复，该问题记为范围外问题 `I-001`（`.viberigor/issues.md`）。
