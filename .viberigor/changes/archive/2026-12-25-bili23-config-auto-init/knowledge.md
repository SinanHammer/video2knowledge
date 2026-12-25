---
modules: external-client, renderer
tags: bili23, config, environment-check, login-ui
---

# Knowledge

- `CONFIG_ERROR` 现象：`cookie.json` 已写入但 `config.json` 缺失。bili23 3.0.0 不会在 `login qr` 时创建 `config.json`，只有 `config set` 保存配置时才写文件。
- 有效方案：`probeEnvironment()` 在 `config.json` 缺失时运行 `bili23 --no-color config set video_quality_id 80` 自动初始化，再检查存在性；失败仍回退 `CONFIG_ERROR`。
- 登录成功 UI：`layout()` 中成功分支必须在倒计时逻辑之前，否则旧 `qrUrl`/`expiresAt` 会把倒计时文字写回并显示空白二维码卡片；成功时隐藏 `qrCard`、停止倒计时、保留成功状态不覆盖。
