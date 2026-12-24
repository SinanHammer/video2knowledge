# video2knowledge · 视频知识速览

粘一条 B 站链接，拿到一份带时间锚点的结构化证据包，交给网页 AI 生成可核验的知识笔记。

**当前状态：首版可交付 Windows 便携包。** 核心链路已实现并通过自动化测试：本地任务记录、`bili23` 链接解析与下载（不读取 Cookie）、字幕证据包生成、内置浏览器人工登录与上传、用户结果校验、任务恢复与阶段时间线。

- 下载层：Bili23 Downloader CLI（外部依赖，命令入口 `bili23`，不随应用打包）
- 处理层：本地证据包（`package/`、规则、模板、校对清单）＋网页 AI 人工粘贴处理
- 交互层：Electron 内置浏览器，可登录 DeepSeek、元宝等网页版（仅人工登录/操作，不自动抓取 DOM）

## 首版功能

1. **取链接**：粘贴完整链接、短链或 BV 号，规范化后创建本地任务。
2. **环境检查与解析**：调用 `bili23 --version`、`bili23 config path`、`bili23 parse --json`；未安装 `bili23` 时任务详情给出安装与登录指引。
3. **下载素材**：调用 `bili23 download --non-interactive` 下载视频、字幕 srt、弹幕 xml、元数据 nfo、封面到独立 attempt 目录，并生成 SHA-256 产物清单。
4. **字幕证据包**：按中文人工→中文 AI→指定语言规则选字幕，解析句段，生成带 cue ID 与时间锚点的证据包和规则文件。
5. **内置浏览器**：人工登录网页 AI，上传或粘贴任务包；不自动操作页面。
6. **结果校验**：覆盖 `result/user-result.md`，按 BVID、时长、cue ID 校验，通过后写入 `notes/final.md`；失败保留用户结果与错误码。
7. **任务恢复**：任务列表、阶段时间线、应用单实例、任务锁、失败阶段重试、取消当前阶段、删除视频、产物哈希校验。

## 交付形态

- Windows 便携 zip：`npm run make` 产出 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`，解压后运行 `video2knowledge.exe`，无需安装器。
- 应用包只包含 Electron 运行时、可执行文件、`resources/app.asar`（仅构建产物与裁剪后的 `package.json`）、`resources/processing-rules/*.md` 和 `resources/icon.ico`；不包含源码、测试、文档、日志或用户数据。
- 离线打包：`scripts/forge.mjs` 在 `make`/`package` 时自动使用本机 `%LOCALAPPDATA%/electron/Cache/` 中与 `devDependencies.electron` 版本匹配的 zip；也可用 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` 指定目录。
- `bili23` 需单独安装（`pip install bili23-downloader`），登录通过 `bili23 --no-color login qr` 在外部完成；应用不读取或导出 Cookie。

## 开发

```sh
npm install
npm start          # 开发模式启动
npm test           # 单元与集成测试（默认不包含真实打包）
npm run typecheck
npm run lint
npm run make       # 打包 Windows zip
VIDEO2KNOWLEDGE_PACKAGING=1 npm test -- portable-package   # 真实打包清单断言（PowerShell: $env:VIDEO2KNOWLEDGE_PACKAGING='1'; npm test -- portable-package）
```

首版**不包含**：B 站合集/多分 P 批量处理、无字幕视频的 ASR/Whisper 转写、关键帧抽取/OCR、网页 AI 自动上传与抓取、飞书推送、按 UP 主追更、团队协作、Windows 安装器、代码签名、自动更新与崩溃遥测。

## 文档

- [立项方案](docs/方案-视频知识速览.md)
- 飞书文档：https://my.feishu.cn/wiki/LutNwquNni9Wc2kI6KDck7WNnTh

## 边界

仅个人学习研究使用。下载的原片与字幕不外发、不二次分发。内置浏览器仅人工登录与操作。
