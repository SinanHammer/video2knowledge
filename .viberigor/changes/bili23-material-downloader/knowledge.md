---
modules: external-client, worker
tags: bili23, download, material, wbi, cookie-boundary, dash, ffmpeg, subtitle, srt
---

# Knowledge

- bili23 3.0.0 CLI 的 `download` 命令不可用：`parse_url` 固定返回空 `video_qualities`/`audio_qualities`，`select_quality` 抛 `ParseError` 退出 4；`_run_download` 仅占位不下载。应用内 material 需直接调用 B 站 API。
- 有效方案：external 层读取 `cookie.json` 仅给 `api.bilibili.com` 请求加 `Cookie` 头；WBI 签名调用 `x/web-interface/wbi/view` 取目标 `page` 的 `cid`，`x/player/wbi/playurl`（`qn=80`, `fnval=4048`, `fnver=0`, `fourk=1`）取 DASH，视频选最高 ≤80 且优先 `avc1`，音频选最高 id；媒体 URL 只允许 HTTPS Bilibili 主机，备份 URL 回退，且不带 Cookie。
- 媒体下载经 Node `https` 流式写文件并支持 HTTPS_PROXY CONNECT 隧道；DASH 音视频用本机 `ffmpeg -map 0:v:0 -map 1:a:0 -c copy` 合并为 `video.mp4`；`x/player/v2`（非 WBI）字幕 JSON `body[{from,to,content}]` 转 SRT，文件名 `ai-<lang>.srt` 供字幕选择器推断 `ai`/`zh`；`video.nfo` 标记 metadata。
- 安全边界：Cookie 只发 `api.bilibili.com`，错误诊断过滤 cookie/credential/路径，主进程与 renderer 不接触 Cookie；测试断言 CDN/字幕请求无 Cookie。
- 错误映射：缺凭证/未登录码 -101/-2/-111 → `CREDENTIALS_REQUIRED`（needsUser:true）；网络失败 → `NETWORK_ERROR`；ENOSPC → `DISK_FULL`；ffmpeg ENOENT → `FFMPEG_MISSING`；目标 page 缺失 → `EPISODE_NOT_FOUND`；其余 → `DOWNLOAD_FAILED`。
