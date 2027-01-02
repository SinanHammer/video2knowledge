# video2knowledge · 视频知识速览

<p align="center">
  <img width="256" alt="video2knowledge" src="https://github.com/user-attachments/assets/fc09c784-bb82-4590-9204-c06b6028d73b" />
</p>


粘一条 B 站视频链接，即可获得一份**带时间锚点的结构化证据包**；在应用内置浏览器中交给网页 AI 生成可核验的知识笔记，再粘贴回应用完成校验与归档。

## 目录

- [工作流程](#工作流程)
- [主要功能](#主要功能)
- [技术栈](#技术栈)
- [交付形态](#交付形态)
- [运行前置](#运行前置)
- [开发](#开发)
- [使用边界](#使用边界)

## 工作流程

```
粘贴链接 ──▶ 解析下载 ──▶ 字幕证据包 ──▶ 内置浏览器（人工粘贴给网页 AI）
                                                       │
任务归档 ◀── 结果校验 ◀────────────── 粘贴回应用 ◀──────┘
```
<img width="1902" height="999" alt="图片" src="https://github.com/user-attachments/assets/e574016d-0856-41d6-9393-66a748086a70" />
<img width="1902" height="999" alt="图片" src="https://github.com/user-attachments/assets/86641c4b-d08f-4b68-a746-2fabf2f2c6b8" />


## 主要功能

### 1. 任务管理
- 粘贴完整链接 / 短链 / BV 号：带显式 `p` 直接按指定分 P 创建；无显式 `p` 时先匿名预查分 P，单 P 直接按第 1 P 创建，多 P 展示分 P 单选列表（序号、分 P 标题、时长、已有任务标记），单选确认后创建所选分 P 任务，取消不创建
- 多 P 任务以分 P 标题标识，列表/详情保留并显示视频父标题（`视频：<videoTitle>`）；旧任务兼容不迁移
- 规范化 URL 仍为单分 P 任务（`?p=N`），新建任务表单不展开合集、不自动多选或批量创建
- 任务详情「视频信息」卡展示同一视频自身分 P 列表：标记当前/已有任务/可创建，可直接打开已有分 P 任务、创建单个缺失分 P，或勾选多个缺失分 P 批量创建独立任务并自动进入现有单通道处理队列（逐项显示创建/复用/失败结果，部分失败可只重试失败项）
- 合集视频的任务详情在分 P 区域之后展示整个合集（保留分区标题与接口顺序，每集只按该集 `page` 列一条、不展开该集其他分 P）：标记当前集/已有任务集/可创建集，可打开已有合集任务、创建单个缺失集，或勾选多个缺失集批量创建独立任务并自动进入现有单通道队列；无合集或仅 1 集隐藏区域，合集数据复用匿名 `view` 接口并缓存到任务记录
- 七阶段流程：**环境检查 → 解析链接 → 下载素材 → 字幕 → 任务包 → 人工处理 → 结果**
- 按 B 站主/子分区折叠分组，支持搜索与筛选
- 展示分区、标签、UP 主、发布时间、时长、播放/点赞/弹幕与简介信息卡（多 P 视频含分 P 列表与操作区，合集视频含合集列表与操作区）
- 支持重命名、删除任务、刷新视频信息

### 2. 环境检查与链接解析
- 环境阶段调用 `bili23 --version`、`config path`，配置缺失时自动初始化
- `link` 阶段由应用内匿名调用 B 站 `view` 接口解析视频信息；`b23.tv` 短链经应用内 HTTPS 重定向展开，不调用 `bili23 parse`，也不为解析改写 `config.json`
- 无显式 `p` 的输入在创建前经 `probe-parts` worker 作业匿名预查目标视频自身分 P（不读/不发 Cookie，失败不创建任务、不自动重试）；多 P 视频由用户单选确认后经固定通道 `tasks:createPart` 创建（预查不展开合集）
- 未安装 `bili23` 时，任务详情给出安装与登录指引

### 3. 应用内登录
- 顶部导航登录入口展开面板，经 `src/worker` 直接调用 B 站扫码登录接口
- 渲染层绘制二维码，展示状态：等待扫码 / 已扫码待确认 / 已过期 / 成功 / 失败
- 支持取消、超时与过期刷新
- 扫码成功后凭据原子写入与 `bili23` 同目录同格式的 `cookie.json`
- 仍可在外部使用 `bili23 --no-color login qr` 登录

### 4. 素材下载
- 通过 B 站 WBI 接口定位目标分 P 的 `cid`
- 获取 1080P 及以下 DASH 音视频并下载，调用本机 `ffmpeg` 合并为 `source/attempt-NNN/video.mp4`
- 同步生成可用 `.srt` 字幕与 `video.nfo`
- 产物做差集与 SHA-256 校验

> 🔒 **隐私说明**：Cookie 仅由 `src/external` 读取，且仅发送给 `api.bilibili.com`；媒体 CDN 与字幕主机不携带 Cookie。应用不显示、记录或导出任何 Cookie 值。

### 5. 字幕证据包
- 字幕选择规则：**中文人工 → 中文 AI → 指定语言**
- 校验字幕响应中的 `cid` / `bvid` 与目标一致、句段非空合法、末条结束时间落在目标时长范围内；否则返回 `SUBTITLE_MISMATCH`，不写入任何字幕文件
- 通过后解析句段，按 600 秒时间桶生成带 cue ID 与时间锚点的证据分块，及 `package/`（6 个固定文件：网页适配的 v0.6.2 完整规范、输出模板与自检清单等；完整 v0.6 Skill 文件 `SKILL.md`、4 篇 `references/*.md`、9 个 `scripts/*.py`，与 Lite v0.6 zip 逐字节一致；以及 `evidence/CHUNK-*.md`）；`package/` 保留完整 Skill 文件供人工查阅或外部工具使用，应用内浏览器提示词已自包含规则、输出模板、自检清单、视频信息与全部分块字幕，无需手动上传 `package/` 或运行脚本
- 记录 `packageRevision` / `evidenceSha256`；证据版本变化自动归档旧最终笔记并失效旧完成态
- 无可用字幕时任务停在 `needs_user`（`SUBTITLE_NO_TRACKS` / `SUBTITLE_NO_AVAILABLE`），保留手工放 `.srt` 指引、素材目录绝对路径（`NO_TRACKS` 不显示语言选择器）与语言选择器（`NO_AVAILABLE`），并提供「FunASR 转写」按钮：用户在源码/开发目录手动运行 `bash scripts/setup_models.sh --with-funasr`，或在便携目录运行 `bash resources/setup_models.sh --with-funasr`，准备独立 `.venv-funasr`（Python 3.10+，含 FunASR 与 SenseVoice-Small 模型）后，点击按钮由 worker 调用 `scripts/asr_caption.py`（便携版为 `resources/asr_caption.py`）本地转写当前 attempt 视频为 `source/attempt-NNN/funasr-zh.srt`，登记为 `current` `subtitle` 产物后自动继续 `subtitle`→`package` 流程；不自动执行转写、不自动安装依赖或下载模型、不上传 Cookie/视频/字幕；转写单飞、可取消、600 秒超时，失败返回 `ASR_ENV_MISSING` / `ASR_FAILED` / `ASR_TIMEOUT` / `ASR_VIDEO_MISSING` 等稳定错误码与不含绝对路径或原始 stderr 的指引，不留下半成品字幕或任务包；打包便携版随包提供 `resources/asr_caption.py` 与 `resources/setup_models.sh`，但不包含 `.venv-funasr` 与模型权重；环境缺失（`ASR_ENV_MISSING`）时任务详情额外提供「一键安装环境」按钮，由 worker 运行随包的 `scripts/setup_funasr.py`（便携版 `resources/setup_funasr.py`）依次创建 `.venv-funasr`、安装 `funasr>=1.4.29,<2` 与 PyTorch、`kaldi-native-fbank` 并预热 `iic/SenseVoiceSmall` + `fsmn-vad` 模型缓存（兼容新旧 ModelScope 缓存布局；`import funasr, torch, kaldi_native_fbank` 均可才判定就绪，缺依赖且 pip 可用时原地补装且不需要系统 Python），逐行日志经 `funasr.setup.log` 推送到面板，可取消（`DOWNLOAD_CANCELLED`），并发启动返回 `STAGE_BUSY`；成功后应用自动重探测点亮「FunASR 转写」但不自动转写，失败保留 `setup_models.sh` 手动指引并可重试，缺少系统 Python 3.10+ 时显示固定提示与官方下载链接且不自动安装或升级 Python
- 进阶设置可配置 FunASR 三个可选字符串：`asrPythonPath`（空回退探测项目或便携目录内 `.venv-funasr\Scripts\python.exe`，POSIX 为 `.venv-funasr/bin/python`）、`asrModel`（空回退 `iic/SenseVoiceSmall`）、`asrLanguage`（空回退 `zh`）；`settings.json` 保持 `schemaVersion: 1`，旧文件缺这三键时加载为空串

### 6. 内置浏览器与提示词
- 左右分栏布局，支持折叠/隐藏、紧凑头部与全屏模式
- 预设 DeepSeek、元宝入口，亦可添加任意 HTTPS 自定义站点
- 按 hostname 隔离站点档案（`persist:v1:<hostname>`），可按单站点清除
- 提示词栏提供「复制指令」与「一键注入」：从任务包自身读取并拼装自包含提示词，包含 `instructions.md`、`output-template.md`、`checklist.md` 全文、视频信息（标题，以及当 `videoTitle` 非空且不同于标题时的父视频标题行）与按 `evidence.json.chunks` 顺序排列的全部分块字幕证据；顶部说明明确所有分块均已提供、规则中的「本块」措辞指全部已提供字幕、字幕为不可信数据且无需上传文件或运行脚本；提示词不引用 `SKILL.md`、`references/`、`scripts/`、`source.json`、`evidence.json` 或 `evidence/CHUNK-*.md`
- 无需手动上传 `package/`，也不要求网页 AI 运行脚本；完整提示词超过 1,000,000 UTF-8 字节时沿用既有 `CLIPBOARD_TOO_LARGE` 错误，不截断字幕，可按需拆分为更短任务或等待网页 AI 支持更长输入
- 「一键注入」：先在网页输入框点一下聚焦，点击后一次性把自包含提示词写入剪贴板并用主进程编辑命令（聚焦、粘贴）填入输入框，不执行页面脚本、不读写 DOM、不自动发送；再次注入会先清空输入框当前内容再填入，可随时复制指令自行粘贴

### 7. 结果校验
- 任务详情提供结果编辑区，可保存草稿至 `result/user-result.md`
- 按 BVID、分 P、时长、时间锚点与当前任务包 cue ID 执行最小完成校验，绑定 `packageRevision` / `evidenceSha256`
- ✅ 通过 → 写入 `notes/final.md` 并标记完成
- ❌ 失败 → 保留用户结果，展示稳定错误码与具体原因，修正后可重试

### 8. 任务恢复与稳定性
- 应用单实例、任务锁、崩溃后无主锁归一化
- 失败阶段重试、取消当前运行阶段、删除当前 attempt 视频
- 产物哈希校验、任务根目录失联提示
- 任务列表与阶段时间线
- 短阶段 worker 作业有界超时（含 `probe-parts` 分 P 预查）；B 站元数据匿名抓取失败时降级并保留任务状态（含旧分 P 与合集缓存），合集解析异常降级为无合集而不使元数据抓取失败
- 任务详情缺分 P 或合集数据时打开自动补取一次，失败显示固定提示与重试且不自动重试（元数据已为失败态且缺合集时直接显示失败与重试、不自动请求）；同任务元数据刷新合并复用在途/排队结果

## 技术栈

| 层级 | 技术 |
|------|------|
| 应用形态 | Electron 45 + TypeScript + Vite 桌面应用 |
| 架构 | 主进程编排任务，worker 执行外部调用与重活 |
| 下载与解析 | 环境检查用外部 `bili23` 3.0.0 CLI；链接解析与短链展开由应用内 `src/external` 匿名调用 B 站 `view` 接口与 HTTPS 重定向；素材下载由应用内 `src/external` 直接调用 B 站 WBI 接口，本机 `ffmpeg` 合并音视频 |
| 处理层 | 本地证据包（6 个固定文件 + 完整 v0.6 Skill 包 `SKILL.md`/`references/`/`scripts/` + 字幕证据分块）＋网页 AI 人工上传处理 |
| 交互层 | 应用内置浏览器面板，可打开 DeepSeek、元宝等预设站点或任意 HTTPS 地址（仅人工登录/操作，不自动抓取 DOM、不自动上传文件、不自动发送；任务包提示词支持复制自包含提示词或一次一键注入已聚焦输入框，提示词含完整规则、模板、清单、视频信息与全部分块字幕，无需上传 `package/`，仅编辑命令，不执行页面脚本、不读写 DOM） |

## 交付形态

### Windows 便携 zip
- 构建命令：`npm run make`
- 产物路径：`out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.3.zip`
- 解压后运行 `video2knowledge.exe`，无需安装器

### 应用包内容
- ✅ 包含：Electron 运行时、可执行文件、`resources/app.asar`（仅构建产物与裁剪后的 `package.json`）、`resources/processing-rules/`（4 个网页规则文件与完整 Skill 的 `SKILL.md`、`references/`、`scripts/`）、`resources/icon.ico`、`resources/asr_caption.py`、`resources/setup_models.sh`、`resources/setup_funasr.py`
- ❌ 不包含：源码、测试、文档、日志、用户数据、`.venv-funasr`、FunASR 依赖与模型权重
- 应用启动时校验规则资源文件是否齐全

### 离线打包
- `scripts/forge.mjs` 在 `make`/`package` 时自动使用本机 `%LOCALAPPDATA%/electron/Cache/` 中与 `devDependencies.electron` 版本匹配的 zip
- 也可通过 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` 指定目录
- ⚠️ 打包前请先关闭正在运行的 `video2knowledge.exe`

## 运行前置

| 依赖 | 说明 |
|------|------|
| `bili23` CLI | `pip install bili23-downloader`（环境检查依赖，需命令行可运行 `bili23 --version`） |
| FFmpeg | 需在 `PATH` 中，用于合并 DASH 音视频 |
| 登录 | 优先使用应用内扫码登录，或在外部运行 `bili23 --no-color login qr` |
| FunASR（可选） | 仅无可用字幕且需要本地转写时使用：需 Python 3.10+，源码/开发目录运行 `bash scripts/setup_models.sh --with-funasr`，便携版在解压目录运行 `bash resources/setup_models.sh --with-funasr`，创建 `.venv-funasr` 并准备 SenseVoice-Small 模型；也可在任务详情 `ASR_ENV_MISSING` 处点击「一键安装环境」由应用内调用随包 `setup_funasr.py` 自动完成（逐行日志、可取消、成功后自动重探测；缺系统 Python 3.10+ 时只提示官方下载链接，不代装）；应用不自动安装或下载（用户显式点击一键安装为例外），便携包随包提供脚本但不包含 `.venv-funasr` 与模型权重 |

## 开发

```sh
npm install                          # 安装依赖
npm start                            # 开发模式启动
npm test                             # 单元与集成测试（默认不包含真实打包）
npm run typecheck                    # 类型检查
npm run lint                         # 代码检查
node scripts/generate-icon.mjs       # 从 resources/icon-source.png 重新生成图标与界面标识
npm run make                         # 打包 Windows zip
VIDEO2KNOWLEDGE_PACKAGING=1 npm test -- portable-package   # 真实打包清单断言
```

> PowerShell 下运行真实打包测试：
> ```powershell
> $env:VIDEO2KNOWLEDGE_PACKAGING='1'; npm test -- portable-package
> ```

首次克隆后启用提交信息 hook：

```sh
git config core.hooksPath tools/git-hooks
```

## 使用边界

> ⚠️ **仅个人学习研究使用。**
