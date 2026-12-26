# Design: bili23-material-downloader

## Context

- `.viberigor/changes/archive/2026-12-25-bili23-config-auto-init/knowledge.md`：bili23 3.0.0 的 `config.json` 需手动/探测时初始化；`parse` 需 `img_key`/`sub_key`。
- `.viberigor/changes/archive/2026-12-26-bili23-wbi-keys/knowledge.md`：parse 前经 nav 刷新 WBI key 可修复 `LINK_PARSE_FAILED`；同时记录 bili23 3.0.0 `download` 必然退出 4 且 `_run_download` 为占位。
- 用户已确认 material 改由应用内实现，并允许 `src/external` 读取 `cookie.json` 仅作 API 认证。本次直接沿用 `bili-wbi-client` 的 nav 取 key 与 WBI 签名算法。

## Goals / Non-Goals

- Goals：目标分 P 1080P DASH 视频+音频下载与 ffmpeg 合并；字幕转 SRT；nfo 元数据；错误码稳定；Cookie 不离开 API 主机与 external 层；可取消；可单测注入。
- Non-Goals：分 P 批量下载、弹幕/封面、付费/DRM/会员绕过、ASR、修复第三方 bili23 包。

## Impact Analysis

- 新增 external 模块：`bili-material-client.ts`、`bili-media-download.ts`；扩展 `bili-wbi-client.ts` 的 `encodeWbiParams`；移除 `bili23-client.ts` 的 `downloadEpisode` 并公开 `resolveConfigPath()`；`stage-worker.ts` 组合两个 client。
- `StageWorkerClient` 接口不变；`verifyArtifacts` 仍由 `Bili23Client` 快照差集与 SHA-256 校验。
- `task.json` 契约不变；attempt 目录内新增 `video.mp4`、`*.srt`、`video.nfo`；临时文件位于 `.bili-work`，结束时清理。

## Decisions

- **D1 应用内实现 material**：bili23 3.0.0 CLI `download` 是占位实现（空画质列表 + `_run_download` 不执行），无法通过命令行修复；应用内调用 B 站公开 API 下载。放弃：修改本机第三方 Python 包（不可分发）、手工下载（不满足链路）。
- **D2 Cookie 边界**：仅 `src/external/bili-material-client.ts` 读取 `cookie.json` 构造 `api.bilibili.com` 请求头；不写日志、错误、任务产物；媒体 CDN 与字幕主机请求不带 Cookie；主进程/renderer 不接触。放弃：把 Cookie 传给 UI 或写入 task 文件（违反隐私边界）。
- **D3 下载接口与主机白名单**：WBI `x/web-interface/wbi/view` 定位 `page`/`cid`；WBI `x/player/wbi/playurl` 取 DASH；`x/player/v2` 取字幕；媒体 URL 仅允许 HTTPS 的 `*.bilivideo.com`/`*.hdslb.com`/`*.bilibili.com` 并支持 backupUrl 回退。放弃：直接信任 API 返回任意 URL（SSRF/泄漏风险）。
- **D4 输出与产物**：固定命名 `video.mp4`、`ai-<lang>.srt`/`human-<lang>.srt`、`video.nfo`，与现有 `verifyArtifacts`/`discoverSubtitles` 的名称推断兼容。放弃：依赖外部工具文件名模板（契约不稳定）。
- **D5 ffmpeg**：DASH 音视频用本机 `ffmpeg -c copy` 合并；缺失或失败映射 `FFMPEG_MISSING`/`DOWNLOAD_FAILED`。放弃：自行实现 mp4 mux（复杂且风险高）。
- **D6 取消**：`killChild()` 中止活动 HTTPS 请求并 kill ffmpeg；`close` 事件组合调用两个 client 的 kill。放弃：只在 worker 层超时（大文件下载需要及时释放）。
- **D7 错误码**：复用既有稳定错误码，不新增公共错误码；未登录码（-101/-2/-111）映射 `CREDENTIALS_REQUIRED`。

## Compatibility

- `task.json` schemaVersion 1 与 IPC 不变；不读取/修改旧任务文件；旧任务 material 可直接重试生成新 attempt。
- `cookie.json` 形状不变（仍 4 字段），material 只读不写。
- 依赖新增：本机 `ffmpeg`（缺失时明确提示）；不再依赖 bili23 `download` 命令。

## Regression Scope

- 全量 `npm test`；`npm run lint`；`npm run typecheck`；`npm run make`；真实短视频下载验证；bili23 parse/WBI 同步与环境检查回归。

## Rollback

- 代码回退到 `36e881c` 即可恢复旧行为（material 调用 bili23 download 并失败）；无数据库/契约迁移。
- 规格/架构/PRD/规则的回退随同一次 revert。

## Risks / Trade-offs

- 本机无 ffmpeg → 返回 `FFMPEG_MISSING`，不静默产出无音频视频。
- Bilibili 接口/WBI 变更 → API 失败时明确报 `NETWORK_ERROR`/`DOWNLOAD_FAILED`，不绕过风控。
- Cookie 读取扩大信任面 → 仅 external 单文件读取、测试断言 CDN/字幕请求无 Cookie、错误输出不含 Cookie；主进程与 renderer 静态边界测试继续拦截。
- 大文件下载耗时与内存 → 流式写文件而非整块缓冲；使用 30s 无活动超时和备份 URL 回退。
