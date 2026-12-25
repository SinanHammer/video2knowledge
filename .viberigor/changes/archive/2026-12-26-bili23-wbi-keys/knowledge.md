---
modules: external-client
tags: bili23, wbi, config, parse, link-parse-failed, version-compat
---

# Knowledge

- `LINK_PARSE_FAILED` 不一定来自链接或风控：bili23 3.0.0 CLI 的 `parse`/`download` 在 `enc_wbi` 读取 `config.json` 的 `img_key`/`sub_key`；这两个键不会由 `config set`、`login qr` 或 CLI 自身写入，缺失时 `None + None` 抛 TypeError，被 ParseError(4) 包装并映射为 `LINK_PARSE_FAILED`。
- 有效方案：在调用 bili23 parse/download 前，无 cookie 请求 `https://api.bilibili.com/x/web-interface/nav`（未登录时 code=-101 也带 `data.wbi_img`），提取 URL 文件名主干作为 `img_key`/`sub_key`，原子合并写回 `bili23 config path` 指向的 `config.json`，保留其它字段；失败时保留现有配置继续调用 bili23。
- `requestJson` 默认把非 0 业务 code 当错误；nav 未登录返回 -101，需 `skipBilibiliCodeCheck` 放行后取 `data.wbi_img`。
- 实测 bili23 3.0.0 CLI 的 `download` 命令仍不完整：`parse_url` 返回空 `video_qualities`，`select_quality` 直接抛 ParseError 退出 4；`_run_download` 仅引用 `Downloader` 不执行下载。material 阶段需要另行评估版本或下载实现。
