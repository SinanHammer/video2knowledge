# Proposal

## Why

扫码登录成功后（`cookie.json` 已写入），环境检查仍失败：`CONFIG_ERROR bili23 配置错误。`，页面提示运行 `bili23 --no-color login qr` 初始化配置。

## Root Cause

- `Bili23Client.probeEnvironment()` 要求 `config.json` 存在，否则报 `CONFIG_ERROR`。
- bili23 3.0.0 的 `Config` 只在 `config set` 等保存操作时才写 `config.json`；仅 `bili23 --no-color login qr` 只写 `cookie.json`，不会创建 `config.json`，因此页面指引无法解决该错误。
- 应用内登录流程直接写 `cookie.json`，也没有初始化 `config.json`。

## Fix

- `probeEnvironment()`：`config.json` 缺失时先执行 `bili23 --no-color config set video_quality_id 80`，用 bili23 自身默认值写出版本匹配的 `config.json`；初始化失败或文件仍不存在时才报 `CONFIG_ERROR`。
- 本机已执行该命令初始化 `%LOCALAPPDATA%\Bili23-Downloader\Bili23-Downloader\config.json`；`cookie.json` 已由应用登录写入。
- 同时修复登录成功后面板仍显示空白二维码卡片与 166 秒倒计时的问题（成功时隐藏卡片、停止并清空倒计时、保留成功状态文案）。

## Acceptance

- 缺失 `config.json` 时环境检查自动初始化并成功；初始化失败仍报 `CONFIG_ERROR`。
- 登录成功面板不再显示二维码卡片/倒计时。
