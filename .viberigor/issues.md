# 范围外问题

提交方式：未设置
提交位置：未设置

## I-001 bili23 3.0.0 CLI 的 download 命令必然退出 4 且不执行实际下载

- 状态：已修复（bili23-material-downloader）
- 严重程度：高
- 发现于：2026-12-25，bili23-wbi-keys，阶段 1，提交 af145e1
- 位置：`src/external/bili23-client.ts:274`（`downloadEpisode` 调用 `bili23 download`）；外部 bili23 3.0.0 包内 `cli/commands/download.py:243`（`_select_quality` 校验空画质列表）、`cli/commands/download.py:128`（`_run_download` 占位，未执行下载，仅 `download.py:144` 引用 `Downloader`）、`cli/commands/_shared.py:96`（`video_qualities`/`audio_qualities` 固定返回空数组）、`cli/interact/quality_selector.py:149`（列表为空时抛 `ParseError`）
- 现象：`bili23 --no-color download "https://www.bilibili.com/video/BV14TUozyEh8?p=1" -o <dir> --non-interactive --episodes 1 --video-quality 80 --subtitle srt --metadata nfo --dry-run` 退出码 4，stdout/stderr 均为空；去掉 `--dry-run` 同样在解析阶段退出 4。`bili23 parse --json` 输出的 `video_qualities`、`audio_qualities` 均为 `[]`。
- 预期：material 阶段能通过 `bili23 download` 下载目标分 P 的音视频与字幕文件；依据 `.viberigor/specs/bili23-download/spec.md` 的 `Material downloads only the target episode into an isolated attempt directory`。
- 复现：在安装 bili23 3.0.0 的环境执行 `bili23 --no-color download "https://www.bilibili.com/video/BV14TUozyEh8?p=1" -o <任意目录> --non-interactive --episodes 1 --video-quality 80 --subtitle srt --metadata nfo --dry-run`，观察退出码 4、无输出。
- 影响：所有任务在 `material` 阶段都无法成功；即使 parse/link 修复，重试后仍会在下载素材失败（应用会把退出码 4 映射为 `LINK_PARSE_FAILED`）。
- 范围外的原因：用户确认本次只交付「解析链接 / WBI key 同步」修复；download 不兼容涉及升级/替换 bili23 或应用侧实现下载的架构取舍，另开任务处理。
- 补充：2026-12-25 现场 `bili23 --version` = 3.0.0，PyPI 最新版本也是 3.0.0；外部包内源码注释标注 download 为 T5.1 占位实现。
