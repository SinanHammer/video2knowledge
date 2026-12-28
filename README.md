<img src="resources/icon.png" alt="video2knowledge 标识" width="72" />

# video2knowledge · 视频知识速览

粘一条 B 站视频链接，拿到一份带时间锚点的结构化证据包，在应用内置浏览器里交给网页 AI 生成可核验的知识笔记，再粘贴回应用完成校验与归档。

**当前状态：Windows 首版可交付。** 核心链路已实现并通过自动化测试：本地任务管理、B 站链接解析与素材下载、应用内扫码登录、字幕证据包生成、内置浏览器人工操作、任务包提示词一键复制、用户结果校验、任务恢复与阶段时间线。

- 应用形态：Electron 45 + TypeScript + Vite 桌面应用，主进程编排任务，worker 执行外部调用与重活
- 下载与解析：环境检查和链接解析使用外部 `bili23` 3.0.0 CLI；素材下载由应用内 `src/external` 直接调用 B 站 WBI 接口并调用本机 `ffmpeg` 合并音视频
- 处理层：本地证据包（固定 7 文件 `package/`、网页适配版处理规则、模板与自检清单）＋网页 AI 人工粘贴处理
- 交互层：应用内置浏览器面板，可打开 DeepSeek、元宝等预设站点或任意 HTTPS 地址（仅人工登录/操作，不自动抓取 DOM、不自动发送）

## 主要功能

1. **任务管理**：粘贴完整链接、短链或 BV 号规范化为单分 P 任务；七阶段流程为环境检查、解析链接、下载素材、字幕、任务包、人工处理、结果。支持按 B 站主/子分区折叠分组、搜索与筛选，展示分区、标签、UP 主、发布时间、时长、播放/点赞/弹幕与简介信息卡；支持重命名、删除任务和刷新视频信息。
2. **环境检查与链接解析**：调用 `bili23 --version`、`config path`、`parse --json`；配置缺失时自动初始化，解析前刷新 WBI key；未安装 `bili23` 时任务详情给出安装与登录指引。
3. **应用内登录**：顶部导航登录入口展开面板，经 `src/worker` 直接调用 B 站扫码登录接口，渲染层绘制二维码并展示等待扫码/已扫码待确认/已过期/成功/失败等状态；支持取消、超时与过期刷新。扫码成功后把凭据原子写入与 `bili23` 同目录同格式的 `cookie.json`，也仍可用 `bili23 --no-color login qr` 在外部登录。
4. **素材下载**：`material` 阶段通过 B 站 WBI 接口定位目标分 P 的 `cid`，获取 1080P 及以下 DASH 音视频并下载，调用本机 `ffmpeg` 合并为 `source/attempt-NNN/video.mp4`，同时生成可用 `.srt` 字幕与 `video.nfo`；产物做差集与 SHA-256 校验。Cookie 仅由 `src/external` 读取并仅发送给 `api.bilibili.com`，媒体 CDN 与字幕主机不携带 Cookie；应用不显示、记录或导出任何 Cookie 值。
5. **字幕证据包**：按中文人工→中文 AI→指定语言规则选择字幕，校验字幕响应中的 `cid`/`bvid` 与目标一致、句段非空合法且末条结束时间落在目标时长范围内，否则返回 `SUBTITLE_MISMATCH` 且不写任何字幕文件。通过后解析句段、按 600 秒时间桶生成带 cue ID 与时间锚点的证据分块和固定 7 文件 `package/`（处理规则、输出模板、自检清单为网页适配的 v0.6.2 完整规范），并记录 `packageRevision` / `evidenceSha256`；证据版本变化会自动归档旧最终笔记并失效旧完成态。
6. **内置浏览器与提示词**：浏览器面板采用左右分栏，支持折叠/隐藏、紧凑头部与全屏模式；预设 DeepSeek、元宝与自定义 HTTPS 站点入口，按 hostname 隔离站点档案（`persist:v1:<hostname>`），可按单个站点清除档案。提示词栏按分块列出「复制第 N 块」并自动推进，一键把「处理规则＋输出模板＋自检清单＋视频信息＋当前分块字幕」复制到系统剪贴板，用户在网页 AI 中自行粘贴发送。
7. **结果校验**：任务详情提供结果编辑区，可保存草稿到 `result/user-result.md`；校验按 BVID、分 P、时长、时间锚点与当前任务包 cue ID 执行最小完成校验，并绑定 `packageRevision` / `evidenceSha256`。通过后写入 `notes/final.md` 并标记完成；失败保留用户结果并展示稳定错误码与具体原因，修正后可重试。
8. **任务恢复与稳定性**：应用单实例、任务锁、崩溃后无主锁归一化、失败阶段重试、取消当前运行阶段、删除当前 attempt 视频、产物哈希校验、任务根目录失联提示、任务列表与阶段时间线；短阶段 worker 作业有界超时，B 站元数据匿名抓取失败时降级并保留任务状态。

## 交付形态

- Windows 便携 zip：`npm run make` 产出 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`，解压后运行 `video2knowledge.exe`，无需安装器。
- 应用包只包含 Electron 运行时、可执行文件、`resources/app.asar`（仅构建产物与裁剪后的 `package.json`）、`resources/processing-rules/*.md` 和 `resources/icon.ico`；不包含源码、测试、文档、日志或用户数据。应用启动时会校验规则资源文件是否齐全。
- 离线打包：`scripts/forge.mjs` 在 `make`/`package` 时自动使用本机 `%LOCALAPPDATA%/electron/Cache/` 中与 `devDependencies.electron` 版本匹配的 zip；也可用 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` 指定目录。打包前请先关闭正在运行的 `video2knowledge.exe`。
- 运行前置：
  - `bili23` CLI：`pip install bili23-downloader`（环境检查与链接解析依赖，需要命令行可运行 `bili23 --version`）。
  - FFmpeg：需在 `PATH` 中，用于合并 DASH 音视频。
  - 登录：优先使用应用内扫码登录，或在外部运行 `bili23 --no-color login qr`。

## 开发

```sh
npm install
npm start          # 开发模式启动
npm test           # 单元与集成测试（默认不包含真实打包）
npm run typecheck
npm run lint
node scripts/generate-icon.mjs  # 从 resources/icon-source.png 重新生成图标与界面标识
npm run make       # 打包 Windows zip
VIDEO2KNOWLEDGE_PACKAGING=1 npm test -- portable-package   # 真实打包清单断言（PowerShell: $env:VIDEO2KNOWLEDGE_PACKAGING='1'; npm test -- portable-package）
```

首次克隆后启用提交信息 hook：`git config core.hooksPath tools/git-hooks`。

当前版本**不包含**：B 站合集/多分 P 批量处理、无字幕视频的 ASR/Whisper 转写、关键帧抽取/OCR、网页 AI 自动上传/发送/抓取、飞书推送、按 UP 主追更、团队协作、Windows 安装器、代码签名、自动更新与崩溃遥测。

## 文档

- [立项方案](docs/方案-视频知识速览.md)
- 飞书文档：https://my.feishu.cn/wiki/LutNwquNni9Wc2kI6KDck7WNnTh

## 边界

仅个人学习研究使用。下载的原片与字幕不外发、不二次分发。内置浏览器仅用于人工登录与人工操作，不注入脚本或自动操作网页 DOM。字幕、弹幕、模型输出与网页内容一律作为不可信纯文本处理。
