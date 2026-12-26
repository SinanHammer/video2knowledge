# Proposal

## Why

任务 `20261225T150939-BV14TUozyEh8-p1` 的 link 阶段已成功（标题「AI幼儿园教程」，duration 2021，episode 1），material 第 1 次尝试失败 `LINK_PARSE_FAILED`。

现场与源码证据：

- `bili23 --no-color download "<url>" -o <dir> --non-interactive --episodes 1 --video-quality 80 --subtitle srt --metadata nfo --dry-run` 退出 4、stdout/stderr 为空。
- bili23 3.0.0 包内 `cli/commands/_shared.py:96` 固定返回 `"video_qualities": []` / `"audio_qualities": []`，`cli/interact/quality_selector.py:149` 在列表为空时抛 `ParseError`；`cli/commands/download.py:128` 的 `_run_download` 只是占位，仅引用 `Downloader` 不执行下载。因此 `bili23 download` 在 3.0.0 中必然退出 4，且不产生任何素材。
- 应用把退出码 4 映射为 `LINK_PARSE_FAILED`，导致 material 阶段显示误导性的解析失败。
- 目标视频与账号可正常获取素材：带当前 `cookie.json` 调用 `x/web-interface/wbi/view` 返回 `cid`，`x/player/wbi/playurl`（`qn=80, fnval=4048`）返回 1080P DASH 音视频（视频 id 80、音频 30280），`x/player/v2` 返回 AI 字幕 `ai-zh`/`ai-ja`；本机 `ffmpeg` 8.0.1 可用。
- 用户选择「应用内实现下载」：允许 `src/external` 层读取 `cookie.json` 仅作 B 站 API 认证，不显示/记录/导出 Cookie 值，主进程与 renderer 不接触。

## Classification

- **Type**: bugfix + 最小架构调整（material 下载实现从外部 bili23 CLI 改为应用内 `src/external`）
- **Level**: L3（C3/R3）。涉及 material 核心链路、Cookie 信任边界和外部接口调用策略，已由用户在本次会话明确确认方案。

## What Changes

1. 新增 `src/external/bili-material-client.ts`：material 阶段通过 B 站 WBI API 直接下载目标分 P：
   - 读取 `bili23 config path` 同目录的 `cookie.json`（仅外部层，作为 `api.bilibili.com` 请求的 `Cookie` 头；缺失/未登录返回 `CREDENTIALS_REQUIRED`）。
   - WBI 签名请求 `x/web-interface/wbi/view` 定位 `page === episodeNumber` 的 `cid`；缺失返回 `EPISODE_NOT_FOUND`。
   - WBI 签名请求 `x/player/wbi/playurl`（`qn=80`, `fnval=4048`, `fnver=0`, `fourk=1`），选择最高 ≤80 的 DASH 视频（优先 `avc1`）与最高音频。
   - 通过 HTTPS 下载媒体（仅允许 `*.bilivideo.com`/`*.hdslb.com`/`*.bilibili.com`，支持备份 URL 回退，不发送 Cookie），用本机 `ffmpeg` 合并为 `video.mp4`；ffmpeg 缺失返回 `FFMPEG_MISSING`。
   - 调用 `x/player/v2` 将字幕 JSON 转为 SRT（`ai-<lang>.srt` / `human-<lang>.srt`），并写 `video.nfo` 元数据。
   - 失败映射 `CREDENTIALS_REQUIRED`（`needsUser:true`）、`NETWORK_ERROR`、`DISK_FULL`、`EPISODE_NOT_FOUND`、`FFMPEG_MISSING`、`DOWNLOAD_FAILED`、`CONFIG_ERROR`。
2. 新增 `src/external/bili-media-download.ts`：支持代理 CONNECT 隧道、重定向与主机白名单的流式下载器；`killChild()` 可中止活动请求/ffmpeg。
3. `src/worker/stage-worker.ts` 组合 `Bili23Client`（环境/解析/产物校验）与 `BiliMaterialClient`（material）；`Bili23Client` 移除 bili23 `downloadEpisode` 调用并公开 `resolveConfigPath()`。
4. 规格与架构同步：`.viberigor/specs/bili23-download/spec.md`、`architecture.md`、`prd.md`、`rules/project.md`。
5. 范围外问题 `I-001` 标记为已修复。

## Existing Behavior To Preserve

- `link` 阶段仍调用 `bili23 --no-color parse "<canonicalUrl>" --json` 并同步 WBI key 到 `config.json`；`LINK_PARSE_FAILED` 等退出码映射不变。
- `task.json` 契约与阶段状态机不变：material 仍写入新的 `source/attempt-NNN/`，产物仍由 `verifyArtifacts` 做差集、SHA-256 和大小校验。
- 不触碰 `cookie.json` 内容显示/导出/日志；主进程与 renderer 不读取 Cookie。
- 不下载其他分 P、弹幕或封面；字幕缺失不使 material 失败（由 subtitle 阶段处理）。
- 登录失效仍提示 `bili23 --no-color login qr`；推送/PR/合并/发布仍需用户当次明确同意。

## Acceptance Criteria

1. material 阶段不再调用 `bili23 download`；目标分 P 生成 `source/attempt-NNN/video.mp4`、可用的 `.srt` 字幕与 `video.nfo`，不产生其他分 P、弹幕、封面文件。
2. `Cookie` 头只发送给 `api.bilibili.com`，不得发送给媒体 CDN 或字幕主机；测试与错误输出中不出现 Cookie 值。
3. 缺少凭证、API 未登录码返回 `CREDENTIALS_REQUIRED`（`needsUser:true`）；API/网络失败返回 `NETWORK_ERROR`；无目标分 P 返回 `EPISODE_NOT_FOUND`；ffmpeg 缺失返回 `FFMPEG_MISSING`；磁盘不足返回 `DISK_FULL`；其余失败返回 `DOWNLOAD_FAILED`。
4. 单元测试、全量测试、`npm run lint`、`npm run typecheck`、`npm run make` 通过；真实环境下载一个短视频验证 mp4/srt/nfo 生成。
5. 目标任务的 material 阶段可由新打包版重试成功（用户操作验证）。

## Capabilities

### Modified Capabilities

- `bili23-download`: material 下载实现改为应用内 B 站 API 客户端，更新 WBI、material、产物校验与错误码相关行为。

## Impact

- 直接改动 `src/external/bili-material-client.ts`、`src/external/bili-media-download.ts`、`src/external/bili-wbi-client.ts`、`src/external/bili23-client.ts`、`src/worker/stage-worker.ts` 及对应单测。
- 架构/约束更新：允许 `src/external` 层为 material 认证读取 `cookie.json`；material 不再依赖 bili23 CLI `download`；DASH 音视频合并依赖本机 `ffmpeg`。
- 外部状态：不修改 `cookie.json`；只在临时工作目录和 attempt 目录写入下载产物，成功后清理 `.bili-work`。
