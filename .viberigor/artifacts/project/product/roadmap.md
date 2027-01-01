# 首版拆分

按顺序交付。每个变更走一遍任务流程，变更名就是它的需求目录名 `.viberigor/changes/<变更名>/`。

| 顺序 | 变更名 | 交付内容 | 覆盖的需求 | 前置变更 | 状态 |
|---|---|---|---|---|---|
| 1 | `project-skeleton` | Electron Forge + TypeScript + Vite 可运行壳；`npm start`、测试框架、`npm run typecheck`、`npm run lint` 和仓库内规则检查命令；用户选择任务根目录；BV 号/完整 URL 规范化并创建、列出和读取 JSON 任务记录 | R1（部分：BV 号和本地 URL 规范化）、R2（部分：默认第 1 P 与 `p` 参数）、R10（部分：任务状态落盘） | 无 | 已完成 |
| 2 | `browser-workspace` | 主窗口嵌入 `WebContentsView`；DeepSeek、元宝预设入口和自定义 HTTPS 地址（可记住/临时）；按 hostname 使用 `persist:v1:<hostname>`；拒绝非 HTTPS、越权窗口和 Node 注入；重启保留站点档案；按单个 hostname 清除档案 | R7、R8（部分：用户可登录并在内置浏览器人工上传/粘贴任务包）、R12（部分：站点档案与任务数据隔离） | 1 | 已完成 |
| 3 | `bili23-link-download` | 调用 `bili23 --version`、`config path`、`parse --json` 和 `download --non-interactive`；目标分 P、独立 attempt 目录、产物差集扫描、SHA-256 清单、退出码映射和失败重试；不读取 Cookie | R1、R2、R3、R4、R11（部分：环境与下载失败可见） | 1 | 已完成 |
| 4 | `subtitle-evidence-package` | 发现候选 SRT；中文人工→中文 AI→指定语言规则；解析字幕句段；按目标分 P 生成 cue ID 与证据分块；生成 `package/`、规则、模板、校验说明和 `packageRevision/evidenceSha256`；无可用字幕时停在字幕阶段 | R5、R6、R12（部分：本地任务包与来源标记） | 3 | 已完成 |
| 5 | `result-validation` | 用户结果面板；覆盖 `result/user-result.md`；按 BVID、时长和 `knownCueIds` 执行最小校验；成功写 `notes/final.md` 并记录 `packageRevision`；失败保留用户结果和稳定错误码；证据版本变化使旧完成状态失效 | R8、R9、R11（部分：结果校验失败可见） | 2、4 | 已完成 |
| 6 | `task-recovery` | 任务列表、阶段时间线、应用单实例、任务锁、无主锁归一化、崩溃后从失败阶段继续、取消当前阶段、删除视频、产物哈希校验和根目录失联处理 | R4（部分：复用成功产物）、R10、R11、R12（部分：凭据隔离与本地数据边界） | 3、5 | 已完成 |
| 7 | `portable-package` | Electron Forge Windows zip 构建；应用图标、产品名、只包含 `resources/processing-rules` 和必要静态资源；在干净 Windows 环境安装运行一次，验证 `bili23` 缺失时给出可执行指引 | 架构已确认交付形态（不新增 PRD 核心能力） | 6 | 已完成 |

状态用：未开始、进行中、已完成。变更的阶段 1 通过后标“进行中”，归档后标“已完成”。一个变更只覆盖某条需求的一部分时，写成“R6（部分：<覆盖了什么>）”。

## 未纳入首版

- 新建任务表单中的合集展开/选择、多分 P 自动选择、新建任务表单中的多选/批量创建、合集内某集自身其他分 P 的展开、并行批量队列及跨任务批量重试/取消/删除（任务详情内对缺失分 P 或缺失合集条目的批量创建并进入现有单通道队列已支持）。
- 无字幕视频的自动 ASR/Whisper 转写、云 ASR 与打包内置 Python/FunASR 环境/模型（便携版随包提供 `resources/setup_models.sh` 与 `resources/asr_caption.py`，可选本地 FunASR 转写需用户手动准备 `.venv-funasr` 并主动点击「FunASR 转写」触发，见 prd R17）。
- 关键帧抽取、画面 OCR 和多模态证据。
- DeepSeek、元宝网页 adapter 自动上传、发送、等待和抓取结果。
- 飞书文档推送与知识库落库。
- 按 UP 主追更、定时检查和批量重跑。
- 团队共享、多用户权限和全文检索。
- Windows 安装器、代码签名、自动更新和崩溃遥测。
