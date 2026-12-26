# Verification

## 起点
- HEAD `36e881c`（工作区干净；执行段 19 已归档）。

## 现场排查
- 任务 `C:\Users\ThinkPad\Desktop\20261225T150939-BV14TUozyEh8-p1\task.json`（2026-12-26 00:26:40）：environment succeeded，link attempt 3 succeeded（`AI幼儿园教程`，duration 2021），material attempt 1 failed `LINK_PARSE_FAILED`。
- `bili23 --no-color download "https://www.bilibili.com/video/BV14TUozyEh8?p=1" -o <tmp> --non-interactive --episodes 1 --video-quality 80 --subtitle srt --metadata nfo --dry-run` 退出 4、stdout/stderr 为空。源码定位：`cli/commands/_shared.py:96` 固定返回空画质数组；`cli/interact/quality_selector.py:149` 空列表抛 `ParseError`；`cli/commands/download.py:128` `_run_download` 仅占位引用 `Downloader`。
- 带当前 cookie 的 API 探查：`x/web-interface/wbi/view` code 0、cid=44626283686；`x/player/wbi/playurl`（qn=80, fnval=4048）code 0，DASH 视频 id 80（avc1 1920x1080）、音频 30280；`x/player/v2` code 0，字幕 `ai-zh`/`ai-ja`；本机 ffmpeg 8.0.1 可用。

## 自动化验证
- 新增 `tests/unit/bili-material-client.test.ts`：成功流程（视频/音频/ffmpeg 合并/SRT/NFO、API Cookie 头存在、媒体/字幕无 Cookie、WBI 签名参数、目标 page 选择）、缺凭证、API 未登录、EPISODE_NOT_FOUND、网络失败、备用 URL 回退、磁盘不足、ffmpeg 缺失、无字幕仍成功。
- 新增 `tests/unit/bili-media-download.test.ts`：HTTPS 主机白名单策略。
- 更新 `tests/unit/bili-wbi-client.test.ts`：WBI 签名固定向量（与 Python 算法一致）。
- 更新 `tests/unit/bili23-client.test.ts`：移除 bili23 downloadEpisode 旧断言，保留 parse/WBI/产物校验。
- 相关单测：`npx vitest run tests/unit/bili-material-client.test.ts tests/unit/bili-media-download.test.ts tests/unit/bili-wbi-client.test.ts tests/unit/bili23-client.test.ts tests/unit/stage-worker.test.ts` → 48+ passed。
- 真实环境临时用例（已删除）：`new BiliMaterialClient({ resolveConfigPath: realConfigPath }).downloadEpisode({ source: 'https://www.bilibili.com/video/BV1GJ411x7h7?p=1', outputDir, episodeNumber: 1 })` → `{"ok":true}`，耗时约 7.5s，产出 `video.mp4` 75,234,071 字节、`ai-zh.srt` 1,364 字节、`video.nfo` 417 字节。
- 全量 `$env:NO_COLOR='1'; npx vitest run --reporter=dot` → 40 files / 447 passed / 3 skipped（首轮 `task-lock.test.ts` 已知 flaky 失败，重跑通过）。
- `npm run lint`、`npm run typecheck`：退出 0；`npm run make` 结果见执行段 20。

## 范围与未覆盖
- 用户确认方案：应用内实现下载，允许 `src/external` 读取 `cookie.json` 仅作 API 认证。
- 未用目标 50 分钟视频做完整下载（避免大文件）；已用同接口短视频实测真实下载/合并/字幕/nfo。用户使用新打包版重试目标任务验证 material 通过。
