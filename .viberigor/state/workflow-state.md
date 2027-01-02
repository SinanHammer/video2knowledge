# 工程工作流执行记录



每次开始工作先读本文件。每步开始前把状态改为“进行中”，结束后立即写结果。新的执行段追加在后面，保留以前的记录。



## 当前摘要



- 项目类型（新项目／历史项目）与目标 Agent：新项目；OpenCode。

- 活跃执行段：执行段 54 已完成阶段 1–7 并关闭：L2 `funasr-one-click-setup`，应用内一键安装 FunASR 环境（`scripts/setup_funasr.py` 纯标准库幂等脚本创建 `.venv-funasr` + 安装 `funasr>=1.4.29,<2` + 预热 `iic/SenseVoiceSmall`/`fsmn-vad` 模型缓存；worker `asr-setup` 作业逐行转发 stdout 为 `Bili23SetupLogEvent` 旁路日志、退出码 0/3/其他映射成功/`FATAL_NO_PYTHON`/`FATAL_INSTALL_FAILED`、取消 `DOWNLOAD_CANCELLED`；main `FunAsrSetupController` 经 `funasr.setup.start/cancel` 与 `funasr.setup.log/done` 推送、并发 `STAGE_BUSY`、成功后自动重探测；preload 四窄方法；`ASR_ENV_MISSING` 分支一键安装/取消按钮、逐行日志面板、缺 Python 固定「需先安装 Python 3.10+」+官方下载链接、失败保留 `setup_models.sh` 指引可重试、运行中禁用转写、成功不自动转写；便携包随包 `setup_funasr.py`；阶段 4 `09e9e50`/`58118de`/`0b67d0c`/`b12deae`/`752685a`/`691a809`，阶段 6 `b253fcc`，阶段 7 `knowledge.md`+归档至 `.viberigor/changes/archive/2027-01-02-funasr-one-click-setup/`+基线刷新；全量 65 文件 1021 passed/4 skipped/0 failed，lint/typecheck/make 退 0，manifest verify 13/13 `ok`；未推送/未开 PR/未合并/未发布。执行段 53 已完成阶段 1–7 并关闭：L2 `self-contained-package-prompt`，`packagePrompt:get` 返回自包含提示词（三份规则全文、视频信息、按 `evidence.json.chunks` 顺序的全部分块字幕与顶部全片口径说明），不引用 `SKILL.md`/`references/`/`scripts/`/`source.json`/`evidence.json`/`evidence/CHUNK-*.md`；`package/` 保留完整 Skill 文件、`PACKAGE_RULES_VERSION` 保持 `1.2.0`，既有 `1.2.0`/`1.1.0` 包兼容；任意合法 `chunkIndex` 同 prompt，非法/缺失输入返回 `PACKAGE_UNREADABLE`，超 1,000,000 UTF-8 字节返回 `CLIPBOARD_TOO_LARGE` 不截断；面板提示文案更新，复制/注入状态机不变；阶段 4 `9560637`/`4c6de3f`，阶段 5 审查修复 `1bbee58`、补测 `a3b730f`、记录 `e167b7c`（0C/3W/2S，W1/W2/S1/S2 已修，W3 文档同步阶段 6 处理），阶段 6 同步正式规格与 PRD R8/README/架构并重记 manifest `203daa7`，阶段 7 写 `knowledge.md`、归档需求目录至 `.viberigor/changes/archive/2027-01-01-self-contained-package-prompt/`、基于 `203daa7` 刷新 `baseline.md`（62 文件 994 通过/4 跳过/0 失败，lint/typecheck/make 退 0，便携集成 3 passed/1 skipped）并关闭；未推送/未开 PR/未合并/未发布；`.viberigor/rules/project.md` 旧短启动指令描述已经用户审核批准并同步为自包含提示词。执行段 50 已完成阶段 1–7 并关闭：L2 `package-full-skill-single-prompt`，任务包 `package/` 补齐完整 Lite v0.6 Skill 包（`SKILL.md`、4 篇 `references/`、9 个 `scripts/*.py`，与 zip 逐字节一致），`PACKAGE_RULES_VERSION` 升至 `1.2.0`，任务包提示词改为单条启动指令，浏览器面板收缩为「复制指令」与一次「一键注入」，旧 `1.1.0` 包校验失败提示重新生成；阶段 5 审查修复 `d83a4dd`，阶段 6 规格同步与 PRD 回写 `3548098`，阶段 7 写 `knowledge.md`、归档需求目录至 `.viberigor/changes/archive/2027-01-01-package-full-skill-single-prompt/`、基于 `3548098` 刷新 `baseline.md`（62 文件 987 项 983 通过/4 跳过/0 失败）并关闭执行段；审查遗留 1 条 WARNING（`ebdd197` 混入 FunASR 错误码改动）记录未解决不重写历史，`.viberigor/rules/project.md` 与 `architecture.md` 旧 `1.1.0`/按块注入约束已获用户批准并于 `46b44e3` 同步为 `1.2.0`/完整 Skill 包/单条启动指令并重记 manifest。执行段 52 已完成阶段 1–7 并关闭：L2 `bundle-funasr-scripts`，便携版 zip `resources/` 随包分发 `asr_caption.py` 与 `setup_models.sh` 但不内置 `.venv-funasr`/模型权重；新增 `resolveFunAsrCaptionClientOptions` 按源码/打包解析脚本与便携根 `.venv-funasr`，`ASR_ENV_MISSING.retryAction` 同时指引两种脚本路径与 `asrPythonPath`；阶段 4 `78dc85c`/`d9a7fca`/`b95c7ac`/`fcc6923`、阶段 5 修复 `fd52b16`（审查 2 SUGGESTION 已修，全量 62 文件 987 passed/4 skipped/0 failed，`npm run make` 最终 zip 158,865,191 字节 SHA-256 `0cc322cf13ddfce8d7f8576e0b071dc5280e91b24cfda0268b907bcb009890f3`，便携集成 3 passed/1 skipped）、阶段 6 规格/文档同步 `c7360cd`、阶段 7 写 `knowledge.md`、归档需求目录至 `.viberigor/changes/archive/2027-01-01-bundle-funasr-scripts/`、基于 `c7360cd` 刷新 `baseline.md`（62 文件 991 项 987 通过/4 跳过/0 失败）并重记 manifest；未推送/未开 PR/未合并/未发布（未获用户当次明确同意）。执行段 51 已完成阶段 1–7 并关闭：L3 `funasr-asr-backend`，新增用户主动触发的本地 FunASR（SenseVoice-Small）转写后端（设置进阶页三字段、worker 独占 `asr-caption` 作业与 600 秒超时/取消、固定 IPC `tasks:transcribeAsr`、产物 `funasr-zh.srt` 登记 `current` 并识别为中文 AI rank 1 后继续字幕→证据包）、安装脚本 `scripts/setup_models.sh --with-funasr` 与 CLI `scripts/asr_caption.py`；独立审查 1 CRITICAL/6 WARNING/3 SUGGESTION 与自查问题全部修复并补测，全量 62 文件 986 项 982 通过/4 跳过/0 失败，lint/typecheck/manifest 13/13 通过，阶段 5 `d5436db`、阶段 6 `a6c23a9`、阶段 7 归档与基线提交见本次提交，已推送 `origin/main`（`9fa08ca..6b1e287`），未开 PR/未合并/未发布。执行段 48 已完成阶段 1–7 并关闭：L2 `subtitle-no-tracks-error-split`，字幕零候选拆出新码 `SUBTITLE_NO_TRACKS`（needsUser，文案只讲手工放 .srt 重试、UI 不渲染语言选择器、显示素材目录绝对路径），语言不匹配保持 `SUBTITLE_NO_AVAILABLE` + 语言选择器，并修任务详情重复渲染重试指引；4 组 5 任务全先红后绿，全量 58 文件 945 项 942 通过/3 跳过/0 失败，lint/typecheck 退出 0，规格一致性 0C/0W/0S，审查 0C/0W/1S（按「只纠正文档」处理）；阶段 5 `a816cff`、阶段 6 规格同步 `db73995`（无 `prd.md` 不回写）、阶段 7 写 `knowledge.md`、归档需求目录至 `.viberigor/changes/archive/2026-12-31-subtitle-no-tracks-error-split/`、基于 `a51555d` 刷新 `baseline.md`（945 项 942 通过/3 跳过）并关闭执行段。执行段 44 已完成并关闭：L1 `bili-network-error-surfacing`，material 阶段 `NETWORK_ERROR` 只落通用文案无法区分代理故障与 B 站侧故障；`downloadFromCandidates` 捕获最后一个底层错误并随失败返回，视频/音频全候选失败时 diagnostic 携带 sanitize 后的最后错误（或 `error.code` 回退），ENOSPC 仍映射 DISK_FULL，契约向后兼容；`npm test` 58 文件 934 通过/3 跳过/0 失败，lint/typecheck 退出 0，提交 `696e174`。执行段 43 已完成阶段 1–7 并关闭：L2 `settings-panel-enhancement`，设置面板增加任务根目录修改入口、修复开关标签左对齐、将单一 `autoDeleteVideo` 布尔改为视频/字幕/任务包/最终笔记 4 个独立布尔的多选下拉并接线任务编排自动删除；阶段 4 代码提交 `d6e22ee`、文档提交 `6a15335`；阶段 5 主执行者自查（独立审查子 agent 因模型限流降级）发现 CRITICAL C1——3 个新开关未接线删除，用户裁决「补齐删除实现」后提交 `8eae2bf`（`isAutoDeleteFieldEnabled` 通用 reader + `removeCurrentAttemptSubtitles/Package/FinalNote`，`validateAndComplete` 成功分支按 4 开关逐一 best-effort 删除、用户草稿不删），先红后绿 2 条集成用例，全量 58 文件 932 通过/3 跳过/0 失败；阶段 6 同步 `application-settings`/`settings-management` 正式规格、新增 PRD R16 与架构 settings IPC 契约、manifest 重记，提交 `a0bb737`；阶段 7 写 `knowledge.md`、归档需求目录至 `.viberigor/changes/archive/2026-12-30-settings-panel-enhancement/`、基于 `a0bb737` 刷新 `baseline.md`（`npm run make` 退出 0、manifest verify 13/13 `ok`）并关闭执行段）。执行段 40 已完成阶段 1–7 并关闭：L2 `settings-enhancement`，AppSettings 扩展至 10 字段、新增常驻三分页设置面板与两档重置、下载链路/超时/UI 状态接入 Settings；8 份 delta spec 已同步为 `.viberigor/specs/` 下 8 份正式规格；需求目录归档至 `.viberigor/changes/archive/2026-12-30-settings-enhancement/`；刷新 `baseline.md`；`npm run typecheck && npm run lint && npm test` 58 文件 926 通过 / 3 跳过 / 0 失败，`npm run make` 离线打包通过；两组未提交改动连同 `task-cleanup-auto-delete-video` 已于本次会话开工前核实健康（全量 58 文件 926 通过/3 跳过、lint/typecheck 退出 0）后合并提交为 `15f67e2`）。执行段 41 已完成阶段 1–7 并关闭（L2 `task-list-flat-grouping`：任务列表删除按主分区折叠分组与折叠状态，改为按 `filterTasks()` 顺序平铺渲染，分区筛选由既有主/子分区下拉承担；阶段 1–3 产物经用户逐阶段确认；阶段 4 任务 1.1–4.1 全部完成（测试先红后绿，定向 4 项通过，全量 58 文件 926 通过/3 跳过/0 失败，lint/typecheck/make 退出 0）；阶段 5 独立审查子 agent 因审查模型账号冷却不可用，按 Engine 降级为主执行者自查（0C/0W/0S），提交信息检查 `15f67e2..HEAD` 退出 0；阶段 6 经用户裁决将需求 `Task list supports local search, filters, and category grouping` 改名为 `...and flat display` 并整块替换（同步报告无阻塞），PRD R15/界面流程/架构两处/元数据规格简介/baseline 回写，提交 `f2e202f`（代码）与 `7a36f05`（规格与文档）；阶段 7 写 `knowledge.md`、归档需求目录至 `.viberigor/changes/archive/2026-12-30-task-list-flat-grouping/`、刷新 `baseline.md`（基于 `7a36f05`）并随本次提交关闭）。执行段 42 已完成并关闭（L1 `bili-media-download-whitelist`：B 站 CDN 域名迁移导致 `BV1gYSszhExp` material 阶段 30 个媒体 URL 全部被白名单过滤而立即失败；`ALLOWED_MEDIA_HOST_SUFFIXES` 补 `.bilivideo.cn`/`.mountaintoys.cn`，`StageErrorInfo` 新增可选 `diagnostic` 并经 `fail()` 与编排层透传进 `stage.message`；新增 4 个回归用例，真实端到端下载 `BV1gYSszhExp` 成功产出 1080P video.mp4 + ai-zh.srt + video.nfo；全量 58 文件 930 通过/3 跳过/0 失败，lint/typecheck 退 0；提交 `58a38c8`（代码）与 `7b5ae06`（执行记录））。执行段 37 已完成并关闭：L1 任务详情合集分区标题行新增「全选/取消全选」切换按钮，按分区勾选/取消该分区全部可创建合集条目，无可用条目或提交中禁用；仅改 `src/renderer/task-panel.ts`、`src/renderer/styles.css` 与 `tests/unit/renderer-task-panel.test.ts`，全量 52 文件 880 通过/3 跳过/0 失败，lint/typecheck 退出 0）。执行段 36 已完成阶段 1–7 并关闭：L3 任务详情「视频信息」卡展示当前视频所属整个合集（ugc_season），支持打开已有合集任务/创建单个缺失集/多选批量创建并自动进入单通道队列；任务起点 `669d4b2`；阶段 1 `4b0d87d`、阶段 2/3 `b394011`、阶段 4 任务 1.1 `8402969`/2.1 `f5165fc`/2.2 `6e785a5`/3.1+3.2 `a42a310`/4.1 `37760cd`、阶段 5 审查修复 `946b8db`、阶段 6 同步正式规格与文档 `17f9db1`；阶段 7 写 `knowledge.md`、归档需求目录至 `.viberigor/changes/archive/2026-12-29-task-detail-collection-batch/`、刷新 `baseline.md`（基于 `17f9db1`，52 文件 881 项 878 通过/3 跳过）并关闭执行段 36；全量 52 文件 878 通过/3 跳过/0 失败，lint/typecheck/make 退出 0，规格一致性 0C/0W，审查 0C/0W/0S）。执行段 35 已完成阶段 1–7 并关闭（L3：任务详情「视频信息」卡展示可操作的分 P 列表，支持打开已有任务/创建单个其他分 P/多选批量创建并自动进入单通道队列；任务起点 `28b5acd`；阶段 1 `be7f4ca`、阶段 2 `17e3736`、阶段 3 `24c29c7`、阶段 4 任务 1.1 `43dca96`/2.1 `87b1c8d`/2.2 `620df2d`/2.3 `1692d9e`/2.4 `0c29cc6`/格式 `31c5a45`/3.1 `76e39eb`/3.2 `d78bb4c`/4.1 `17536db`；阶段 5 测试修正 `075e00e`、瞬态 rename 修复 `7c45c55`、审查修复 `378d2c4`/`d9bf8f0`/`c93c46b`、回归/QA/验收记录 `7556715`、第 3 轮复查 `e2b0b02`（最终全量 50 文件 809 通过/3 跳过/0 失败，lint/typecheck/make 退出 0，规格一致性 0C/0W，审查 0C/0W/0S）；阶段 6 同步正式规格与 PRD/架构/规则/领域模型/roadmap/README 并提交 `cc3ee11`；阶段 7 写 `knowledge.md`、归档需求目录至 `.viberigor/changes/archive/2026-12-29-task-detail-part-batch/`、刷新 `baseline.md`（基于 `cc3ee11`，50 文件 812 项 809 通过/3 跳过）并关闭执行段 35）。执行段 34 已完成阶段 1–7 并关闭：L3 浏览器面板任务包提示词一键顺序注入与重新一键注入；阶段 1 `41ff4c4`、阶段 2 `2e7711a`、阶段 3 `2de9658`、阶段 4 任务 1.1 `f8c3309`/1.2 `9feb5a8`/2.1 `6e7c970`；阶段 5 规格一致性第 1 轮 0 CRITICAL/0 WARNING、独立只读代码审查 0 CRITICAL/0 WARNING/3 SUGGESTION 均已修复并补测 `11a7762`、全量回归与 QA/AC 记录写入 `verification.md`（真实桌面站点人工 QA 未执行并记录原因）；阶段 6 同步 `.viberigor/specs/browser-workspace/spec.md`、回写 PRD R8/架构 IPC/项目规则/README/方案文档 `31cb66c`；阶段 7 写 `knowledge.md`、需求目录归档至 `.viberigor/changes/archive/2026-12-29-package-prompt-inject/`、更新 `baseline.md`（基于 `31cb66c`，49 文件 737 项 734 通过/3 跳过）、manifest 13/13 `ok` 并关闭执行段 34）。执行段 33 已关闭。执行段 33（L3：B 站分 P 视频无显式 `p` 时展示分 P 选择列表，并按 Bili23 风格用分 P 标题标识任务、保留视频父标题）阶段 1 提案已获确认并提交 `831dfba`；阶段 2 方案设计已完成 L3 独立工程评审（Q1–Q9 全部处理）并按用户授权以推荐默认通过方案门禁；阶段 3 规格变更与任务清单已写，按推荐默认通过门禁并提交；阶段 4 全部任务 1.1–3.3 已实现并提交（`8c078f1`/`ad8511c`/`68fb816`/`64fb43a`/`17a7ff2`、`d49063b`/`9166af9`/`7b9d9dd`/`f7413d7`/`b9abfe3`、`81a79f0`/`ebf24fc`）；阶段 5 全量回归（49 文件 706 通过/3 跳过）、真实匿名 `view` 核对、回退兼容验证、规格一致性与独立代码审查 0 CRITICAL/0 WARNING/2 SUGGESTION 均已修复并记录（`5826bdb`/`dff8dbc`/`7eae7a9`）；阶段 6 同步 5 份正式规格并回写 PRD/架构/规则/领域模型/README `894f1be`；阶段 7 写 `knowledge.md`、归档需求目录到 `.viberigor/changes/archive/2026-12-28-bilibili-part-selection/`、更新 `baseline.md` 并关闭执行段 33。执行段 32（L1：修复 material 阶段经 WBI `player/wbi/v2` 获取字幕时 Cookie 头未编码导致 HTTP 412/`NETWORK_ERROR`）已完成并关闭（`34de494`）。执行段 31（L3：link 阶段改走应用内 B 站 view 接口并接管 `b23.tv` 短链重定向解析）已完成阶段 1–7 并关闭（任务起点 `0804656`；阶段 1 `cab1edb`、阶段 2/3 `0804656`、阶段 4 `4987906`/`5b7d852`/`18cb362` 与任务 2.1 提交 `669caa9`、阶段 5 修复 `f7d32c5`/`459e711` 与记录 `9f62d1e`/`c6116ba`、阶段 6 `730e527`、阶段 7 归档与基线提交见本次提交）。执行段 30（L1：修复应用窗口/任务栏图标仍显示默认图标）已完成并关闭（提交 `615e9a5`）；执行段 29（L1：使用用户提供的粉色电视图标替换项目默认标识）已完成并关闭（提交 `0af9bf7`）；执行段 28（L3：修复 B 站链接解析选错合集目标与字幕获取无校验/串台）已完成阶段 1–7 并关闭（任务起点 `448c3a3`；阶段 1 `603e795`、阶段 2 `80c5eca`、阶段 3 `448c3a3`、阶段 4 `bda1662`/`9eaf8bc`/`f1692c5`/`fb96aa8`/`6fb5730`、阶段 5 `dd6dbf8` 与 `68212e2`、阶段 6 `130a7a4`、阶段 7 归档与基线提交 `e85124b`）；执行段 27（L2：B 站风格布局与品牌色改造）已完成阶段 1–7 并关闭（阶段 1 `a46c3b8`、阶段 2 `4fbd193`、阶段 3 `94278c4`、任务 1.1 `d20aebd`、任务 1.2 `3eef756`、任务 2.1 `345c15e`、阶段 5 `eec68a2`、阶段 6 `9f5e146`、阶段 7 归档提交 `d285bbe`）；执行段 25 已关闭，执行段 26 已完成并提交。

- 分支：main。

- 当前阶段与步骤（执行段 37）：L1 已完成并关闭（合集分区标题行新增「全选/取消全选」按钮，先写 2 项失败渲染测试后实现，定向渲染 2 文件 168 通过，全量 52 文件 880 通过/3 跳过/0 失败，lint/typecheck 退出 0）。执行段 36：阶段 1–7 全部完成，执行段 36 已关闭。阶段 1 `4b0d87d`；阶段 2/3 `b394011`；阶段 4 任务 1.1 `8402969`、2.1 `f5165fc`、2.2 `6e785a5`、3.1/3.2 `a42a310`、4.1 `37760cd`；阶段 5 规格一致性与独立审查 0 CRITICAL / 2 WARNING / 2 SUGGESTION，WARNING/SUGGESTION 全部修复并复核 `946b8db`；阶段 6 正式规格与文档同步 `17f9db1`；阶段 7 写 `knowledge.md`、归档需求目录、基于 `17f9db1` 刷新 `baseline.md`（52 文件 881 项 878 通过/3 跳过/0 失败，lint/typecheck/make 退出 0）、manifest 13/13 `ok` 并关闭执行段 36。

- 当前阶段与步骤（执行段 35）：阶段 3 规格与任务；已写 `specs/local-task-workspace/spec.md`（新增 2 条：详情分 P 列表/单建/打开已有、详情批量创建；修改 6 条：同规范 URL 复用、首次记录与失败清理、标题显示与元数据不抢占、详情信息卡、元数据补取/手动刷新复用/按需分 P 补取、创建前单选边界）与 `specs/bilibili-video-metadata/spec.md`（修改匿名抓取含 `pages` 与宽容降级、缓存/失败保留 `pages`、旧记录无 `pages` 兼容补取），`tasks.md` 拆为 4 组 9 个任务（检查点 1 = 1.1；检查点 2 = 2.1–2.4；检查点 3 = 3.1–3.2；集成 4.1），覆盖 11 条验收与全部场景；按用户“确认”选定的推荐默认通过阶段 3 门禁并提交，随后按推荐默认推进阶段 4–7。

- 当前阶段与步骤（执行段 33）：阶段 1–7 全部完成，执行段 33 已关闭。阶段 1 需求澄清结论已获用户认可并提交 `831dfba`（`docs: 新增 B 站分 P 选择列表提案`）；阶段 2 `design.md` 已完成 `vr-critique` 独立工程评审（评审者 `ses_d43a29215ffefCf64Kfl8ybkXd` 返回 Q1–Q9；Q1–Q8 均已修订，Q9 采纳删除未用 `uploader?`）并按用户授权「一口气开发完，需要选择按推荐默认」通过方案门禁；阶段 3 修订 `proposal.md` 能力清单（补 `browser-workspace` 与 `bili23-download` 新短作业超时需求）并写出 5 份能力规格变更与 `tasks.md`，按推荐默认通过阶段 3 门禁；阶段 4 任务 1.1–3.3 全部完成并勾选；阶段 5 全量回归、真实匿名 `view` 核对、回退兼容验证、规格一致性与独立代码审查完成，2 条 SUGGESTION 已修复/更正（S1 记录计数、S2 `createLocalTaskPart` 非法 episode 消息）；阶段 6 正式规格同步与文档回写完成 `894f1be`；阶段 7 写 `knowledge.md`、归档需求目录、更新 `baseline.md`（基于 `894f1be`，阶段 7 复跑 lint/typecheck/全量 49 文件 706 通过/3 跳过、`npm run make` 退出 0）、manifest verify 13/13 `ok` 并关闭执行段 33。历史执行段 25 阶段 1–7 已全部完成并关闭（阶段 1 `ad6641f`、阶段 2 `880bda7`、阶段 3 `86d51c1`、阶段 4 全部 10 任务完成、阶段 5 审查与修复完成、阶段 6 `81b415c`、阶段 7 归档并关闭）。

- 当前需求及其目录：执行段 53 需求目录已归档至 `.viberigor/changes/archive/2027-01-01-self-contained-package-prompt/`（L2 `self-contained-package-prompt`，阶段 1–3 `435bdb3`/`b2bb193`/`187b559`，阶段 4 `9560637`/`4c6de3f`，阶段 5 修复 `1bbee58`、补测 `a3b730f`、记录 `e167b7c`，阶段 6 `203daa7`，阶段 7 `knowledge.md`+归档+基线随本次提交）；执行段 50 需求目录已归档至 `.viberigor/changes/archive/2027-01-01-package-full-skill-single-prompt/`（L2 `package-full-skill-single-prompt`，阶段 1–3 `56e58d4`、阶段 4 `ebdd197`/`483afa5`/`214c320`/`614ff9c`/`8eef6bc`/`d64e2b3`、阶段 5 修复 `d83a4dd`、阶段 6 `3548098`、阶段 7 `knowledge.md`+归档+基线随本次提交）；执行段 43 需求目录已归档至 `.viberigor/changes/archive/2026-12-30-settings-panel-enhancement/`（L2：任务根目录入口、开关左对齐、自动删除按产物类型 4 独立布尔+多选下拉与编排接线；阶段 4 `d6e22ee`/`6a15335`、阶段 5 修复 `8eae2bf`、阶段 6 `a0bb737`、阶段 7 `knowledge.md`+归档+基线；verification.md 与 knowledge.md 随目录归档保留）；执行段 42 为 L1 无需求目录；执行段 41 需求目录已归档至 `.viberigor/changes/archive/2026-12-30-task-list-flat-grouping/`；执行段 40 需求目录已归档至 `.viberigor/changes/archive/2026-12-30-settings-enhancement/`；执行段 37 为 L1 无需求目录；执行段 36 需求目录已归档至 `.viberigor/changes/archive/2026-12-29-task-detail-collection-batch/`（L3，阶段 1 `change.yaml` 与 `proposal.md` 已提交 `4b0d87d`；阶段 2 `design.md` 与阶段 3 `specs/`、`tasks.md` `b394011`；阶段 4 任务 1.1 `8402969`/2.1 `f5165fc`/2.2 `6e785a5`/3.1+3.2 `a42a310`/4.1 `37760cd`；阶段 5 `verification.md` 与审查修复 `946b8db`；阶段 6 `17f9db1`；阶段 7 `knowledge.md`、归档与基线提交见本次提交）；执行段 35 需求目录已归档至 `.viberigor/changes/archive/2026-12-29-task-detail-part-batch/`；执行段 34 需求目录已归档至 `.viberigor/changes/archive/2026-12-29-package-prompt-inject/`（L3，阶段 1 `change.yaml` 与 `proposal.md` 已提交 `41ff4c4`；阶段 2 `design.md` `2e7711a`；阶段 3 `specs/` 与 `tasks.md` `2de9658`；阶段 4 任务 1.1 `f8c3309`/1.2 `9feb5a8`/2.1 `6e7c970`；阶段 5 `verification.md` 与审查修复 `11a7762`；阶段 6 `31cb66c`；阶段 7 `knowledge.md`、归档与基线提交见本次提交）；执行段 33 需求目录已归档至 `.viberigor/changes/archive/2026-12-28-bilibili-part-selection/`（L3，阶段 1 `change.yaml` 与 `proposal.md` 已提交 `831dfba`；阶段 2 `design.md`、阶段 3 `specs/` 与 `tasks.md`、阶段 5 `verification.md`、阶段 7 `knowledge.md` 随归档保留）；执行段 32 为 L1 无需求目录（`34de494`）；执行段 31 需求目录已归档至 `.viberigor/changes/archive/2026-12-28-bili-link-view-parse/`（阶段 1 `cab1edb`、阶段 2/3 `0804656`、阶段 4 全部任务 1.1/1.2/1.3/2.1 完成、阶段 5 记录与独立审查两轮关闭、阶段 6 规格同步 `730e527`、阶段 7 `knowledge.md` 与基线更新）。上一变更已归档至 `.viberigor/changes/archive/2026-12-28-bili-link-subtitle-mismatch/`；执行段 30 为 L1 无需求目录。

- 当前阶段与步骤：执行段 42 已完成（L1：B 站 CDN 域名迁移致 `BV1gYSszhExp` material 阶段 30 个媒体 URL 全被白名单过滤而立即失败；`ALLOWED_MEDIA_HOST_SUFFIXES` 补 `.bilivideo.cn`/`.mountaintoys.cn`，`StageErrorInfo` 新增可选 `diagnostic` 并经 `fail()` 与编排层透传进 `stage.message`；新增 4 个回归用例，真实端到端下载 `BV1gYSszhExp` 成功；全量 58 文件 930 通过/3 跳过/0 失败，lint/typecheck 退 0；提交 `58a38c8`、`7b5ae06`）。执行段 31 已关闭（阶段 1 `cab1edb`；阶段 2/3 `0804656`；阶段 4 任务 1.1 `4987906`、1.2 `5b7d852`、1.3 `18cb362`、2.1 `669caa9`；阶段 5 第二轮复查 `c6116ba`；阶段 6 `730e527`；阶段 7 归档与基线提交 `b9b3f44`）。执行段 30 已完成（L1：为 `BaseWindow` 显式传入 `resolveAppIconPath()` 返回的 `icon.ico`，开发与打包路径均覆盖，补充解析与窗口选项测试；提交 `615e9a5`）。执行段 29 已完成（L1：图标源图/多尺寸 ICO/PNG、界面导航标识、README 标识与相关测试；`npm run make` 通过；提交 `0af9bf7`）。执行段 28 阶段 1 `603e795`；阶段 2 `80c5eca`；阶段 3 `448c3a3`（任务起点）；阶段 4 全部 5 个任务完成（1.1 `bda1662`、2.1 `9eaf8bc`、2.2 `f1692c5`、3.1 `fb96aa8`、4.1 `6fb5730`）；阶段 5 已完成：规格一致性第 1 轮 W1（缺 `data`/`data.cid` 错误码）已修复 `dd6dbf8`，第 2 轮无 CRITICAL/WARNING；六类回归、提交信息检查、独立只读代码审查（0 CRITICAL/0 WARNING/2 SUGGESTION）、QA/安全证据与 AC 逐条证据已写入 `verification.md`；审查测试补充提交 `68212e2`。阶段 6 已完成（`130a7a4`）：`vr-spec-sync` 把 `bili23-download` 的 3 条修改需求合并进 `.viberigor/specs/bili23-download/spec.md`，自检通过；PRD R1/R4/R11 来源回写；变更说明、规格同步报告、交付状态写入 `verification.md`。阶段 7 已完成：`knowledge.md` 写好并随需求目录归档（`git mv` 逐文件保留历史）；`baseline.md` 更新为基于 `130a7a4` 的 48 文件 597 通过/3 跳过；manifest 重记 `rules/project.md` 与 `architecture.md` 两项哈希并 verify 13/13 `ok`；执行段 28 关闭。

- 当前阶段与步骤（执行段 31）：阶段 1–7 全部完成，执行段 31 已关闭。阶段 1 `cab1edb`；阶段 2/3 `0804656`；阶段 4 任务 1.1 `4987906`、1.2 `5b7d852`、1.3 `18cb362`、2.1 `669caa9`（检查点 1/2/3）；阶段 5 规格一致性两轮（W1 补测 `f7d32c5`，独立审查第 1 轮 WARNING 过时文档与 SUGGESTION 初始 URL 端口/userinfo 校验已修复 `459e711`、同步文档 `730e527`，第 2 轮复查无新问题 `c6116ba`），全量回归 49 文件 618 通过/3 跳过/1 基线已知 `task-lock` 失败，`npm run make` 退出 0，提交信息检查退出 0，manifest 13/13 `ok`；阶段 6 规格同步 `730e527`（`bili23-download` 删 1 增 1 改 2、`local-task-workspace` 改 3；PRD R1 来源与约束、README、方案文档更新；`I-002` 回写已修复）；阶段 7 写 `knowledge.md`、归档 `.viberigor/changes/archive/2026-12-28-bili-link-view-parse/`、更新 `baseline.md`（基于 `c6116ba`，49 文件 622 项 618 通过/3 跳过/1 已知失败）。

- 下一步骤：执行段 53（L2 `self-contained-package-prompt`）已完成阶段 1–7 并关闭，已推送 `origin/main`（`4f4f293..b59a210`，随后状态补记随 `4efef5e` 推送）。经用户同意升版本 v0.1.3 并发布 GitHub Release `v0.1.3`（https://github.com/SinanMonri... 见下方 v0.1.3 发布记录）：版本升级提交 `7f59f17`（package.json/lock、README、desktop-app-shell 规格、portable-package 两测试由 0.1.2 改 0.1.3；package.json 因工作区还原遗漏于 `b5b7a2a` 补记）、全量 62 文件 994 通过/4 跳过/0 失败、`npm run make` 退出 0（首次 EBUSY 因用户便携版运行中，用户手动关闭后重打成功）、便携集成测试通过、产物 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.3.zip`（158,866,515 字节，SHA-256 `bff5b53a8c37b262ae9ed6c13e3e234caf903412fd7cd3fc060a6363a6fd7497`），`4efef5e..b5b7a2a` 已推送 `origin/main`，Release 已创建并上传 zip 资产；未开 PR/未合并。范围外问题 `I-003`、存量审查 #3、真实桌面窗口人工 QA（含自包含提示词真机验收）待用户决定/执行（可选，非阻塞）。

- 下一动作：v0.1.3 已发布完成（详见「下一步骤」行）。执行段 50 已完成阶段 1–7 并本地提交，规则/架构文档已经用户批准于 `46b44e3` 同步并重记 manifest（verify 13/13 `ok`），已推送 `origin/main`（`9fa08ca..6b1e287`）；v0.1.2 已于 2026-12-31 推送并发布（GitHub Release `v0.1.2`，zip 158,810,381 字节，SHA256 `ce9832b564636014b0a9de20c340a7a003bf266c338a66e983d2f6200ddaa9f3`）。等待用户开始下一个变更；自包含提示词真机验收（真实桌面窗口点击「复制指令」/「一键注入」与真实网页 AI 效果）、`I-003` 与存量审查 #3 仍待用户决定/执行（均可选，非阻塞）。

- 执行段 50（进行中，阶段 1）：用户提出为项目配置 FunASR 作为 ASR 后端并运行 `scripts/setup_models.sh --with-funasr` / `.venv-funasr/bin/python` / `scripts/asr_caption.py --asr-backend funasr`；核实当前仓库（HEAD `9fa08ca`）与 git 历史均无这些脚本、`.venv-funasr` 或 `test.mp4`，本机为 Windows 且默认 Python 3.8.10（FunASR 需 3.10+，pyenv 有 3.10.11/3.12.8），PRD/规则/正式规格明确「首版不做 ASR」。用户澄清「第一版内容已跑通，准备丰富下内容」，经 `vr-clarify` 逐项确认 5 条结论：①桌面应用接入 FunASR 作为无字幕时可选转写后端；②仓库提供一次性安装脚本由用户手动执行，应用仅探测 `.venv-funasr` 与 SenseVoice-Small 可用性并给缺失指引，不自动安装/下载；③`needs_user`（`SUBTITLE_NO_TRACKS`/`SUBTITLE_NO_AVAILABLE`）面板加「FunASR 转写」按钮，生成 `funasr-zh.srt` 登记为 `current` 产物后走既有字幕与证据包流程；④设置面板「进阶」页新增 `asrPythonPath`/`asrModel`/`asrLanguage` 三项可选设置（默认空串，`schemaVersion` 仍为 1）；⑤同步修订 PRD/规则/规格中「不执行 ASR」的绝对表述。用户认可清单并授权「一口气开发完」；已建 `.viberigor/changes/funasr-asr-backend/change.yaml`、`proposal.md`、`design.md`、两份 `specs/` 与 `tasks.md`、`verification.md`（L3，7 条 AC，新增 `funasr-transcription`、修改 `subtitle-evidence-package`/`application-settings`）。

- 本任务起点提交与最近一次提交：执行段 43 起点为 `fc211ac`（`docs: 记录执行段 42 已推送到 origin/main`）；阶段 4 代码提交 `d6e22ee`（`feat(settings): 任务根目录入口、开关左对齐与自动删除按产物类型独立控制`）、文档提交 `6a15335`（`docs(settings): 新增设置面板改进需求目录（提案/设计/规格/任务）`）；阶段 5 修复提交 `8eae2bf`（`fix(settings): 自动删除按产物类型接线到任务编排（字幕/任务包/最终笔记）`）；阶段 6 提交 `a0bb737`（`docs(settings): 同步按产物类型自动删除规格与设置面板需求目录验证记录`）；阶段 7 归档与基线提交及执行记录提交见本次提交。

- 阻塞与所需输入：无硬阻塞。推送与 v0.1.2 发布已于 2026-12-31 经用户同意完成（见执行段 48 待办行）；范围外问题 `I-003`、存量审查 #3 与真实桌面窗口人工 QA 为可选验收项，待用户决定/执行。

- 最后更新时间：2027-01-02 00:20:00 +08:00（补记 v0.1.3 版本发布）。



## 安装结果



运行环境：Git 2.46.2.windows.1、Node.js 22.23.3、npm 10.9.9，满足要求。项目技能目录为 `.agents/skills/`。当前 Agent 技能列表未显示用户级 `vr-*` 同名或旧名冲突。当前没有真实浏览器操作工具，浏览器测试将退化为端到端测试。



| Skill | 结果（已安装／缺失） | 是否已实测（Agent 在会话里按名称加载过并照它执行过） | 备注 |

|---|---|---|---|

| vr-accessibility | 已安装 | 待验证 | 名称与目录一致 |

| vr-browser-qa | 已安装 | 待验证 | 无真实浏览器工具时按流程降级 |

| vr-ci-cd | 已安装 | 待验证 | 名称与目录一致 |

| vr-clarify | 已安装 | 待验证 | 名称与目录一致 |

| vr-code-review | 已安装 | 待验证 | 名称与目录一致 |

| vr-codebase-scan | 已安装 | 待验证 | 名称与目录一致 |

| vr-critique | 已安装 | 是 | 已用于新架构两轮独立工程评审 |

| vr-debug | 已安装 | 是 | 已用于定位 PowerShell 找不到 `sh` 的验证环境问题 |

| vr-decision-record | 已安装 | 待验证 | 名称与目录一致 |

| vr-design-options | 已安装 | 是 | 架构阶段已按名称加载并逐项完成选型确认 |

| vr-domain-model | 已安装 | 是 | 架构阶段已按名称加载并生成术语表 |

| vr-explore | 已安装 | 待验证 | 名称与目录一致 |

| vr-frontend | 已安装 | 待验证 | 名称与目录一致 |

| vr-git | 已安装 | 待验证 | 名称与目录一致 |

| vr-implement | 已安装 | 待验证 | 名称与目录一致 |

| vr-interface-design | 已安装 | 是 | 架构阶段已按名称加载并生成接口契约 |

| vr-issue-capture | 已安装 | 待验证 | 名称与目录一致 |

| vr-launch | 已安装 | 待验证 | 名称与目录一致 |

| vr-migration | 已安装 | 待验证 | 名称与目录一致 |

| vr-module-design | 已安装 | 是 | 架构阶段已按名称加载并生成需求—模块对照与模块表 |

| vr-observability | 已安装 | 待验证 | 名称与目录一致 |

| vr-official-docs | 已安装 | 是 | 架构阶段已按名称加载并核对 Electron、Forge、PyPI 来源 |

| vr-onboard | 已安装 | 是 | 本次接入已按名称加载并执行 |

| vr-performance | 已安装 | 待验证 | 名称与目录一致 |

| vr-rule-system | 已安装 | 是 | 本次已按名称加载并完成规则建设 |

| vr-security | 已安装 | 待验证 | 名称与目录一致 |

| vr-simplify | 已安装 | 待验证 | 名称与目录一致 |

| vr-spec-archive | 已安装 | 待验证 | 名称与目录一致 |

| vr-spec-propose | 已安装 | 是 | `references/`、`templates/` 完整；项目骨架阶段已按名称加载并生成提案 |

| vr-spec-sync | 已安装 | 待验证 | 名称与目录一致 |

| vr-spec-verify | 已安装 | 待验证 | 名称与目录一致 |

| vr-task-breakdown | 已安装 | 是 | 首版拆分阶段已按名称加载并生成 roadmap |

| vr-test-baseline | 已安装 | 待验证 | 名称与目录一致 |

| vr-verify-done | 已安装 | 是 | 本次接入最终验收已按名称加载并执行 |

| vr-workflow-setup | 已安装 | 是 | `references/`、`assets/` 完整；本次已按名称加载 |



## 执行段 1



- 类型（接入／升级／前置阶段／首版建设／任务）：接入。

- 目标与范围：为 OpenCode 完整接入 VibeRigor，包括安装核对、工程工作流、三层规则与 `AGENTS.md` 入口。

- 关联需求或任务编号、需求目录：无。

- 任务等级（L0–L4）：不适用。

- 开始时间：2026-12-22 20:51:31 +08:00。

- 结束时间：2026-12-22 21:11:01 +08:00。



### 计划文件清单



- 入口与状态：`AGENTS.md`、`.viberigor/manifest.json`、`.viberigor/state/workflow-state.md`。

- 工作流：`.viberigor/README.md`、`.viberigor/workflow/engineering.md`、`.viberigor/workflow/engine.md`。

- 工作流模板：`.viberigor/workflow/templates/` 下的 `architecture-template.md`、`baseline-template.md`、`knowledge-template.md`、`pr-template.md`、`prd-template.md`、`roadmap-template.md`、`verification-template.md`。

- 规则与 L1 检查（用户已确认）：`.viberigor/rules/project.md`、`.gitattributes`、`tools/check-commit-msg.sh`、`tools/git-hooks/commit-msg`。

- 不新建空目录，不创建 `.viberigor/changes/`、`.viberigor/specs/` 或新 CI；已有 `README.md`、`docs/`、`.agents/`、`skills-lock.json` 不由本次接入改写。



### 步骤表



一步等于一个阶段。状态用：待执行、进行中、已完成、阻塞、待确认、已跳过。重试沿用原步骤 ID。阶段 4 内部的任务进度看需求目录的 `tasks.md`。



| 步骤 ID（`S<执行段>-<阶段号>`） | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |

|---|---|---|---|---|---|---|

| S1-1 | 确定范围 | 明确项目、范围、Agent 和项目类型 | vr-onboard | 已完成 | 用户确认当前项目、完整接入、OpenCode；README 第 5 行证明是新项目 | 读取协议与现状 |

| S1-2 | 读协议和现状 | 建立清单与执行记录，列出文件清单并处理冲突 | vr-onboard | 已完成 | 无既有 `.viberigor/` 或 Agent 入口；用户确认保留 `.agents/`、`skills-lock.json` 未跟踪改动；计划清单见上节 | 安装核对并配置工作流 |

| S1-3 | 按范围执行 | 安装核对 → 配置工作流 → 建设规则 | vr-onboard、vr-workflow-setup、vr-rule-system、vr-debug | 已完成 | 35 个 Skill 无缺失；11 个受管文件哈希为 `ok`；7 份模板与源文件一致；非法/合法首行分别退出 1/0；hook 真实拒绝且 HEAD 未变；CI 与分支保护待接入 | 写入 Agent 入口 |

| S1-4 | 写入口并验收 | 写唯一入口区块，登记哈希与版本，完成协议验收 | vr-onboard、vr-verify-done | 已完成 | `AGENTS.md` 只有一对受管标记；12 个受管文件哈希全部 `ok`；`version` 为 installed/recorded 1.0.0、step none；22 个 Markdown 链接均指向已生成文件或本文锚点；规则补充了无 `sh` 时的运行方式 | 汇报并询问是否本地提交 |



### 事件历史



每次状态变化、用户确认、换 Skill、失败和恢复各追加一行。



- `2026-12-22 20:51:31 +08:00` `S1-1`：用户确认完整接入、目标 Agent 为 OpenCode；根据 README 确认新项目。

- `2026-12-22 20:51:31 +08:00` `S1-2`：用户确认带着现有未跟踪的 `.agents/` 和 `skills-lock.json` 继续；建立 manifest、执行记录和计划文件清单。

- `2026-12-22 20:51:31 +08:00` `S1-3`：安装核对通过；35 个 Skill 无缺失，工作流 Skill 已按名称加载，开始配置工作流。

- `2026-12-22 20:51:31 +08:00` `S1-3`：工作流正文、项目版 Engine、7 份模板和索引已生成，并已用 `manifest.mjs record` 登记。

- `2026-12-22 20:51:31 +08:00` `S1-3`：规则调查完成；仓库无业务代码、构建测试配置、CI、既有规则或非 sample hook，等待用户确认新规则与提交信息检查方案。

- `2026-12-22 21:02:07 +08:00` `S1-3`：用户确认规则文件清单与提交信息格式，并授权 `core.hooksPath`、hook 可执行位登记和一次预期被拒绝的空提交测试。

- `2026-12-22 21:02:07 +08:00` `S1-3`：探查发现直接运行 `sh` 失败；完整错误为 PowerShell 无法识别 `sh`。`Get-Command git` 显示 Git 位于 `D:\Git\cmd\git.exe`，确认 `D:\Git\bin\sh.exe` 存在；根因是当前 PowerShell PATH 没有 sh，而非检查脚本内容。

- `2026-12-22 21:02:07 +08:00` `S1-3`：改用 `D:\Git\bin\sh.exe` 后，非法首行退出 1、合法首行退出 0；`--range HEAD` 仅报告历史提交 `93d1d62 Initial commit`，按约定不改写历史。

- `2026-12-22 21:02:07 +08:00` `S1-3`：`core.hooksPath` 已设为 `tools/git-hooks`；实际 `git commit --allow-empty -m "invalid message"` 被拒绝，守卫检查退出码为 1 且 HEAD 未变；`git add --chmod=+x` 只暂存 hook，摘要为 `create mode 100755`。

- `2026-12-22 21:02:07 +08:00` `S1-3`：7 份模板逐一 `git diff --no-index --exit-code` 与源模板一致；`manifest.mjs verify` 显示 11 个受管文件全部 `ok`。S1-3 完成，进入 S1-4。

- `2026-12-22 21:11:01 +08:00` `S1-4`：`AGENTS.md` 已写入唯一受管区块并登记 `AGENTS.md#viberigor`；`stamp` 写入 1.0.0。

- `2026-12-22 21:11:01 +08:00` `S1-4`：链接检查发现一次正则写法不受 ripgrep 支持，改用无 look-around 的 `\]\([^)]+\)` 重跑成功；共核对 22 个链接，目标均已生成，或为本文件 `#任务流程` 锚点。

- `2026-12-22 21:11:01 +08:00` `S1-4`：为已发现的 PowerShell 无 `sh` 场景补充通用运行说明后，重新 `record` 项目规则；最终 `manifest.mjs verify` 为 12 个 `ok`，`version` 输出 installed 1.0.0、recorded 1.0.0、step none。

- `2026-12-22 21:11:01 +08:00` `S1-4`：`git check-attr` 确认检查脚本和 hook 均为 `text: set`、`eol: lf`；`git diff --check` 与 `git diff --staged --check` 无输出；HEAD 保持 8981e207，README 与立项文档无差异。协议验收通过，执行段关闭。

- `2026-12-22 21:17:23 +08:00` `S1-4`：用户同意本地提交。精确暂存 131 个 VibeRigor 文件并复核清单；`git diff --staged -U0` 的敏感词扫描仅命中 Skill 文档中的通用示例，未发现真实凭证；`git diff --staged --check` 无输出。提交 `9309a129ca72bfe85ed497ebba1854c35d19b3d2` 通过提交信息 hook，分支领先 `origin/main` 1 个提交。

- `2026-12-22 21:17:23 +08:00` `S1-4`：提交后 12 个受管文件重新 `manifest.mjs verify` 全部 `ok`。执行记录补记提交号并关闭本次执行段；此补记随执行段 2 的后续提交带走。

- `2026-12-22 22:02:21 +08:00` `S2-1`：发现使用 PowerShell `Add-Content` 追加中文时产生 GBK 与 UTF-8 混合编码；执行 `git checkout HEAD -- .viberigor/state/workflow-state.md` 从刚提交的 UTF-8 版本恢复，并改用编辑工具补记，未影响已提交文件。



### 本次交付



- 已交付范围与证据：OpenCode 完整接入；35 个 Skill 安装核对通过；工程流程、项目版 Engine、7 份模板、索引、全局规则、提交信息 L1 本地 hook 和唯一 Agent 入口均已写入。131 个文件已提交为 `9309a129ca72bfe85ed497ebba1854c35d19b3d2`；12 个受管文件哈希全部 `ok`，版本 `step none`。

- 剩余事项：未新建 CI，提交信息检查仍待 CI 与平台分支保护接入；构建、测试、Lint、类型检查待前置阶段确定；`AGENTS.md` 自动加载和其他 Skill 的首次实际调用待后续会话验证。

- 下次从哪里开始：执行段 1 已完成；当前进入执行段 2 的产品定义门禁。



## 执行段 2



- 类型（接入／升级／前置阶段／首版建设／任务）：前置阶段。

- 目标与范围：完成新项目前置阶段 1，确认产品目标、目标用户、核心问题、MVP 范围与验收，生成 `prd.md`；本步骤不做架构或实现。

- 关联需求或任务编号、需求目录：无。

- 任务等级（L0–L4）：不适用。

- 开始时间：2026-12-22 21:20:24 +08:00。

- 结束时间：2026-12-22 23:06:26 +08:00。



### 计划文件清单



- 现有输入：`README.md`、`docs/方案-视频知识速览.md`。

- 固定产物：`.viberigor/artifacts/project/product/prd.md`。



### 步骤表



一步等于一个阶段。状态用：待执行、进行中、已完成、阻塞、待确认、已跳过。重试沿用原步骤 ID。阶段 4 内部的任务进度看需求目录的 `tasks.md`。



| 步骤 ID（`S<执行段>-<阶段号>`） | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |

|---|---|---|---|---|---|---|

| S2-1 | 产品定义 | 目标用户、问题、MVP 范围和验收均经用户确认，并按模板生成 `prd.md` | vr-clarify、vr-spec-propose | 已完成 | 已读取现有 README 与方案文档；通过逐项澄清确认 Electron、内置浏览器人工操作、单分 P、不转写、任务包、结果粘贴、任务级恢复与验收；生成 `.viberigor/artifacts/project/product/prd.md`；用户回复“确认” | 提交阶段产物 |



### 事件历史



每次状态变化、用户确认、换 Skill、失败和恢复各追加一行。



- `2026-12-22 21:20:24 +08:00` `S2-1`：用户要求继续；建立执行段 2，进入新项目前置阶段产品定义。

- `2026-12-22 21:23:50 +08:00` `S2-1`：用户确认以 README 与方案文档为产品基线。

- `2026-12-22 21:25:18 +08:00` `S2-1`：用户确认首版修正为包含内置浏览器的本地产品；飞书推送、批量队列和追更留到后续。

- `2026-12-22 21:29:34 +08:00` `S2-1`：用户确认运行形态为 Electron 应用；浏览器仅承担登录与人工操作，不自动抽取网页结果。

- `2026-12-22 21:33:46 +08:00` `S2-1`：用户确认 MVP 不转写，只处理单分 P；字幕优先中文人工、其次中文 AI，可显式指定语言，无可用字幕失败。

- `2026-12-22 21:38:29 +08:00` `S2-1`：用户确认生成可上传的浏览器任务包而非原 zip；结果粘贴回应用；完成采用最小校验；恢复采用任务级恢复。

- `2026-12-22 21:43:15 +08:00` `S2-1`：用户确认目标为 Windows 个人用户、外部 `bili23` CLI 依赖且不保存凭据。

- `2026-12-22 21:48:02 +08:00` `S2-1`：用户确认三类样本、断点恢复、失败可见和最小时间戳校验的验收基线。

- `2026-12-22 21:53:40 +08:00` `S2-1`：用户确认 MVP 只做字幕证据，不自动抽取关键帧；后续版本再考虑画面证据。

- `2026-12-22 22:00:52 +08:00` `S2-1`：用户确认 2 分钟性能指标排除 B 站下载网络耗时，只统计下载完成后的本地证据校验、字幕选择和任务包生成。

- `2026-12-22 22:02:21 +08:00` `S2-1`：按 PRD 模板生成 `.viberigor/artifacts/project/product/prd.md`；当前等待用户确认门禁。

- `2026-12-22 23:06:26 +08:00` `S2-1`：用户回复“确认”，产品目标、MVP 范围和核心需求门禁通过；执行段 2 关闭。

- `2026-12-22 23:07:45 +08:00` `S2-1`：精确暂存 `prd.md` 与执行记录并复核；敏感词扫描仅命中“Cookie/密码”等约束说明，不含真实凭据；`git diff --staged --check` 无输出。提交 `69717abe53269510b4538de476a04bca702b8a00` 通过提交信息 hook，工作区在补记前保持干净。



### 本次交付



- 已交付范围与证据：生成并确认 `prd.md`，明确 Windows 个人用户、长视频学习场景、MVP 做什么/不做什么、R1–R12 核心需求、界面流程、性能与恢复、外部依赖和版权边界；提交 `69717abe53269510b4538de476a04bca702b8a00`。

- 剩余事项：文件命名、浏览器入口交互和 profile 管理细节留到架构阶段；本阶段执行记录补记提交号留给下一阶段提交带走。

- 下次从哪里开始：执行段 3 从架构阶段的领域建模开始。



## 执行段 3



- 类型（接入／升级／前置阶段／首版建设／任务）：前置阶段。

- 目标与范围：基于已确认的 PRD 完成架构阶段：领域建模、技术选型与整体结构比较、模块设计、接口设计和工程评审，生成 `architecture.md`、`domain-model.md`，必要时记录 ADR。不写业务实现代码，不进入首版拆分。

- 关联需求或任务编号、需求目录：前置阶段架构；尚无需求目录。

- 任务等级（L0–L4）：不适用。

- 开始时间：2026-12-22 23:08:23 +08:00。

- 结束时间：2026-12-23 10:29:59 +08:00。



### 计划文件清单



- 输入：`.viberigor/artifacts/project/product/prd.md`、`README.md`、`docs/方案-视频知识速览.md`、`C:\Users\ThinkPad\.agents\skills\video2knowledge\` 的当前 Skill 资料、`C:\Users\ThinkPad\Downloads\video2knowledge-lite-v0.6.zip`。

- 固定产物：`.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/artifacts/project/architecture/domain-model.md`。

- 条件产物：确有难以反悔且有真实取舍的决策时，写入 `.viberigor/artifacts/project/architecture/decisions/` 下的 ADR；没有则不写空文件。



### 步骤表



一步等于一个阶段。状态用：待执行、进行中、已完成、阻塞、待确认、已跳过。重试沿用原步骤 ID。阶段 4 内部的任务进度看需求目录的 `tasks.md`。



| 步骤 ID（`S<执行段>-<阶段号>`） | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |

|---|---|---|---|---|---|---|

| S3-1 | 架构 | 技术选型和模块边界经用户确认；PRD 每条核心需求都能对应到模块；架构与领域模型产物齐全并通过工程评审 | vr-domain-model、vr-design-options、vr-module-design、vr-interface-design、vr-official-docs、vr-critique | 已完成 | 已生成 `architecture.md`、`domain-model.md`；独立工程评审第 1 轮发现 2 项必须解决，修订后第 2 轮通过；第 2 轮 3 项建议解决及全部轻微项已再次修订；用户回复“确认” | 提交阶段产物 |



### 事件历史



每次状态变化、用户确认、换 Skill、失败和恢复各追加一行。



- `2026-12-22 23:08:23 +08:00` `S3-1`：产品定义提交为 `69717abe53269510b4538de476a04bca702b8a00`；建立执行段 3，进入架构阶段。

- `2026-12-22 23:10:06 +08:00` `S3-1`：按 `vr-domain-model` 生成 `.viberigor/artifacts/project/architecture/domain-model.md`，确立任务、目标分 P、证据任务包、站点档案、人工处理、用户结果、最终笔记、时间锚点、完成校验和断点恢复等正式术语。

- `2026-12-22 23:17:38 +08:00` `S3-1`：按 `vr-design-options` 调查 Electron 45.8.2、Forge 5.2.4、Vite 8.4.5、TypeScript 7.1.2 官方版本与推荐；用户选择 `TypeScript + Electron Forge + Vite`。

- `2026-12-22 23:32:43 +08:00` `S3-1`：调查 v0.6.2 包内标准库脚本与当前环境（Python 3.8.10、Node 22.23.3、bili23 3.0.0）；用户选择把 SRT 解析、字幕选择、证据分块和时间戳校验的最小子集移植到 TypeScript，不打包 Python，也不依赖已安装 Skill。

- `2026-12-22 23:38:53 +08:00` `S3-1`：用户选定任务状态使用 JSON 文件；浏览器使用 `WebContentsView`；允许预设 DeepSeek、元宝和自定义 HTTPS 地址；重活使用 `utilityProcess`；结果编辑使用原生 textarea；视频默认保留且可手动删除；任务根目录由用户选择。

- `2026-12-22 23:41:06 +08:00` `S3-1`：用户选定首版 Windows 分发为 Electron Forge 生成的 zip 便携包，不做安装器和自动更新。

- `2026-12-22 23:49:07 +08:00` `S3-1`：核对 Electron 官方版本/API/安全文档、Electron Forge 文档、PyPI 的 `bili23-downloader` 3.0.0 命令和退出码，以及本机 `bili23` 安装来源；按模块设计和接口设计生成 `.viberigor/artifacts/project/architecture/architecture.md`。

- `2026-12-23 00:05:41 +08:00` `S3-1`：独立子 agent 对 `architecture.md` 做第一轮工程评审；发现 2 项必须解决、7 项建议解决和 5 项可不管。

- `2026-12-23 00:10:29 +08:00` `S3-1`：修订 `architecture.md` 补齐环境阶段、任务去重、结果回收状态、设置/档案/取消 IPC、产物哈希、证据 ID、崩溃锁恢复、外部登录探测和测试；按 `vr-critique` 交回同一评审者复查，第 2 轮判定通过，剩余 1 项建议解决。

- `2026-12-23 00:17:16 +08:00` `S3-1`：补齐证据版本回退、package revision/evidence hash、canonical URL 去重、任务锁判主、短链临时探测失败边界，并把旧草稿措辞统一为用户结果。

- `2026-12-23 10:29:59 +08:00` `S3-1`：用户回复“确认”，技术选型与模块边界门禁通过；执行段 3 关闭。

- `2026-12-23 10:31:16 +08:00` `S3-1`：精确暂存架构 2 个产物与执行记录并复核；敏感词扫描只出现 `Cookie` 概念，无真实凭据；`git diff --staged --check` 无输出。提交 `dacf95df43df20ca11fe2b5745429a10078cc273` 通过提交信息 hook，工作区在补记前保持干净。



### 本次交付



- 已交付范围与证据：生成并确认 `domain-model.md` 和 `architecture.md`；记录 Electron/Forge/Vite/TypeScript/WebContentsView/utilityProcess/JSON 存储/TS 最小子集/zip 打包选型，9 个模块、R1–R12 对应数据流、实体关系、外部 CLI 和内部文件/IPC/校验契约、工程约定、测试策略与兼容约束。独立工程评审两轮通过；提交 `dacf95df43df20ca11fe2b5745429a10078cc273`。

- 剩余事项：无 ADR（关键选择及其替代已写入架构）；实现尚未开始；本阶段补记提交号留给首版拆分提交带走。

- 下次从哪里开始：执行段 4 使用任务拆解能力生成首版 roadmap。



## 执行段 4



- 类型（接入／升级／前置阶段／首版建设／任务）：前置阶段。

- 目标与范围：基于已确认的 PRD 和架构，把 MVP 拆成有先后顺序、能独立交付和验证的变更，生成 `roadmap.md`；每个变更只列范围、依赖和验收，不写实现代码。

- 关联需求或任务编号、需求目录：无。

- 任务等级（L0–L4）：不适用。

- 开始时间：2026-12-23 10:31:16 +08:00。

- 结束时间：2026-12-23 11:32:58 +08:00。



### 计划文件清单



- 输入：`.viberigor/artifacts/project/product/prd.md`、`.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/artifacts/project/architecture/domain-model.md`。

- 固定产物：`.viberigor/artifacts/project/product/roadmap.md`。



### 步骤表



一步等于一个阶段。状态用：待执行、进行中、已完成、阻塞、待确认、已跳过。重试沿用原步骤 ID。阶段 4 内部的任务进度看需求目录的 `tasks.md`。



| 步骤 ID（`S<执行段>-<阶段号>`） | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |

|---|---|---|---|---|---|---|

| S4-1 | 首版拆分 | MVP 每条核心需求落在某个变更；每个变更的前置变更排在其前；每个变更能独立验证；用户确认顺序 | vr-task-breakdown | 已完成 | 已按模板生成 `.viberigor/artifacts/project/product/roadmap.md`；7 个变更均覆盖至少一条可走通路径，R1–R12 逐条核对均有归属，依赖无环且外部浏览器/下载器风险分别在第 2、3 个变更验证；用户回复“确认” | 提交 `roadmap.md` |

| S4-收尾 | 更新接入产物 | 用 PRD、架构和 roadmap 更新流程命令表、项目索引、全局规则与目录规则；登记哈希并通过 verify | vr-onboard、vr-workflow-setup、vr-rule-system | 已完成 | 用户同意；12 个受管项初始 `ok`；已更新 `engineering.md`、`README.md`、`rules/project.md`，每次写入后 `record`；最终 verify 12 个 `ok`，version installed/recorded `1.0.0`、step none | 提交收尾更新 |



### 事件历史



每次状态变化、用户确认、换 Skill、失败和恢复各追加一行。



- `2026-12-23 10:31:16 +08:00` `S4-1`：架构产物提交为 `dacf95df43df20ca11fe2b5745429a10078cc273`；建立执行段 4，进入首版拆分。

- `2026-12-23 10:32:51 +08:00` `S4-1`：按 `vr-task-breakdown` 生成 7 个变更的首版顺序；当前等待用户确认。

- `2026-12-23 11:27:56 +08:00` `S4-1`：用户回复“确认”，首版变更范围和顺序门禁通过。

- `2026-12-23 11:29:27 +08:00` `S4-1`：精确暂存 `roadmap.md` 与执行记录并复核；敏感词扫描无命中；`git diff --staged --check` 无输出。提交 `229cdde32ded2a72e14b8ef4b1fea0ad696f366d` 通过提交信息 hook，工作区在补记前保持干净。

- `2026-12-23 11:31:14 +08:00` `S4-收尾`：用户回复“同意”；先运行 `manifest.mjs verify`，12 个受管文件全部 `ok`，version `step none`，随后更新流程索引、项目规则与产物索引。

- `2026-12-23 11:32:58 +08:00` `S4-收尾`：三份受管文件分别写入并即时 `record`；最终 12 个受管项 `ok`，version installed/recorded `1.0.0`、step none。收尾提交号待本记录后续补记。

- `2026-12-23 11:33:48 +08:00` `S4-收尾`：精确暂存 5 个文件并复核；敏感词扫描只出现 `Cookie` 概念，无真实凭据；`git diff --staged --check` 无输出。提交 `0128dc90978aba2ccf1f9897690b929eb6db1144` 通过提交信息 hook；提交后 12 个受管项重新 `verify` 全部 `ok`，工作区干净。



### 本次交付



- 已交付范围与证据：生成并确认 `roadmap.md`（提交 `229cdde32ded2a72e14b8ef4b1fea0ad696f366d`）；据前置阶段产物更新流程命令表/文档位置、项目索引、全局架构约束和计划目录规则，提交 `0128dc90978aba2ccf1f9897690b929eb6db1144`；12 个受管文件最终哈希全部 `ok`。

- 剩余事项：实际 npm 命令待 `project-skeleton` 接入后才能运行；本阶段补记提交号留给任务阶段提交带走。

- 下次从哪里开始：收尾提交后建立 `project-skeleton` 任务执行段，从任务流程阶段 1 开始。



## 执行段 5



- 类型（接入／升级／前置阶段／首版建设／任务）：任务。

- 目标与范围：交付 `roadmap.md` 第 1 个变更 `project-skeleton`：可运行的 Electron/TypeScript/Vite 工程、测试/Lint/类型检查入口、本地最小任务链路和状态持久化。不接入 Electron 浏览器、`bili23`、字幕、任务包、结果校验或 zip 打包。

- 关联需求或任务编号、需求目录：`project-skeleton`；`.viberigor/changes/project-skeleton/`。

- 任务等级（L0–L4）：待阶段 1 确认。

- 开始时间：2026-12-23 11:37:27 +08:00。

- 结束时间：待定。



### 计划文件清单



- 输入：`.viberigor/artifacts/project/product/prd.md`、`.viberigor/artifacts/project/product/roadmap.md`、`.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/artifacts/project/architecture/domain-model.md`。

- 阶段 1：`.viberigor/changes/project-skeleton/change.yaml`、`proposal.md`。

- 后续阶段按任务流程生成；当前不提前写设计、规格、任务或业务代码。



### 步骤表



一步等于一个阶段。状态用：待执行、进行中、已完成、阻塞、待确认、已跳过。重试沿用原步骤 ID。阶段 4 内部的任务进度看需求目录的 `tasks.md`。



| 步骤 ID（`S<执行段>-<阶段号>`） | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |

|---|---|---|---|---|---|---|

| S5-1 | 需求与分级 | 范围、需保留行为、验收条件、类型/等级、能力和影响清楚；用户确认提案 | vr-spec-propose、vr-clarify | 已完成 | 已建立 `.viberigor/changes/project-skeleton/change.yaml` 和 `proposal.md`；定级 L3（C3/R3），新增 3 个能力、12 条可验证验收条件、无正式规格修改；用户回复“确认” | 提交阶段 1 产物并进入阶段 2 |

| S5-2 | 方案 | 生成 `design.md`，确认模块、接口、兼容、回归范围、回退和 L3 检查点；公共契约与高风险取舍逐项确认 | vr-design-options、vr-module-design、vr-interface-design、vr-official-docs、vr-critique、vr-spec-propose | 已完成 | 已生成并修订 `design.md`；独立工程评审第 1 轮发现 2 项必须解决、2 项建议解决，修订后同一评审者第 2 轮通过并标记 2 项可不管，其中 2 项已顺带修正；用户回复“确认”；架构已同步并登记哈希 | 阶段 3 规格与任务清单已写，待用户确认任务顺序门禁 |

| S5-3 | 规格与任务 | 生成三份规格变更和 `tasks.md`；任务逐条可验证、无循环依赖且覆盖全部验收条件；用户确认任务顺序 | vr-spec-propose、vr-task-breakdown | 已完成 | 已生成 `desktop-app-shell`、`application-settings`、`local-task-workspace` 三份规格和 11 个任务；覆盖矩阵逐条对应 AC1–AC12，任务依赖为 1.1→1.2、2.1→2.2→2.3→3.1→3.2→3.3→4.1，无循环；用户回复“确认” | 提交阶段 3 |

| S5-4 | 开发 | 按 `tasks.md` 顺序逐个测试先行、实现、运行 Verify、记录并打勾提交；L3 检查点分段确认 | vr-implement、vr-verify-done、vr-debug | 已完成 | 全部 11 个任务打勾；任务起点 `85e8df6`，CP1 `507e290`、CP2 `437ee68`、CP3 `b667886`；全量 43/43、Lint/typecheck/make/start 通过 | 用户确认 CP3 后进入阶段 5 |

| S5-5 | 回归与审查 | 规格一致性、六类验证、提交信息、独立代码审查和 QA 全部记录并有证据 | vr-spec-verify、vr-code-review、vr-verify-done、vr-browser-qa | 已完成 | 第 1 轮问题已全部修复（任务 3.4–3.8，提交 `27a1666`/`ab607b8`）；第 2 轮独立复查 0 新 CRITICAL、N1/N2/N4 当场修复；空白窗口修复 `2569eb6`、界面样式 `71b1e9c`；回归 59/59、lint/typecheck/make/启动关闭/提交信息全部通过；AC1–AC12 证据齐全 | 进入阶段 6 规格同步 |

| S5-6 | 交付 | 规格变更同步进正式规格，写变更说明并提交 | vr-spec-sync、vr-git | 已完成 | 三份正式规格已建：`.viberigor/specs/desktop-app-shell/spec.md`、`application-settings/spec.md`、`local-task-workspace/spec.md`；`verification.md` 交付节已写变更说明与 PR/合并/发布状态 | 进入阶段 7 沉淀与归档 |

| S5-7 | 沉淀与归档 | 写 knowledge.md、归档需求目录、更新 baseline.md、更新命令表/规则并关闭执行段 | vr-spec-archive、vr-test-baseline、vr-decision-record | 已完成 | `knowledge.md` 与 `baseline.md` 已写；`git mv` 归档到 `.viberigor/changes/archive/2026-12-23-project-skeleton/`；三份正式规格复核为已一致；`manifest.mjs verify` 全部 ok；阶段 7 提交 `435cad7`；执行段 5 关闭 | 下一个变更 `browser-workspace` 回到阶段 1 |



### 事件历史



每次状态变化、用户确认、换 Skill、失败和恢复各追加一行。



- `2026-12-23 11:37:27 +08:00` `S5-1`：用户同意开始 `project-skeleton`；建立执行段 5，进入任务流程阶段 1。

- `2026-12-23 11:39:16 +08:00` `S5-1`：检查无其他进行中变更；按 `vr-spec-propose` 新建 `change.yaml` 和 `proposal.md`，范围限定本地工程骨架与任务记录，排除浏览器、`bili23`、字幕和任务包。当前等待提案门禁。

- `2026-12-23 11:44:02 +08:00` `S5-1`：用户回复“确认”，提案范围、验收条件、L3 等级及三项假设通过；roadmap 第 1 项改为“进行中”。

- `2026-12-23 11:42:34 +08:00` `S5-1`：精确暂存阶段 1 的 4 个文件并复核；敏感词扫描无命中；`git diff --staged --check` 无输出。提交 `62e14f823f8a101e1c80ab978cbd1ebecc3da70d` 通过提交信息 hook。

- `2026-12-23 11:47:20 +08:00` `S5-2`：阶段 2 开始。npm 元数据显示 `electron-forge@5.2.4` 是遗留包，当前官方 CLI 为 `@electron-forge/cli@8.1.2`；TypeScript `7.1.2` 暂不受 `typescript-eslint@8.77.0` 支持，方案改用 TypeScript `6.0.3`。

- `2026-12-23 11:48:55 +08:00` `S5-2`：生成 `design.md`，确定本地工具链、应用壳、设置与任务存储、canonical URL、窄 IPC、L3 检查点和回退。

- `2026-12-23 11:51:38 +08:00` `S5-2`：独立子 agent 评审 `design.md`；发现 2 项必须解决、2 项建议解决、2 项可不管。

- `2026-12-23 11:54:10 +08:00` `S5-2`：修订任务目录严格沿用 `<taskRootPath>/<taskId>`，补齐损坏/未来版本恢复流程、AC6/AC9 验证方式和依赖边界测试。

- `2026-12-23 11:55:22 +08:00` `S5-2`：同一评审者复查通过；原 2 项必须解决已消除，修订后剩余 2 项可不管。

- `2026-12-23 11:56:00 +08:00` `S5-2`：顺带修正损坏处理措辞，并把任务编排 seed 文件移到 `src/main/` 以符合架构目录约定。

- `2026-12-23 12:10:16 +08:00` `S5-2`：用户确认工具链修正、应用壳、任务目录、异常恢复、测试和 L3 检查点；架构文档已更新并 `record`，verify 通过。

- `2026-12-23 12:14:41 +08:00` `S5-2`：精确暂存阶段 2 的 4 个文件并复核；敏感词扫描无命中；`git diff --staged --check` 无输出。提交 `9e02711ef4021bf3c70141d15adcb7ff73e99bba` 通过提交信息 hook；本记录补记提交号留给阶段 3 提交带走。

- `2026-12-23 12:15:20 +08:00` `S5-3`：按已确认能力生成三份规格变更；`change.yaml` 保持不设置 `skip_specs`。

- `2026-12-23 12:16:34 +08:00` `S5-3`：按设计生成 4 组、11 个任务，逐个检查 Files/Steps/Verify 与前置任务，并用 AC1–AC12 覆盖矩阵核对；CP1 落在 1.2，CP2 落在 3.3，CP3 落在 4.1。

- `2026-12-23 12:19:32 +08:00` `S5-3`：用户回复“确认”，规格变更和任务顺序门禁通过。

- `2026-12-23 12:20:29 +08:00` `S5-3`：精确暂存阶段 3 的 4 个规格/任务文件与执行记录；敏感词扫描只有“Cookie”边界说明，无真实凭据；`git diff --staged --check` 无输出。提交 `17f57ace7f6b89da156fe61a5ebf9a1fe95456ef` 通过提交信息 hook。

- `2026-12-23 12:21:13 +08:00` `S5-4`：按验证记录模板建立 `verification.md`；阶段 3 提交 `17f57ace7f6b89da156fe61a5ebf9a1fe95456ef` 暂作为起点，验证记录初始化提交完成后把真正任务起点改为该提交号。

- `2026-12-23 12:21:51 +08:00` `S5-4`：验证记录与执行记录提交为 `85e8df64b7285c016735eca2978407be23a895bb`；`verification.md` 和当前摘要的任务起点已改为该提交号，两处补记随开发提交带走。

- `2026-12-23 13:18:01 +08:00` `S5-4`：任务 1.1 完成。初始断言失败后安装并配置工具链；发现开发环境继承无效 `npm_config_user_agent=npm/undefined`，改用 `scripts/forge.mjs` 修复 agent 再调用 Forge。测试、Lint、typecheck、make 和 Electron 启动均通过。

- `2026-12-23 13:19:22 +08:00` `S5-4`：任务 1.1 提交为 `d88e3d02809d3e426cb79c1d7f349099acb1645d`；本记录补记提交号留给任务 1.2 提交带走。

- `2026-12-23 13:27:34 +08:00` `S5-4`：任务 1.2 完成，CP1 开发检查点到达。空导出使测试断言失败后实现本地视图、单实例和第二实例焦点处理；全量测试 7/7、Lint、typecheck、make 和 Electron 启动检查通过。

- `2026-12-23 13:29:48 +08:00` `S5-4`：任务 1.2 提交为 `507e290a195336869eb5b0e0c5beb2e1b97ca9c7`；该提交是 CP1 代码恢复点。本记录补记提交号留给 CP2 后续提交带走。

- `2026-12-23 13:31:26 +08:00` `S5-4`：用户回复“继续”，确认 CP1 并授权进入 CP2；开始任务 2.1。

- `2026-12-23 13:34:40 +08:00` `S5-4`：任务 2.1 完成，canonical URL 16/16、全量 23/23、Lint/typecheck 通过；准备提交。

- `2026-12-23 13:35:35 +08:00` `S5-4`：任务 2.1 提交为 `d8c2fe6e1bca31a327bbf65a705a628fa1ccac87`；本记录补记提交号留给任务 2.2 提交带走。

- `2026-12-23 13:41:08 +08:00` `S5-4`：任务 2.2 完成，settings store 6/6、全量 29/29、Lint/typecheck 通过；准备提交。

- `2026-12-23 13:42:10 +08:00` `S5-4`：任务 2.2 提交为 `73b5f4f28eab25e0a0056c786dca1a2bbc370d0e`；本记录补记提交号留给任务 2.3 提交带走。

- `2026-12-23 13:49:46 +08:00` `S5-4`：任务 2.3 完成，task store 5/5、全量 34/34、Lint/typecheck 通过；准备提交。

- `2026-12-23 13:50:56 +08:00` `S5-4`：任务 2.3 提交为 `97bd31716b042efca42c5170eca4f7fe4d464054`；本记录补记提交号留给任务 3.1 提交带走。

- `2026-12-23 13:55:53 +08:00` `S5-4`：任务 3.1 完成，外部边界 2/2、全量 36/36、Lint/typecheck 通过；准备提交。

- `2026-12-23 13:57:07 +08:00` `S5-4`：任务 3.1 提交为 `8c70c1d9f219cd4ee8f40d683dea31383696b46d`；本记录补记提交号留给任务 3.2 提交带走。

- `2026-12-23 14:04:00 +08:00` `S5-4`：任务 3.2 完成，IPC 安全 3/3、全量 39/39、Lint/typecheck/make 通过；准备提交。

- `2026-12-23 14:05:07 +08:00` `S5-4`：任务 3.2 提交为 `d8b42f027f89b542c74fdeea0a76b2ab44ed12e3`；本记录补记提交号留给任务 3.3 提交带走。

- `2026-12-23 14:16:57 +08:00` `S5-4`：任务 3.3 代码和自动化测试完成；提交号待人工 CP2 验证。

- `2026-12-23 14:24:02 +08:00` `S5-4`：全量测试 42/42、Lint、typecheck、make、Electron 启动均通过；真实 GUI 的目录选择、任务创建和重启可见需要用户手工确认，因此任务 3.3 暂不提交或打勾。

- `2026-12-23 14:32:03 +08:00` `S5-4`：用户回复“继续”，按 CP2 验收通过处理；提交任务 3.3并进入 CP3。

- `2026-12-23 14:35:57 +08:00` `S5-4`：任务 3.3 提交为 `437ee688a594d8ce2504facca3d3d5512a3a699c`，该提交是 CP2 代码恢复点。开始任务 4.1。

- `2026-12-23 14:43:59 +08:00` `S5-4`：任务 4.1 完成。实现临时移出后集成测试失败，恢复后通过；全量 43/43、Lint、typecheck、make 和 Electron 启动均通过，CP3 代码段到达。

- `2026-12-23 14:45:31 +08:00` `S5-4`：任务 4.1 提交为 `b667886dfad800bef3af44993fb9654ced41da64`，该提交是 CP3 代码恢复点。等待用户确认是否进入阶段 5。

- `2026-12-23 15:39:31 +08:00` `S5-5`：用户确认进入阶段 5；开始规格一致性检查。

- `2026-12-23 15:43:15 +08:00` `S5-5`：独立规格一致性检查与代码审查完成，发现 createTask 跨层形状、单实例最小化恢复、恢复通道、skipped UI、root-unavailable、taskId 穿越等问题；记录在 `verification.md`。

- `2026-12-23 16:xx +08:00` `S5-4`（返修）：用户裁决 C3 读法 A（新增恢复 IPC）；追加任务 3.4–3.8 并开始返修。

- `2026-12-23 18:xx +08:00` `S5-4`：任务 3.4–3.8 完成：create 返回 TaskSummary、恢复通道与界面、`app://video2knowledge` 协议、URL/taskId/根目录校验、engines 与死配置清理；`toTaskSummary` 提升到 shared。

- `2026-12-23 18:34 +08:00` `S5-4`：实测发现 `app.quit()` 在 ready 前被忽略，第二实例进程残留；改为 `app.exit(0)` 并用双实例启动验证（进程 4→4，关闭后 0）。

- `2026-12-23 18:47 +08:00` `S5-5`：第 2 轮独立复查：CRITICAL 6/6 解决，0 新 CRITICAL；N1（修复通道盲区）、N2（renderer 缺 catch）当场修复并补测试；N4 顺带修复。全量 57/57、Lint/typecheck/make 通过。

- `2026-12-23 18:50 +08:00` `S5-5`：`verification.md` 第 1 轮问题全部填处理、补第 2 轮复查节、回归/QA/AC1–AC12 证据已填。

- `2026-12-23 19:08 +08:00` `S5-5`：用户要求运行项目；后台 `npm start` 启动成功但窗口全白。定位根因：插件定义 `MAIN_WINDOW_VITE_DEV_SERVER_URL` 仅含 origin（`http://localhost:5173`），Vite 根目录为项目根，`GET /` 返回 404 空响应（Content-Length: 0），真实入口在 `/src/renderer/index.html`；打包分支 `app://video2knowledge/src/renderer/index.html` 与 asar 布局均正确。

- `2026-12-23 19:20 +08:00` `S5-5`：按测试先行在 `window-security.test.ts` 新增 2 个 loadURL 用例，开发模式用例先失败（实际加载 `http://localhost:5173`）；随后修复 `src/main/window.ts` 开发分支补 `/src/renderer/index.html` 路径。

- `2026-12-23 19:26 +08:00` `S5-5`：修复后全量验证通过：`npm test` 59/59、`npm run lint`、`npm run typecheck`、`npm run make` 均退出 0；重启应用后用户截图确认“本地任务”界面正常显示；证据已记入 `verification.md`。本轮修改未提交。

- `2026-12-23 19:3x +08:00` `S5-5`：用户确认提交；提交信息检查通过，提交 `2569eb6`（4 个文件，+38/-8），提交信息 hook 通过，工作区干净。本补记随下一提交带走。

- `2026-12-23 19:41 +08:00` `S5-5`：用户反馈裸 HTML 样式差；新增 `src/renderer/styles.css`、面板 class 与阶段状态标签，交互/testid 不变；全量 59/59、lint/typecheck/make 通过，提交 `71b1e9c feat: 优化本地任务界面样式`。

- `2026-12-23 20:10 +08:00` `S5-6`：`vr-spec-sync` 判定三份规格变更为新建（正式规格不存在、仅 ADDED 需求与 Purpose）；新建 `.viberigor/specs/` 三份正式规格，逐条自检通过（无 ADDED 标题、每条需求有 SHALL/MUST 与 WHEN/THEN 场景）；`verification.md` 交付节写变更说明与 PR/合并/发布状态。同步报告：无阻塞；无 TBD Purpose；无退役。

- `2026-12-23 20:10 +08:00` `S5-7`：`knowledge.md`（modules/tags 已填）与 `baseline.md`（基于 `71b1e9c`，59/59 等实测结果）已写入；重新跑 `npm test` 59/59、`npm run lint`、`npm run typecheck`、`npm run make` 均退出 0；按 `vr-spec-archive`：需求目录文件齐全（proposal/tasks/specs/design/verification/knowledge）、tasks 全部 `[x]`、三份正式规格与规格变更逐条一致（已一致）、目标目录不存在；准备 `git mv` 归档。

- `2026-12-23 20:15 +08:00` `S5-7`：`git mv` 归档到 `.viberigor/changes/archive/2026-12-23-project-skeleton/`；更新 `.viberigor/README.md`、`engineering.md` 命令表、`project.md` 验证命令状态与测试基线，`manifest.mjs record` 后 `verify` 全部 `ok`；阶段 7 提交 `435cad7`（19 文件，+324/-31）；执行段 5 关闭。



### 归档结果（阶段 7）



- 归档路径：`.viberigor/changes/archive/2026-12-23-project-skeleton/`（`git mv` 保留历史；原位置已不存在）。

- 正式规格状态：已同步（`desktop-app-shell`、`application-settings`、`local-task-workspace` 均为已一致）。

- 警告：无（目录齐全，任务全部完成）。



### 本次交付



- 已交付范围与证据：返修任务 3.4–3.8 完成（create TaskSummary、恢复通道、app:// 协议、安全校验、单实例 exit、engines/死配置），提交 `27a1666`、`ab607b8`；第 2 轮独立复查通过（0 新 CRITICAL、N1/N2 当场修复）；开发模式空白窗口修复提交 `2569eb6`；界面样式优化提交 `71b1e9c`（`src/renderer/styles.css`、面板 class、阶段状态标签）。阶段 6 已同步三份正式规格（`desktop-app-shell`、`application-settings`、`local-task-workspace`）到 `.viberigor/specs/`；阶段 7 经验已写入 `knowledge.md`，需求目录待 git mv 归档到 `.viberigor/changes/archive/2026-12-23-project-skeleton/`；基线已写入 `.viberigor/artifacts/project/context/baseline.md`（基于 `71b1e9c`）。全量验证：`npm test` 59/59、`npm run lint`、`npm run typecheck`、`npm run make` 均通过（2026-12-23 20:10 复跑）。

- 剩余事项：`engineering.md` 命令表/索引与 `project.md` 验证命令状态待补并重新登记受管哈希（归档提交后进行）；U2（前台焦点）、U3（重启点击七阶段详情）待用户 GUI 复认；S1/S6/N3/S7/N5 不阻塞留后续变更；推送/合并未做，需用户另行同意。执行段 5 归档后关闭。

- 下次从这里开始：执行段 5 已关闭；按 roadmap 顺序开始第 2 个变更 `browser-workspace`（先阶段 1 确立提案门禁）。



## 执行段 6



- 类型（接入／升级／前置阶段／首版建设／任务）：任务。

- 目标与范围：交付 `roadmap.md` 第 2 个变更 `browser-workspace`：主窗口内独立浏览器面板、远端 `WebContentsView` 安全边界、DeepSeek/元宝预设入口与自定义 HTTPS 地址（可选持久化）、按 hostname 隔离的 `persist:v1:<hostname>` 站点档案和按单个 hostname 清除档案。不接入 `bili23`、下载、字幕、任务包、结果校验或自动 DOM 抓取。

- 关联需求或任务编号、需求目录：`browser-workspace`；`.viberigor/changes/browser-workspace/`。

- 任务等级（L0–L4）：L3（C3/R3，待阶段 1 用户确认）。

- 开始时间：2026-12-23 20:30:00 +08:00。

- 结束时间：待定。



### 计划文件清单



- 输入：`.viberigor/artifacts/project/product/prd.md`、`.viberigor/artifacts/project/product/roadmap.md`、`.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/artifacts/project/architecture/domain-model.md`、`.viberigor/specs/` 现有正式规格。

- 阶段 1：`.viberigor/changes/browser-workspace/change.yaml`、`proposal.md`。



### 步骤表



一步等于一个阶段。状态用：待执行、进行中、已完成、阻塞、待确认、已跳过。重试沿用原步骤 ID。阶段 4 内部的任务进度看需求目录的 `tasks.md`。



| 步骤 ID（`S<执行段>-<阶段号>`） | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |

|---|---|---|---|---|---|---|

| S6-1 | 需求与分级 | 范围、需保留行为、验收条件、类型/等级、能力和影响清楚；用户确认提案 | vr-spec-propose、vr-clarify | 已完成 | 已建立 `change.yaml` 和 `proposal.md`；经澄清确认独立浏览器面板、按单个 hostname 清除档案、自定义 HTTPS 可选持久化；用户回复“继续”，阶段 1 提交 `9886d95`；`roadmap.md` 第 2 项标“进行中” | 进入阶段 2 方案 |

| S6-2 | 方案 | 方案对比与取舍已确认；`design.md` 经独立工程评审并处理问题；架构/契约措辞同步 | vr-spec-propose、vr-design-options、vr-critique | 已完成 | 三轮独立评审（不通过→有条件通过→有条件通过）；已修 M1–M6/S1–S9 与 N1–N3/N7；提交 `89115f4`；用户回复“确认” | 进入阶段 3 |

| S6-3 | 规格与任务 | 每个能力一份规格变更、`tasks.md` 可执行；架构修订同步（本阶段已执行） | vr-spec-propose | 已完成 | 已写 `specs/browser-workspace/spec.md`（ADDED）、`specs/application-settings/spec.md`（MODIFIED `Default browser entries are persisted`）、`tasks.md`（3 组 8 任务，含 CP1/CP2/CP3）；已同步修订 `architecture.md` 并 `manifest.mjs record/verify` 全部 ok；用户回复“继续”，提交 `6a68de5` | 进入阶段 4 实现 |

| S6-4 | 开发 | 按 `tasks.md` 顺序逐个测试先行、实现、运行 Verify、记录并打勾提交；L3 检查点分段确认 | vr-implement、vr-verify-done、vr-debug | 已完成 | 1.1–3.3 全部完成：共享策略 `a2d8042`、settings 规范化 `20dede7`、`BrowserWorkspace` `63cbab3`、resize 同步 `a821e36`、IPC/preload `4bbf725`、浏览器面板 `39dbed2`、面板样式 `e4e049a`；规格一致性回修 `cdf135a`；CP1/CP2 已确认（`9393cd1`），CP3 已由用户回复“继续”确认（`9e3cdce`） | 进入阶段 5 |

| S6-5 | 回归与审查 | 规格一致→六类验证→提交信息→独立审查→QA→`verification.md` 齐全 | vr-spec-verify、vr-code-review、vr-browser-qa | 已完成 | 规格一致性 C1–C6/W1–W4 已修（`cdf135a`）；独立审查 0 CRITICAL/6 WARNING/9 SUGGESTION 已逐条处理（`26ded91`）；`npm test` 134/134，lint/typecheck/make/commit-msg/manifest 通过；记录 `1a11e18`；用户回复“继续”确认阶段小结并保留 W6 细化 | 进入阶段 6 |

| S6-6 | 交付 | 规格同步→变更说明→提交→（推送/PR 需用户同意） | vr-spec-sync、vr-git | 已完成 | `vr-spec-sync`：新建 `.viberigor/specs/browser-workspace/spec.md`，合并 `.viberigor/specs/application-settings/spec.md` 的 `Default browser entries are persisted`；`verification.md` 写规格同步报告、变更说明与交付状态（PR 未做：未授权）；提交 `547e32b` | 进入阶段 7 |

| S6-7 | 沉淀与归档 | 写 `knowledge.md`、归档需求目录、更新 `baseline.md`、roadmap 第 2 项改“已完成”、更新索引/受管文件、提交并关闭执行段 | vr-spec-archive、vr-test-baseline、vr-decision-record | 已完成 | `knowledge.md` 已写；`git mv` 归档到 `.viberigor/changes/archive/2026-12-23-browser-workspace/`；`baseline.md` 基于 `547e32b`（13 文件 134/134）；roadmap 第 2 项“已完成”；`manifest.mjs verify` 全部 `ok` | 执行段 6 关闭；下一个变更 `bili23-link-download` 回到阶段 1 |



### 事件历史



每次状态变化、用户确认、换 Skill、失败和恢复各追加一行。



- `2026-12-23 20:20 +08:00` `S6-1`：用户回复“继续”；建立执行段 6，进入 `browser-workspace` 阶段 1。

- `2026-12-23 20:25 +08:00` `S6-1`：按 `vr-clarify` 逐项澄清：用户选择浏览器工作区为主窗口内独立面板；“记住此站点”可选持久化/临时浏览；`browser:clearProfile(hostname)` 仅清除单个 hostname。已写入 `proposal.md` 的 What Changes/AC/Added by clarification，等待用户确认提案。

- `2026-12-23 20:30 +08:00` `S6-1`：用户回复“继续”；阶段 1 提交 `9886d95`；`roadmap.md` 第 2 项状态改为“进行中”；进入阶段 2，已写 `design.md` 并启动独立工程评审。

- `2026-12-23 20:35 +08:00` `S6-2`：首轮独立工程评审结论“不通过，需修订后重审”，列 M1–M6 必须解决、S1–S7 建议解决、N1–N4 可以不管；已按意见修订 `design.md`（补齐 5 个必备章节、`browser:open`/`openCustom` 去 `taskId`、`syncLocalViewBounds` 解决 S6/N3、D6 唯一权威通道表、D8 架构修订 before→after、`sanitizeBrowserEntries` 统一写入口与 non-ok 写保护、Verification Map、D1–D3/D5/D7 状态机/重定向/子 frame/hostname 规范化/焦点）；已启动第二轮独立复查。`npm test` 复跑 59/59（当前未改代码，仅基线核对）。

- `2026-12-23 20:40 +08:00` `S6-2`：第二轮复查“有条件通过”（M1/M2/S1–S9），第三轮复查“有条件通过”（N1–N3/N7）；已按意见修订并提交 `89115f4`、`ed65ae6`，S6-2 待用户确认。

- `2026-12-23 20:55 +08:00` `S6-2`：用户回复“确认”方案门禁；进入阶段 3，按 `design.md` 修订 `architecture.md`（模块表/数据流/实体/`browserEntries` 持久化/浏览器 IPC 与错误码）并 `manifest.mjs record/verify` 全部 ok。

- `2026-12-23 21:00 +08:00` `S6-3`：生成 `specs/browser-workspace/spec.md`（新能力 ADDED，6 个需求 + 场景覆盖 AC2–AC12）、`specs/application-settings/spec.md`（MODIFIED `Default browser entries are persisted`）、`tasks.md`（3 组 8 任务，依赖顺序与 CP1–CP3）；待用户确认任务顺序与规格门禁。

- `2026-12-23 21:05 +08:00` `S6-3`：用户回复“继续”，规格与任务门禁通过；提交 `6a68de5`；进入阶段 4，建立 `verification.md`（任务起点 `6a68de5`）。

- `2026-12-23 21:10 +08:00` `S6-4`：任务 1.1–2.4 完成并逐个提交：`a2d8042`（`browser-schema.ts` 策略函数，17 测试）、`20dede7`（`sanitizeBrowserEntries`/`upsertBrowserEntry`/`updateLastOpened`，settings-store 17 测试）、`63cbab3`（`BrowserWorkspace` 安全边界与视图生命周期，24 测试）、`a821e36`（`syncLocalViewBounds` 与生命周期 hooks，window-security 8 测试）、`4bbf725`（6 个浏览器 IPC 通道 + preload 7 方法，ipc-security 9 测试）；全量 114/114、lint/typecheck 退出 0；到达 CP1/CP2 合并检查点，代码恢复点 `4bbf725`。等待用户确认后进入 3.1。

- `2026-12-23 21:48 +08:00` `S6-4`：用户回复“继续”，确认 CP1/CP2（检查点记录 `9393cd1`）并授权进入任务 3.1；复跑 `npm test` 114/114、`npm run lint`、`npm run typecheck` 退出 0，`manifest.mjs verify` 受管文件全部 `ok`；开始任务 3.1 先写失败测试。

- `2026-12-23 22:00 +08:00` `S6-4`：任务 3.1 完成（先写测试空导出 8/9 失败后实现，9/9 通过），提交 `39dbed2`；全量 123/123、lint/typecheck 退出 0。

- `2026-12-23 22:02 +08:00` `S6-4`：任务 3.2 完成：`styles.css` 新增浏览器面板样式（`style:` 被提交信息检查拒绝，改用 `feat:` 提交 `e4e049a`）；lint/typecheck/test 通过。

- `2026-12-23 22:06 +08:00` `S6-4`：任务 3.3 到达 CP3 检查点：`npm run lint`、`npm run typecheck`、`npm test`（13 文件 123/123）、`npm run make` 退出 0；提交信息检查 `9393cd1..HEAD` 退出 0；`manifest.mjs verify` 全部 `ok`；代码恢复点 `e4e049a`；待用户人工验收 CP3（真实 GUI 登录态保留与清除后失效、resize 贴合、U2/U3）后进入阶段 5。

- `2026-12-23 22:15 +08:00` `S6-4`：用户回复“继续”，确认 CP3（`9e3cdce`）并进入阶段 5；规格一致性检查发现 C1–C6 与 W1–W6/S1–S5，已按 `cdf135a` 修复 C1–C6/W1–W4，`npm run lint`/`typecheck`/`npm test`（134/134）/`npm run make` 通过。

- `2026-12-23 22:30 +08:00` `S6-5`：独立代码审查子 agent 第 1 轮（范围 `6a68de5..9e3cdce`）返回 0 CRITICAL、6 WARNING、9 SUGGESTION，已逐条写入 `verification.md` 审查表并以 `26ded91` 修复可改项（子框架拦截、面板顺序与清除测试），全量 134/134；提交信息检查 `6a68de5..26ded91`、`manifest.mjs verify` 通过；阶段小结待用户确认（含 W6 的 `browser-toggle`/`window.__browserPanelCleanup` 设计细化）。

- `2026-12-23 22:34 +08:00` `S6-5`：用户回复“继续”，阶段 5 小结通过，W6 细化（`browser-toggle`、`window.__browserPanelCleanup`）保留；进入阶段 6。

- `2026-12-23 22:36 +08:00` `S6-6`：`vr-spec-sync` 新建 `.viberigor/specs/browser-workspace/spec.md`（6 条需求），合并 `.viberigor/specs/application-settings/spec.md` 的 `Default browser entries are persisted`（7 个场景）；`verification.md` 写规格同步报告、变更说明与交付状态；提交 `547e32b`；推送/PR/合并/发布均未做（用户未授权）。

- `2026-12-23 22:40 +08:00` `S6-7`：写 `knowledge.md`；`git mv` 归档到 `.viberigor/changes/archive/2026-12-23-browser-workspace/`；`npm test` 13 文件 134/134 复跑；`baseline.md` 基于 `547e32b` 更新；roadmap 第 2 项改“已完成”；执行段 6 关闭。



## 执行段 7



- 类型（接入／升级／前置阶段／首版建设／任务）：任务。

- 目标与范围：交付 `roadmap.md` 第 3 个变更 `bili23-link-download`：外部 `bili23` 3.0.0 环境探测与凭据存在性预检、`parse --json` 元数据落盘、目标分 P `download --non-interactive` 到独立 attempt 目录、产物差集扫描与 SHA-256 清单、退出码映射与失败重试；支持 `b23.tv` 短链创建前探测展开。不接入字幕选择、任务包、崩溃自动恢复、Cookie 读取/导入/导出。

- 关联需求或任务编号、需求目录：`bili23-link-download`（覆盖 R1、R2、R3、R4、R11 部分）；`.viberigor/changes/bili23-link-download/`。

- 任务等级（L0–L4）：L3（C3/R3，待阶段 1 用户确认）。

- 开始时间：2026-12-23 22:50:00 +08:00。

- 结束时间：待定。



### 计划文件清单



- 输入：`.viberigor/artifacts/project/product/prd.md`、`.viberigor/artifacts/project/product/roadmap.md`、`.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/specs/` 现有正式规格（`local-task-workspace` 等）、`src/pipeline/canonical-url.ts`、`src/pipeline/task-store.ts`、`src/shared/task-schema.ts`、`tests/integration/external-boundary.test.ts`。

- 阶段 1：`.viberigor/changes/bili23-link-download/change.yaml`、`proposal.md`。



### 步骤表



一步等于一个阶段。状态用：待执行、进行中、已完成、阻塞、待确认、已跳过。重试沿用原步骤 ID。阶段 4 内部的任务进度看需求目录的 `tasks.md`。



| 步骤 ID（`S<执行段>-<阶段号>`） | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |

|---|---|---|---|---|---|---|

| S7-1 | 需求与分级 | 范围、需保留行为、验收条件、类型/等级、能力和影响清楚；用户确认提案 | vr-spec-propose、vr-clarify | 已完成 | 已按 PRD/roadmap/architecture 写 `change.yaml` 与 `proposal.md`（新能力 `bili23-download`、修改 `local-task-workspace` 两条需求、12 条 AC）；用户回复“继续”确认范围、AC、L3 定级与重试边界假设；`roadmap.md` 第 3 项标“进行中” | 提交阶段 1 产物并进入阶段 2 |

| S7-2 | 方案 | 方案对比与取舍确认；`design.md` 含影响分析、决策、兼容、回归、回退与 L3 检查点；独立工程评审通过 | vr-spec-propose、vr-design-options、vr-module-design、vr-interface-design、vr-security、vr-critique、vr-official-docs | 已完成 | 决策点“界面状态更新方式”用户选定轮询；`design.md` D1–D10 + CP1–CP3；独立工程评审 2 轮：第 1 轮 3 必须解决/8 建议/2 可以不管全部采纳修订，第 2 轮复查 F1–F13 全部解决、R1 已当场修复、R2–R5 已折入；用户回复“继续”确认方案门禁（含第三条规格修订、版本入 stage.message、自动续链语义） | 阶段 3 规格与任务清单已写，待用户确认任务顺序门禁 |

| S7-3 | 规格与任务 | 每个能力一份规格变更、`tasks.md` 可执行；架构修订同步 | vr-spec-propose、vr-task-breakdown | 已完成 | 已写 `specs/bili23-download/spec.md`（新能力，7 条需求 20 场景）、`specs/local-task-workspace/spec.md`（MODIFIED 4 条需求）、`tasks.md`（3 组 8 任务 + CP1/CP2/CP3）；`proposal.md` Capabilities 补记四条修订需求；`architecture.md` 同步（工程约定新增 `src/worker/`、命令行契约补记真机事实），`manifest.mjs record/verify` 全部 ok；用户回复“继续”确认规格与任务门禁 | 提交阶段 3 产物并进入阶段 4 |

| S7-4 | 开发 | 按 `tasks.md` 顺序逐个测试先行、实现、运行 Verify、记录并打勾提交；L3 检查点分段确认 | vr-implement、vr-verify-done、vr-debug | 已完成 | CP1 `93741af`、CP2 `c13f9c1`、CP3 `3b51986` 已确认；8 个任务全部打勾：1.1 `40157a4`、1.2 `1c322c3`、1.3 `93741af`、2.1 `37adea8`、2.2 `0132f9f`、2.3 `c13f9c1`、3.1 `874b229`、3.2 `3b51986`；全量 17 文件 202/202、lint/typecheck/make/提交信息检查/manifest 全过，`verification.md` 列 CP3 人工验收清单 | 阶段 5 回归与审查 |

| S7-5 | 回归与审查 | 规格一致→六类验证→提交信息→独立审查→QA→`verification.md` 齐全 | vr-spec-verify、vr-code-review、vr-verify-done、vr-browser-qa | 已完成 | 规格一致性 0C/6W/3S、独立代码审查 3C/8W/3S 均已逐条核实并修复；全量 17 文件 211/211、lint/typecheck/make/启动关闭/manifest 通过；修复提交 `969bb21`、`fd3849c`，用户回复“继续”通过阶段 5 小结 | 进入阶段 6 规格同步 |

| S7-6 | 交付 | 正式规格同步→变更说明→提交；PR/合并/发布按用户同意 | vr-spec-sync、vr-git、vr-issue-capture | 已完成 | `bili23-download` 新建（7 条需求），`local-task-workspace` 合并（4 条 MODIFIED 按用户确认整块替换，2 个旧场景视为有意改写）；自检通过；`verification.md`“交付”节含变更说明与 PR/合并/发布“未做”；PR/合并/发布未授权；提交 `8535d37` | 进入阶段 7 归档 |

| S7-7 | 沉淀与归档 | `knowledge.md`→归档需求目录→更新基线与路线图→提交 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md` 已写（modules/tags 已填）；需求目录移至 `.viberigor/changes/archive/2026-12-24-bili23-link-download/`，目录齐全、8/8 任务完成、正式规格“已同步”；`baseline.md` 更新至 `8535d37` / 211/211，`roadmap.md` 第 3 项“已完成” | 提交阶段 7 并关闭执行段 7 |



### 事件历史



每次状态变化、用户确认、换 Skill、失败和恢复各追加一行。



- `2026-12-23 22:50 +08:00` `S7-1`：用户回复“继续”，开始 `bili23-link-download` 阶段 1；范围已在首版拆分确定，按 `prd.md`/`roadmap.md`/`architecture.md` 直接写提案，未新增澄清追问；调查核实 `local-task-workspace` 正式规格、`task-schema.ts` 契约与 `external-boundary` 边界测试。

- `2026-12-23 22:55 +08:00` `S7-1`：用户回复“继续”确认提案门禁（范围、12 条 AC、L3 定级、重试边界假设）；`roadmap.md` 第 3 项标“进行中”；进入阶段 2。

- `2026-12-23 23:00 +08:00` `S7-2`：决策点排查完成并经官方文档核实 `utilityProcess.fork`/ASAR 行为；决策点“界面状态更新方式”由用户选定：**轮询 `tasks:get`**（不加 `task:state` 推送通道）；沿用架构已确认约束：阶段作业在 `utilityProcess` worker 执行、编排→处理工作进程→下载适配依赖方向、bili23 3.0.0 退出码表；执行者决定的取舍记入 `design.md` D10（无进度条/取消按钮、`tasks:retry` 限三阶段、产物文件名不承诺）。`design.md` 已写（D1–D10、CP1–CP3、错误码表 D3），启动独立工程评审子 agent。

- `2026-12-23 23:10 +08:00` `S7-2`：真机探测（本机 bili23 3.0.0）：`--version`/`config path` 退出 0；成功命令 stderr 非空（orjson 回退警告）；`parse --json` 对 canonical URL 与 `b23.tv/BV…` 均退出 4、stdout 空、stderr 为 Python traceback（本地 config 缺 WBI key，含本机路径）；控制台输出 GBK。证据写入 design.md Context，派生 D9 解码/脱敏与“本地 config 不可用”风险；短链两事实标待确认。

- `2026-12-23 23:15 +08:00` `S7-2`：独立工程评审第 1 轮返回：0 CRITICAL 表述下为 3 必须解决（F1 自动链与“创建不做外部工作”规格冲突、F2 AC2 版本记录无落点、F3 needs_user 重试闭环断裂）、8 建议解决（F4–F11）、2 可以不管（F12/F13）、1 项已查无；待补信息 4 条中 2 条已由真机探测直接验证。全部按定级核对采纳：F1–F3（必须解决）与 F4–F11（建议解决，修复成本低）均已修订进 design.md（D4 重试状态机/僵尸 running 归一/边界演进、D5 版本入 stage.message、D3 退出码映射与命令无关 + `WORKER_CRASHED`、F8 验证方式、F9 按 AC 点名测试、F10 注入 command 规避 Windows EINVAL、F11 架构同步声明、F12/F13 文字修正）；无“不采纳”项。已交同一评审者复查。

- `2026-12-23 23:25 +08:00` `S7-2`：复查（第 2 轮）结论“有条件通过”：F1–F13 全部确认解决，新发现 0 必须解决、1 建议解决（R1 续链语义）、4 可以不管（R2 规格场景时序限定、R3 静态扫描分层落位、R4 探测作业不经单飞、R5 `INVALID_EPISODE` 重名）。R1 当场修复（D4：重试/启动的阶段成功后自动续跑，与创建自动链同语义）；R2–R5 已折入设计（`EPISODE_NOT_FOUND` 改名、探测作业不限飞、`src/main` 不 import `src/external` 静态守卫、阶段 3 为七阶段场景补时序限定）。条件：第三条规格修订经用户门禁确认。阶段 2 小结已交用户。

- `2026-12-24 00:00 +08:00` `S7-2`：用户回复“继续”，方案门禁通过（确认第三条规格修订、版本记录入 stage.message、自动续链与重试状态机、轮询）；提交阶段 2 产物（`124fb2a`），进入阶段 3。

- `2026-12-24 00:10 +08:00` `S7-3`：写出阶段 3 产物：`specs/bili23-download/spec.md`（新能力 ADDED，7 条需求 20 场景，覆盖 AC2/3/5/6/7/8/9/10/12）、`specs/local-task-workspace/spec.md`（MODIFIED 4 条需求：短链规范化、输入拒绝、创建不做外部工作、七阶段时序限定）、`tasks.md`（3 组 8 任务，CP1/CP2/CP3 检查点）；`proposal.md` Capabilities 补记四条修订需求；`architecture.md` 同步（工程约定新增 `src/worker/`、命令行契约补记 2026-12-23 真机事实），`manifest.mjs record/verify` 全部 ok。

- `2026-12-24 00:15 +08:00` `S7-3`：用户回复“继续”，规格与任务门禁通过；提交 `f25f6c2`（阶段 3 产物 + 架构同步 + manifest），该提交记为本任务起点。

- `2026-12-24 01:10 +08:00` `S7-4`：任务起点 `f25f6c2`，建 `verification.md`；任务 1.1（`40157a4` 下载契约与错误码表 9/9）、1.2（`1c322c3` bili23 客户端 20/20，另改 `eslint.config.mjs` 为 fixtures 补 node 全局）、1.3（`93741af` stage-worker + Forge worker entry，11/11，`npm run make` 产出 `.vite/build/worker.cjs`）逐个测试先行完成并打勾提交；全量 16 文件 174/174、lint/typecheck/make 退出 0、提交信息检查 `f25f6c2..93741af` 退出 0。到达 **CP1**，代码恢复点 `93741af`，停下等用户确认后进入任务 2.1。

- `2026-12-24 01:55 +08:00` `S7-4`：用户回复“确认”CP1（恢复点 `93741af`）；任务 2.1（`37adea8` 编排状态机 14/14 + 边界演进 4/4，另补 `TaskStore.updateTask/getTaskRootPath`）、2.2（`0132f9f` `tasks:retry`+preload+`utilityProcess` 接线并删 seed，ipc-security 10/10）、2.3（`c13f9c1` 面板轮询/needs_user/重试入口，renderer-task-panel 11/11）逐个测试先行完成；全量 17 文件 195/195、lint/typecheck 退出 0。到达 **CP2**：`npm run make` 退出 0（Forge 日志 `target built main worker`，asar 内含 `worker.cjs`），`npm start` 运行期 electron 进程 4、终止后 0，提交信息检查 `f25f6c2..c13f9c1` 退出 0；代码恢复点 `c13f9c1`，停下等用户确认后进入任务 3.1。

- `2026-12-24 02:00 +08:00` `S7-4`：用户回复“确认”CP2（恢复点 `c13f9c1`）；任务 3.1 先写 5 项短链失败测试后实现（`874b229`）：`createLocalTask` 识别 `https://b23.tv/`、按 `p` query 取分 P、经 `runJob` 发 `probe-short-link`（不受单飞守护）展开 canonical URL 后才建目录并恢复 `source.input`，探测失败返回映射错误码且不建目录；task-orchestration 19/19、external-boundary 6/6。任务 3.2 全量验证通过：`npm test` 17 文件 202/202、lint/typecheck/make/提交信息检查 `f25f6c2..874b229`/manifest 13 个 `ok` 均退出 0；`verification.md` 列出 CP3 人工验收清单 7 项与未覆盖范围。到达 **CP3**，代码恢复点 `874b229`（加上本记录与 tasks/verification 待提交更新），停下等用户确认后进入阶段 5。

- `2026-12-24 02:10 +08:00` `S7-4`：3.2 记录提交 `3b51986`（CP3 恢复点）；用户回复“确认”CP3，进入阶段 5 回归与审查；范围 `f25f6c2..3b51986`，27 个文件、+3971/-74。



- `2026-12-24 12:30 +08:00` `S7-5`：用户选择“自动修复并继续”。规格一致性子 agent 报 0 CRITICAL/6 WARNING/3 SUGGESTION，独立代码审查子 agent 报 3 CRITICAL/8 WARNING/3 SUGGESTION；逐条核实后修复 3 CRITICAL 与绝大多数 WARNING（创建返回快照与面板刷新、Windows shell 命令行安全引用、递归差集与未校验产物不登记、parentPort 关闭 kill 子进程、runJob 事件结构校验与 exit 竞态、磁盘 attempt 递增、同步单飞、startedAt 显示、路径脱敏等），删除未接线 `continueTask`，补规格/设计落点及 9 项测试。复跑全量 17 文件 211/211、lint/typecheck/make/启动关闭/manifest/提交信息检查通过。阶段 5 小结待用户确认后提交修复并进入阶段 6。



- `2026-12-24 12:45 +08:00` `S7-6`：用户回复“继续”通过阶段 5 小结。规格同步前按合并判定表发现 `local-task-workspace` 两条 MODIFIED 需求缺正式规格旧场景（`Unsupported short link`、`Create and close task scaffold`），用户选择“确认整块替换”。同步完成：新建 `.viberigor/specs/bili23-download/spec.md`（7 条需求，Purpose 取自变更原文）；`.viberigor/specs/local-task-workspace/spec.md` 合并 4 条需求、其余 3 条与 Purpose 不动；自检两份规格无变更标题、格式齐全、需求块逐字一致。`verification.md` 补“交付”节（变更说明；PR/合并/发布未做，范围外问题无）。



- `2026-12-24 13:00 +08:00` `S7-7`：写完 `knowledge.md`（modules/tags 已填）；归档前核对目录齐全（8 文件）、`tasks.md` 8/8 `[x]`、正式规格“已同步”（`bili23-download` 7/7、`local-task-workspace` 4/4 需求块与规格变更逐字一致）；`git mv` 归档到 `.viberigor/changes/archive/2026-12-24-bili23-link-download/`。`baseline.md` 基于 `8535d37` 更新至 17 文件 211/211 与真机启动 7→0；`roadmap.md` 第 3 项改“已完成”。阶段 7 归档提交 `e6a83ac`，执行段 7 已关闭。



## 执行段 8



- 类型（接入／升级／前置阶段／首版建设／任务）：首版建设。

- 目标与范围：交付 `roadmap.md` 第 4 个变更 `subtitle-evidence-package`：发现候选 SRT、按中文人工→中文 AI→指定语言选择字幕、解析字幕句段与目标分 P cue ID/约 10 分钟证据分块，生成 `package/` 固定结构、处理规则、输出模板与校验说明，按 `packageRevision`/`evidenceSha256` 管理重复生成与旧最终笔记失效；无可用字幕时停在字幕阶段；不接入 ASR、抽帧、网页自动 adapter 与合集批量。

- 关联需求或任务编号、需求目录：`subtitle-evidence-package`（覆盖 R5、R6、R12 部分）；`.viberigor/changes/archive/2026-12-24-subtitle-evidence-package/`。

- 任务等级（L0–L4）：L3（C3/R3，待阶段 1 用户确认）。

- 开始时间：2026-12-24 13:10:00 +08:00。

- 结束时间：2026-12-24 16:55:00 +08:00。



### 计划文件清单



- 输入：`.viberigor/artifacts/project/product/prd.md`、`.viberigor/artifacts/project/product/roadmap.md`、`.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/artifacts/project/architecture/domain-model.md`、`.viberigor/specs/` 现有正式规格（`bili23-download`、`local-task-workspace`）、`src/shared/task-schema.ts`、`src/shared/download-contracts.ts`、`src/main/task-orchestration.ts`、`src/worker/stage-worker.ts`、`src/renderer/task-panel.ts`、`.viberigor/artifacts/project/context/baseline.md`；规则素材来源为本机 `video2knowledge-lite v0.6.2` Skill。

- 阶段 1：`.viberigor/changes/subtitle-evidence-package/change.yaml`、`proposal.md`。



### 步骤表



一步等于一个阶段。状态用：待执行、进行中、已完成、阻塞、待确认、已跳过。重试沿用原步骤 ID。阶段 4 内部的任务进度看需求目录的 `tasks.md`。





| S8-1 | 需求与分级 | 范围、需保留行为、验收条件、类型与等级、能力和影响清楚；用户确认提案 | vr-spec-propose | 已完成 | 已按 PRD R5/R6、roadmap 第 4 项、architecture 与 domain-model 写 `change.yaml`、`proposal.md`（新能力 `subtitle-evidence-package`，MODIFIED `bili23-download`，10 条 AC，L3 定级）；用户回复“确认”通过阶段 1 门禁；`roadmap.md` 第 4 项标“进行中”；提交 `963c788` | 阶段 2 方案 |


| S8-2 | 方案 | 方案对比与取舍确认；`design.md` 含影响分析、决策、兼容、回归、回退、L3 检查点；独立工程评审通过 | vr-spec-propose、vr-critique | 已完成 | `design.md` 已写（D1–D9、CP1–CP3）；第 1 轮独立工程评审返回 9 必须解决/11 建议解决，全部采纳并按推荐方案修订；第 2 轮通过 + 定向复查通过（N2-S1..N2-S4 已收敛），提交 `99f339d` | 阶段 3 规格与任务 |
| S8-5 | 回归与审查、交付、归档 | C1–C4/W1–W9 修复、252/252 全量回归、manifest/提交信息/打包启动、规格同步与需求目录归档 | vr-verify-done、vr-code-review、vr-spec-sync、vr-spec-archive、vr-test-baseline | 已完成 | 阶段 5 修复 `8317801`、阶段 6 规格同步 `18b4bcb`、阶段 7 归档 `f5757ff` 与最终提交；需求目录已归档，基线刷新至 252/252 | 关闭执行段 8，进入第 5 个变更 |
| S8-3 | 规格与任务 | 每个能力一份规格变更、任务清单按依赖排序且粒度可验证；用户确认任务顺序 | vr-spec-propose | 已完成 | 已写 `specs/subtitle-evidence-package/spec.md`（8 条 ADD 需求）与 `specs/bili23-download/spec.md`（1 条 MODIFIED 需求）、`tasks.md`（4 组 10 任务、CP1–CP3） | 按用户目标完成全部变更、优先推荐方案，直接按已确认规格进入阶段 4 实现 |


### 事件历史



每次状态变化、用户确认、换 Skill、失败和恢复各追加一行。



- `2026-12-24 13:10 +08:00` `S8-1`：用户回复“继续”，按 `roadmap.md` 顺序开启第 4 个变更 `subtitle-evidence-package` 阶段 1；范围已在首版拆分确定，依据 `prd.md`/`roadmap.md`/`architecture.md`/`domain-model.md` 与现有代码（211 项测试基线）直接写 `change.yaml`、`proposal.md`，未新增澄清追问；用户回复“确认”通过阶段 1 门禁（范围、10 条 AC、L3 定级）；`roadmap.md` 第 4 项已标“进行中”；待提交阶段 1 产物并进入阶段 2。



- `2026-12-24 13:20 +08:00` `S8-2`：写完 `design.md`（D1–D9、CP1–CP3），据 PRD R5/R6、架构契约、正式规格与真机 `bili23 3.0.0` 源码事实（`--subtitle srt` 附件处理为占位实现）定稿；启动独立工程评审子 agent（只读）审查一致性、状态机、安全边界与自洽性。

- `2026-12-24 13:30 +08:00` `S8-2`：第 1 轮独立工程评审结论“不通过”（M1–M9 必须解决，S1–S11 建议解决）；逐条核实全部采纳并修订 `design.md`（D1–D9）与 `proposal.md` Impact，交同一评审者复查。

- `2026-12-24 13:40 +08:00` `S8-2`：第 2 轮评审 M1–M9/S1–S11 全部消除，定向复查 N-M1/N-M2 与 N-S1–N-S6 全部消除；附条件 N2-S1..N2-S4 已收敛进 `design.md` 与 `proposal.md`，结论“通过（附条件）”；按用户目标“完成全部、有选择先按推荐”推进，提交阶段 2 产物并进入阶段 3。

- `2026-12-24 13:50 +08:00` `S8-3`：按已确认提案与评审通过的设计写规格变更与任务清单，落实 N2-S1..N2-S4。

- `2026-12-24 13:55 +08:00` `S8-4`：阶段 3 提交 `6c51602`，CP1（任务 1.1–1.3）完成并提交至 `f6b45e7`，任务 2.1 `e608939`、2.2 `24f6c8c`。

- `2026-12-24 15:12 +08:00` `S8-4`：CP2（任务 2.3）完成：五阶段编排、同步单飞、两阶段提交与证据版本回退、9 项集成测试；全量 239/239、`npm run lint`、`npm run typecheck`、`npm run make` 通过；提交 `4ff8dee`（CP2 代码恢复点）。按 L3 检查点停下确认后进入任务 3.1。

- `2026-12-24 15:25 +08:00` `S8-4`：任务 3.1 提交 `40dd0f7`（`tasks:retry` 可选语言参数、IPC origin 校验不回归）；任务 3.2 提交 `e23968a`（外部边界与存储守卫演进）；任务 4.1 提交 `9adc8bb`（任务面板五阶段展示、语言选择器、`.srt` 指引与重生成入口）。

- `2026-12-24 15:45 +08:00` `S8-4`：CP3（任务 4.2）完成：全量 244/244、lint/typecheck/make/start/commit-msg/manifest 全通过；40 分钟/5000 句段实测 238ms；提交 `4d424b2`（CP3 代码恢复点）。按 L3 检查点停下确认后进入阶段 5。

- `2026-12-24 15:50 +08:00` `S8-4`：用户确认 CP3 并授权后续检查点自动推进；记录检查点提交 `c2549cb`，进入阶段 5，并行启动规格一致性检查与独立代码审查。


- `2026-12-24 16:55 +08:00` `S8-5`：阶段 5 规格一致性检查与独立代码审查发现 4 项 CRITICAL / 9 项 WARNING，逐条修复并补 8 项回归用例；`npm test -- --maxWorkers=4` 22 文件 252/252、lint/typecheck/make/start/commit-msg/manifest 通过，提交 `8317801`；阶段 6 正式规格同步 `18b4bcb`；阶段 7 知识沉淀与基线/路线图更新 `f5757ff`，需求目录 `git mv` 归档至 `.viberigor/changes/archive/2026-12-24-subtitle-evidence-package/`，基线刷新为 252/252 后提交；执行段 8 关闭。

## 执行段 9

- 类型（首版建设）：首版建设。

- 目标与范围：交付 `roadmap.md` 第 5 个变更 `result-validation`：用户结果面板、`result/user-result.md` 覆盖保存、按 BVID/时长/`knownCueIds` 执行最小完成校验、成功写 `notes/final.md` 并记录 `packageRevision`、失败保留草稿与稳定错误码、证据版本变化使旧完成态失效。

- 关联需求或任务编号、需求目录：`result-validation`（覆盖 R8、R9、R11 部分）；`.viberigor/changes/result-validation/`。

- 任务等级（L0–L4）：L3（C3/R3，提案已按推荐定级）。

- 开始时间：2026-12-24 17:05:00 +08:00。

- 结束时间：待定。

### 计划文件清单

- 输入：`prd.md` R8/R9/R11、`architecture.md` 数据流/接口契约、`roadmap.md` 第 5 项、`domain-model.md`、`subtitle-evidence-package` 归档 knowledge.md、现有 `src/main/task-orchestration.ts`、`src/main/ipc.ts`、`src/preload/index.ts`、`src/renderer/task-panel.ts`、测试基线 252/252。
- 阶段 1：`.viberigor/changes/result-validation/change.yaml`、`proposal.md`。
- 阶段 2：`.viberigor/changes/result-validation/design.md`。

### 步骤

| S9-1 | 需求与分级 | 范围、验收条件、等级与影响清楚，用户确认提交 | vr-spec-propose | 已完成 | 按已确认 PRD/架构/roadmap 写 `change.yaml` 与 `proposal.md`（新能力 `result-validation`，MODIFIED `bili23-download`、`local-task-workspace`，9 条 AC，L3）；`roadmap.md` 第 5 项标“进行中”；提交 `1ed1023`；按用户已授权“完成全部、推荐优先”自动推进 | 阶段 2 方案 |
| S9-2 | 方案 | 独立工程评审通过，设计无阻塞矛盾 | vr-spec-propose、vr-critique | 已完成 | 三轮独立评审收敛 M1–M9/R1–R5/S1–S9/N-R1–N-R4，用户裁定三项口径（不设 running / 编排读磁盘旧版本 / 纯文本视为合法 Markdown），同步 `proposal.md` 与 `architecture.md` 并重记 manifest；提交 `e58dbc1` | 阶段 3 规格与任务 |
| S9-3 | 规格与任务 | 规格变更与任务清单完整、依赖无环、门禁通过 | vr-spec-propose、vr-task-breakdown | 已完成 | 4 份 specs delta（result-validation、bili23-download、local-task-workspace、subtitle-evidence-package）与 `tasks.md`（6 项 + CP1/CP2），提交 `0ad082c`；阶段 4 起点 | 阶段 4 开发 |
| S9-4 | 开发 | 6 项任务完成并各自验证 | vr-implement | 已完成 | `3ac95f9`、`6c81c60`、`6d9b836`、`61f6abe`、`c782633`、`c323a8b`；6/6 任务、9 条 AC 证据齐 | 阶段 5 回归与审查 |
| S9-5 | 回归与审查 | 规格一致性、六类验证、提交信息、独立审查与 QA | vr-spec-check、vr-code-review、vr-verify-done | 已完成 | 规格一致性 W1–W4/S1 修复、S2 不处理；独立审查 1 CRITICAL / 4 WARNING / 1 SUGGESTION 全部修复（`a3ec1e2`）；全量 278/278、lint/typecheck/make 通过；QA 以 jsdom 端到端替代并注明未做真实浏览器验证（`352cce1`） | 阶段 6 交付 |
| S9-6 | 交付 | 正式规格同步、变更说明、提交 | vr-spec-sync | 已完成 | 新建 `result-validation` 规格（5 条需求），合并 `bili23-download`（2）、`local-task-workspace`（4）、`subtitle-evidence-package`（1）修改需求，自检通过；`verification.md` 写“交付”节；PR/合并/发布未执行（待用户同意）；提交 `49caf7b` | 阶段 7 归档 |
| S9-7 | 沉淀与归档 | `knowledge.md`、归档目录、`baseline.md` 刷新 | vr-spec-archive | 已完成 | 写 `knowledge.md`，`git mv` 至 `.viberigor/changes/archive/2026-12-24-result-validation/`，`baseline.md` 刷新为 278 项基线（基于 `49caf7b`），`roadmap.md` 第 5 项标“已完成” | 关闭执行段 9 |

### 事件历史

- `2026-12-24 17:05 +08:00` `S9-1`：执行段 8 归档提交 `97fa8b5` 后按 roadmap 开启第 5 个变更，阶段 1 提交 `1ed1023`；进入阶段 2 并启动独立只读工程评审。
- `2026-12-24 17:40 +08:00` `S9-2`：三轮独立评审后设计通过，提交 `e58dbc1`。
- `2026-12-24 17:55 +08:00` `S9-3`：规格变更与任务清单提交 `0ad082c`，进入阶段 4。
- `2026-12-24 20:22 +08:00` `S9-4`：6 项任务实现与验证完成（`3ac95f9`…`c323a8b`），进入阶段 5。
- `2026-12-24 20:45 +08:00` `S9-5`：完成规格一致性、六类验证、提交信息检查与独立审查；1 CRITICAL / 4 WARNING / 1 SUGGESTION 全部修复（`a3ec1e2`），全量 278/278；补 QA 与阶段小结（`352cce1`）。
- `2026-12-24 20:55 +08:00` `S9-6`：规格同步与交付节提交 `49caf7b`；PR/合并/发布未执行。
- `2026-12-24 21:00 +08:00` `S9-7`：写 `knowledge.md` 并归档至 `.viberigor/changes/archive/2026-12-24-result-validation/`，刷新 `baseline.md` 与 `roadmap.md` 第 5 项；执行段 9 关闭。

## 执行段 10

- 类型（首版建设）：首版建设。

- 目标与范围：交付 `roadmap.md` 第 6 个变更 `task-recovery`：任务列表、阶段时间线、应用单实例、任务锁、无主锁归一化、崩溃后从失败阶段继续、取消当前阶段、删除视频、产物哈希校验和根目录失联处理。

- 关联需求或任务编号、需求目录：`task-recovery`（覆盖 R4 部分、R10、R11、R12 部分）；`.viberigor/changes/task-recovery/`。

- 任务等级（L0–L4）：L3（C3/R3，提案已按推荐定级）。

- 开始时间：2026-12-24 21:00:29 +08:00。

- 结束时间：2026-12-24 23:55:00 +08:00（已归档，执行段关闭）。

### 计划文件清单

- 输入：`prd.md` R4/R10/R11/R12、`architecture.md`「任务锁与中断恢复」「数据流：断点恢复/删除视频」「IPC」、`roadmap.md` 第 6 项、归档 `knowledge.md`、现有 `src/main/task-orchestration.ts`、`src/main/ipc.ts`、`src/preload/index.ts`、`src/renderer/task-panel.ts`、`src/main/window.ts`、`src/pipeline/task-store.ts`、测试基线 278/278。
- 阶段 1：`.viberigor/changes/task-recovery/change.yaml`、`proposal.md`。
- 阶段 2：`.viberigor/changes/task-recovery/design.md`。

### 步骤

| S10-1 | 需求与分级 | 范围、验收条件、等级与影响清楚，用户确认提交 | vr-spec-propose | 已完成 | 按已确认 PRD/架构/roadmap 写 `change.yaml` 与 `proposal.md`（新能力 `task-recovery`，MODIFIED `bili23-download`、`local-task-workspace`、`desktop-app-shell`、`application-settings`，12 条 AC，L3）；`roadmap.md` 第 6 项标“进行中”；按用户已授权“完成全部、推荐优先”自动推进 | 阶段 2 方案 |
| S10-2 | 方案 | 独立工程评审通过，设计无阻塞矛盾 | vr-spec-propose、vr-critique | 已完成 | 三轮独立工程评审（子 agent 会话 `ses_d57d4c55bffeTmtbNYUhv30e7B`）：首轮 11 必须/6 建议，二轮 1 必须（chain 非取消失败释放锁）未闭合 + 3 建议，三轮闭合 0 必须；补 `design.md` Impact Analysis/Compatibility/Regression Scope/Rollback/Checkpoints 小节；按用户已授权自动推进 | 阶段 3 规格与任务 |
| S10-3 | 规格与任务 | 规格变更与任务清单完整、依赖无环、门禁通过 | vr-spec-propose、vr-task-breakdown | 已完成 | `specs/task-recovery/spec.md` 新建 8 条需求 + 修改 `bili23-download`（1）、`local-task-workspace`（3）、`application-settings`（1）、`desktop-app-shell`（1）；`tasks.md` 5 项 + CP1/CP2；自检：MODIFIED 需求标题均在正式规格存在、ADDED 均含 SHALL/MUST 与场景、依赖无环；按用户已授权自动推进 | 阶段 4 开发 |

### 事件历史

- `2026-12-24 21:00 +08:00` `S10-1`：执行段 9 归档提交 `1f98bed` 后按 roadmap 开启第 6 个变更 `task-recovery`，阶段 1 文件与 roadmap 更新写入；进入阶段 2。
- `2026-12-24 21:00 +08:00` `S10-2`：三轮独立工程评审通过（0 必须解决），`design.md` 补全流程小节，提交后进入阶段 3。
- `2026-12-24 21:00 +08:00` `S10-3`：规格变更与任务清单写入，门禁自检通过，提交后进入阶段 4。
- `2026-12-24 21:10 +08:00` `S10-4`：任务 1.1（`5a2a885`）与 1.2（`9d916d1`）完成并提交。
- `2026-12-24 22:30 +08:00` `S10-4`：任务 1.5（前驱产物 SHA-256 流式校验与失效重置）完成，全量 315/315、typecheck 与改动文件 eslint 通过；任务组 1 完成，CP1 代码恢复点 `5d9107e`，自动继续任务组 2。
- `2026-12-24 23:10 +08:00` `S10-4`：任务 2.1（`def9907`）、2.2（`40f6c06`，随后补根目录恢复态重新选择入口）、2.3 完成；全量 `npm test -- --maxWorkers=4` 328/328、`npm run lint` 退 0、`npm run typecheck` 退 0；`verification.md` 补 AC1–AC12 证据、设计偏离与真机人工验收清单；CP2 代码恢复点以本提交为准，进入阶段 5。

### 阶段 5 步骤与事件（追加）

| 步骤 | 检查 / 工作 | 要求 | 使用 | 结果 | 下一动作 |
| S10-5-1 | 规格一致性 | 逐条对照任务、需求、场景与设计，报告写入 `verification.md` 的 `## 规格一致性` | vr-spec-verify | 第 1 轮发现 6 项 CRITICAL（C1–C6）与 W1/W3/W5；回阶段 4 修复提交 `6d50607`（`cancelStage` 占用判定与无主锁归一化、`deleteVideo` 先归一化、`INVALID_TASK_ID` 补 `message`、`tasks:get` 缺记录复查根目录、时间线空值 `—` 与 `running` 结束占位、`settings:get` 文案与 `ROOT_UNAVAILABLE` 同源、SHA-256 比较大小写归一化）并补测试；全量 334/334、typecheck/lint 退 0；第 2 轮复查 0 CRITICAL，W2/W4 维持已记录偏离，通过（记录提交 `b007693`） | 代码审查 |
| S10-5-2 | 代码审查 | 全新上下文子 agent 审查 `499e419..HEAD`，问题按级别记入 `verification.md`「审查」表 | vr-code-review | 子 agent 会话 `ses_d5751a142ffe0aTP3qpZDX2XJf` 报 1 CRITICAL（R1）+ 7 WARNING（R2–R8）+ 5 SUGGESTION；回阶段 4 修复提交 `d69f228`：`cancelStage` 先查 `activeRuns` 取消不依赖根目录、IPC 去掉 `listTasks` 预检、无活动运行归一化走 lane、`inspectTaskLock` corrupt 二次读取、`deleteVideo` 统一读回 fresh、补 R1/R2/R8/R9/S4 测试；全量 337/337、typecheck/lint 退 0；R6 与 S1/S3/S5 延后，无剩余 CRITICAL | 完成前验证 |
| S10-5-3 | 完成前验证 | 实跑命令取证据记入 `verification.md`，输出阶段 5 小结 | vr-verify-done | 已完成：全量 337/337、typecheck/lint 退 0、`check-commit-msg --range 1f98bed..HEAD` 退 0、`manifest.mjs verify` 通过；`make` 离线失败已记录；R6 与 S1/S3/S5 延后，真机人工验收待用户；无 CRITICAL | 阶段 6 规格同步 |

阶段 5 小结：规格一致性两轮（首轮 6 CRITICAL 修复并复查通过）→ 代码审查（1 CRITICAL R1 与 R2–R5/R7–R9 修复、S4 补断言）→ 完成前验证通过；阶段 5/6 未弹窗，L3 评审已完成。未解决项：R6（`TASK_NOT_FOUND` 不含 `message`，spec 未要求）、S1/S3/S5 延后、真机人工验收待用户本地执行、离线 `make` 限制。提交：`6d50607`、`b007693`、`46cc504`、`d69f228`。

| S10-6 | 交付（规格同步） | 规格变更合并进正式规格，写变更说明，提交 | vr-spec-sync | 已完成：新建 `.viberigor/specs/task-recovery/spec.md`（8 需求/27 场景）；合并 `bili23-download`（+3 场景）、`local-task-workspace`（3 需求 +5 场景）、`application-settings`（1 需求 +1 场景）、`desktop-app-shell`（1 需求 +2 场景）；自检通过（无 delta 标题、每条需求含 SHALL/MUST、无同名需求）；`verification.md` 写「交付」变更说明与状态表；提交 `321ef7f`；推送/PR/合并/发布未做（待用户同意） | 阶段 7 |
| S10-7 | 沉淀与归档 | 写 `knowledge.md`、归档需求目录、更新基线、roadmap 标已完成并提交 | vr-spec-archive、vr-test-baseline | 已完成：`knowledge.md`（含 W2/W4/R6 口径与失败尝试）；`git mv` 归档到 `.viberigor/changes/archive/2026-12-24-task-recovery/`；`baseline.md` 刷新为 337 测试/typecheck/lint 0、`make` 离线已知失败、新增 `task-recovery` 人工验收缺口；`roadmap.md` 第 6 项「已完成」；执行段 10 关闭 | 执行段 11 `portable-package` 阶段 1 |

- `2026-12-24 23:50 +08:00` `S10-6`：阶段 6 规格同步与交付说明提交 `321ef7f`；`check-commit-msg --range 1f98bed..HEAD` 退 0。
- `2026-12-24 23:55 +08:00` `S10-7`：写入 `knowledge.md`；归档需求目录到 `.viberigor/changes/archive/2026-12-24-task-recovery/`；刷新 `baseline.md` 与 `roadmap.md`；阶段 7 提交并关闭执行段 10。

- `2026-12-24 23:31 +08:00` `S10-5-1`：`vr-spec-verify` 第 1 轮报告写入 `verification.md`（6 CRITICAL、5 WARNING、5 SUGGESTION）；回阶段 4 修复并提交 `6d50607`、复查报告与测试名统一提交 `b007693`；第 2 轮复查无 CRITICAL，通过。
- `2026-12-24 23:45 +08:00` `S10-5-2` `S10-5-3`：代码审查报告写入 `verification.md`「审查」节；R1 修复提交 `d69f228`（8 文件），相关 4 文件 61/61、全量 337/337、typecheck/lint 退 0；审查通过。

## 执行段 11

- 类型（首版建设）：首版建设。

- 目标与范围：交付 `roadmap.md` 第 7 个变更 `portable-package`：Electron Forge Windows zip 便携构建、应用图标与产品名、包内容只含 `resources/processing-rules` 与必要静态资源、离线可复现打包验证入口、干净 Windows 运行验收与 `bili23` 缺失指引。

- 关联需求或任务编号、需求目录：`portable-package`（架构已确认交付形态，不新增 PRD 核心能力）；`.viberigor/changes/portable-package/`。

- 任务等级（L0–L4）：L2（C2/R2，提案已按推荐定级）。

- 开始时间：2026-12-24 23:56:00 +08:00。

- 结束时间：待定。

### 计划文件清单

- 输入：`prd.md` R3 与「约束与依赖」、`architecture.md`「Electron Forge zip maker」「兼容约束与已确认的决策」、`roadmap.md` 第 7 项、`forge.config.mjs`、`package.json`、`scripts/forge.mjs`、`src/main/window.ts`、`src/renderer/index.html`、`resources/processing-rules/`、`baseline.md`（337/337）、归档 `knowledge.md`。
- 阶段 1：`.viberigor/changes/portable-package/change.yaml`、`proposal.md`、`roadmap.md` 第 7 项状态。
- 阶段 2：`.viberigor/changes/portable-package/design.md`。
- 阶段 3：`.viberigor/changes/portable-package/specs/`、`tasks.md`。

### 步骤

| S11-1 | 需求与分级 | 范围、验收条件、等级与影响清楚，门禁通过后提交 | vr-spec-propose | 已完成：按 roadmap 第 7 项与 PRD/架构写 `change.yaml`、`proposal.md`（L2，新能力 `portable-package`，MODIFIED `desktop-app-shell`、`bili23-download`，8 条 AC）；`roadmap.md` 第 7 项标“进行中”；按用户已授权“完成全部、推荐优先”自动推进 | 阶段 2 方案 |
| S11-2 | 方案 | `design.md` 经工程评审并处理问题，写清决策、影响、兼容、回归、回退与检查点 | vr-critique | 已完成：独立子 agent 评审结论“有条件通过”（M1 ignore 误伤 `package.json`、M2 未声明 `cross-zip` 回退、M3 文案提“安装”、M4 README 无 AC 落点；S1–S10）；已修订 design（ignore 根白名单正则、去掉第二套打包实现、文案改“重新解压或重新下载”、`PROCESSING_RULES_FILES` 取镜像键、不新增 `productName` 防 `userData` 漂移、打包测试 `VIDEO2KNOWLEDGE_PACKAGING=1` 门控）并补齐 proposal 占位 | 阶段 3 规格与任务 |
| S11-3 | 规格与任务 | 每个能力规格变更有 SHALL/MUST 与场景；`tasks.md` 可验证、依赖无环、覆盖 AC | vr-spec-propose、vr-task-breakdown | 已完成：`specs/portable-package/spec.md`（4 需求）、`specs/desktop-app-shell/spec.md`、`specs/bili23-download/spec.md` 与 `tasks.md`（2 组 8 任务，CP1 在 1.4、CP2 在 2.4）写入 | 阶段 4 开发 |
| S11-4 | 开发 | 按 `tasks.md` 逐任务测试先行实现，每任务 Verify 后记录 `verification.md` 并提交；CP1/CP2 通过 | vr-implement | 已完成：1.1 `ba584f5`、1.2 `4207b9f`、1.3 `e6b33e8`（离线 `npm run make` 成功，zip 78 条目/asar 15 条目，禁入项 0 命中）、1.4 `5a0b8fc`（解压冒烟 exe 存活）、2.1 `424430b`、2.2 `8e58e94`、2.3 `0841d23`、2.4 `2252090`；全量 352 passed/2 skipped（31 文件），门控 `VIDEO2KNOWLEDGE_PACKAGING=1` 2 passed/1 skipped，lint/typecheck 退 0 | 阶段 5 验证与审查 |
| S11-5 | 阶段 5 验证与审查 | 规格一致、六类验证、独立代码审查、QA 与 AC 证据写入 `verification.md` | vr-spec-verify、vr-code-review、vr-verify-done | 已完成：规格一致无 CRITICAL；独立子 agent `ses_d5714c4a7ffe6gmZCSIcEedkIZ` 审查 `ad14f66..HEAD` 报 0 CRITICAL/若干 WARNING，修复 W1–W8/W10/W12（`normalizeUserAgent`、门控测试 `beforeAll` 与 `taskkill exit 0`、asar 精确白名单、`missing` basename、入口判断改 `fileURLToPath`），W9 日志级取舍交用户；门控 `VIDEO2KNOWLEDGE_PACKAGING=1 npm test -- --run tests/integration/portable-package.test.ts` 3 passed/1 skipped，全量 353 passed/3 skipped，lint/typecheck 退 0；AC1–AC8 证据与干净 Windows 人工清单写入 `verification.md` | 阶段 6 同步规格 |
| S11-6 | 交付 | 规格同步→变更说明→提交→（推送/PR 需用户同意） | vr-spec-sync、vr-git | 已完成：新建 `.viberigor/specs/portable-package/spec.md`（4 需求 11 场景）；合并 `.viberigor/specs/desktop-app-shell/spec.md` 的 `Local application shell starts`（4 场景）与 `.viberigor/specs/bili23-download/spec.md` 的 `Environment probe records version and credential precheck`（4 场景）；`verification.md` 写规格同步报告、变更说明与交付状态（PR/合并/发布未做：未获当次同意）；`manifest.mjs verify` 通过；规格同步提交 `a816ae6` | 进入阶段 7 |
| S11-7 | 沉淀与归档 | `knowledge.md`、归档需求目录、刷新 `baseline.md`、关闭执行段 | vr-spec-archive | 已完成：写 `knowledge.md`；`git mv` 归档到 `.viberigor/changes/archive/2026-12-25-portable-package/`；`baseline.md` 刷新为基于 `a816ae6`（353 passed/3 skipped，离线 `make` 通过，已知失败仅并行 `out/` 噪音）；`roadmap.md` 第 7 项改「已完成」；执行段 11 关闭 | 无（首版 7 项全部完成；推送/PR/合并/发布待用户当次同意） |

### 事件历史

- `2026-12-24 23:56 +08:00` `S11-1`：执行段 10 归档提交 `9211452` 后按 roadmap 开启第 7 个变更 `portable-package`，阶段 1 文件与 roadmap 更新写入；进入阶段 2。
- `2026-12-25 00:05 +08:00` `S11-2`：写 `design.md`；独立工程评审子 agent `ses_d5734e363ffeOqgi96zHSz5jz8` 结论“有条件通过”（M1–M4、S1–S10），修订 design/proposal 后写阶段 3 规格与任务清单。
- `2026-12-25 00:20 +08:00` `S11-3`：规格变更与 `tasks.md` 写入并提交 `b2ca4dc`；进入阶段 4。
- `2026-12-25 00:40 +08:00` `S11-4`：任务 1.1–2.4 全部完成并提交；CP1（1.4）与 CP2（2.4）通过；进入阶段 5。
- `2026-12-25 01:15 +08:00` `S11-5`：阶段 5 完成——规格一致性核对通过（无 CRITICAL）；独立代码审查子 agent `ses_d5714c4a7ffe6gmZCSIcEedkIZ` 报 0 CRITICAL/若干 WARNING，已修复 W1–W8/W10/W12 并重跑门控 `npm test` 3 passed/1 skipped、全量 353 passed/3 skipped、lint/typecheck 退 0、提交信息与 manifest 通过；`verification.md` 补齐规格一致性、六类验证、审查、QA、AC1–AC8 与干净 Windows 人工清单；进入阶段 6。
- `2026-12-25 01:20 +08:00` `S11-6`：阶段 5 修复提交 `84643da`；`vr-spec-sync` 新建 `.viberigor/specs/portable-package/spec.md` 并合并 `desktop-app-shell`、`bili23-download` 两条修改需求，写同步报告与「交付」节；提交 `a816ae6` 后进入阶段 7。
- `2026-12-25 01:25 +08:00` `S11-7`：写 `knowledge.md`；需求目录 `git mv` 归档到 `.viberigor/changes/archive/2026-12-25-portable-package/`；刷新 `baseline.md`（基于 `a816ae6`）与 `roadmap.md` 第 7 项「已完成」；执行段 11 关闭，首版 7 项全部完成。

## 执行段 12

- 类型（接入／升级／前置阶段／首版建设／任务）：任务（增量功能，首版之后的新需求）。

- 目标与范围：交付 `task-title-and-worker-timeout`：任务列表以视频标题标识已解析任务（未解析时回退 BV 号），`utilityProcess` 阶段作业有启动失败与超时兜底，环境检查给出可操作的 B 站登录与配置指引。

- 关联需求或任务编号、需求目录：`task-title-and-worker-timeout`；已归档到 `.viberigor/changes/archive/2026-12-25-task-title-and-worker-timeout/`。

- 任务等级（L0–L4）：L3（C3/R3，用户确认按推荐一口气完成）。

- 开始时间：2026-12-25 14:45 +08:00。

- 结束时间：2026-12-25 16:00 +08:00。

### 计划文件清单

- 输入：`.viberigor/specs/local-task-workspace/spec.md`、`.viberigor/specs/bili23-download/spec.md`、`src/renderer/task-panel.ts`、`src/main/index.ts`、`src/external/bili23-client.ts`、`src/shared/download-contracts.ts`、现场 `task.json`/`task.lock` 与真机 `bili23` 计时。

- 阶段 1：`.viberigor/changes/task-title-and-worker-timeout/change.yaml`、`proposal.md`。

### 步骤

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S12-1 | 需求与分级 | 范围、验收条件、等级与影响清楚，用户确认 | vr-spec-propose | 已完成（用户授权一口气完成，按推荐执行） | 已写 `change.yaml`、`proposal.md`（6 条 AC，L3），提交 `2f5355d` | 阶段 2/3 |
| S12-2 | 方案 | 设计、独立评审与规格/任务清单 | vr-spec-propose / vr-critique | 已完成 | `design.md`（D1–D4）、3 份规格变更、`tasks.md`，提交 `7570d16` | 阶段 4 |
| S12-3 | 实现 | 1.1 标题回填；2.1 worker 超时与启动失败兜底；2.2 环境登录指引 | vr-implement | 已完成 | 提交 `be7c0b1`、`a7bd405`、`3c87452`、`74318bf`；`npm run lint`/`typecheck` 退 0 | 阶段 5 |
| S12-4 | 验证与审查 | 规格一致性、全量测试、独立代码审查与修复 | vr-spec-verify / vr-code-review | 已完成 | `npm test -- --maxWorkers=1 --testTimeout=30000` 375 passed / 3 skipped；`npm run make` 退 0；独立审查补 3 个回归用例（14/14） | 阶段 6/7 |
| S12-5 | 规格同步与归档 | 合并正式规格、写验证与经验、归档需求目录 | vr-spec-sync / vr-spec-archive | 已完成 | 提交 `83f43fd`、`d728442`、`67dc241` 及修复提交 | 关闭 |

### 事件历史

- `2026-12-25 14:35 +08:00` 诊断：用户反馈任务命名与执行流程慢；现场 `task.json` 停在 `environment` `running`（attempt 2，startedAt 06:31:39Z，超过 11 分钟），`task.lock` 的 `ownerPid 20912` 存活，无 `bili23.exe` 或 worker 子进程；真机 `bili23 --version` 3.17s、`config path` 3.00s；`C:\Users\ThinkPad\AppData\Local\Bili23-Downloader\Bili23-Downloader\` 缺 `config.json`/`cookie.json`；B 站 API 可返回标题「【漫士】宇宙中找不到外星人，意味着我们的未来很危险」。根因：`src/main/index.ts:86-155` 的 `runJob` 只监听 `message`/`exit`，无超时与 fork 异常兜底，worker 无响应时 Promise 永久 pending，阶段与锁永久 `running`。
- `2026-12-25 14:45 +08:00` 用户确认「两项都修（推荐）」与「加登录指引（推荐）」，并授权「一口气完成任务，有需要选择的按推荐来」；建立执行段 12，连续完成阶段 1–7。
- `2026-12-25 16:00 +08:00` 交付完成：规格同步到 `.viberigor/specs/`，需求目录归档到 `.viberigor/changes/archive/2026-12-25-task-title-and-worker-timeout/`；全量串行测试 375 passed / 3 skipped，`npm run lint`、`npm run typecheck`、`npm run make`、提交信息检查与技能清单校验均通过；用户待办为手动执行 `bili23 --no-color login qr` 初始化配置并扫码登录。




## 执行段 13

- 类型：任务（增量功能，首版之后的新需求）。
- 目标与范围：交付 `bili23-login-ui`：客户端内一键拉起 `bili23 --no-color login qr`，展示二维码/输出，支持取消与 180s 超时，登录结束后仅检查 `cookie.json` 是否存在。
- 关联需求目录：已归档到 `.viberigor/changes/archive/2026-12-25-bili23-login-ui/`。
- 任务等级：L2（C2/R2，用户确认按推荐一口气完成）。
- 开始时间：2026-12-25 16:10 +08:00；结束时间：2026-12-25 17:55 +08:00。

### 步骤

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 |
|---|---|---|---|---|---|
| S13-1 | 需求与分级 | 用户选择「一键拉起登录（推荐）」，范围、验收条件与 L2 分级确认 | vr-spec-propose | 已完成 | change.yaml、proposal.md |
| S13-2 | 方案 | design.md、spec delta、tasks.md | vr-spec-propose | 已完成 | design.md、specs/bili23-login-ui/spec.md、tasks.md |
| S13-3 | 实现 | 登录契约/运行器、login-worker、IPC/preload、渲染器面板、构建入口与白名单 | vr-implement | 已完成 | 交付提交 8d1d750；定向测试 91 passed；lint/typecheck 退 0 |
| S13-4 | 验证与审查 | 全量测试、构建、边界与安全测试 | vr-spec-verify | 已完成 | 全量 412 passed / 3 skipped（35 文件）；npm run make 退 0 |
| S13-5 | 规格同步与归档 | 正式规格与归档 | vr-spec-sync / vr-spec-archive | 已完成 | .viberigor/specs/bili23-login-ui/spec.md；归档至 archive/2026-12-25-bili23-login-ui/ |

### 事件历史

- 2026-12-25 16:10 +08:00 用户确认「一键拉起登录（推荐）」，要求按推荐一口气完成。
- 2026-12-25 17:25 +08:00 全量测试首次运行失败 3 项：bili23-login-runner.test.ts 类型/断言、external-boundary.test.ts（src/main/index.ts 残留 node:child_process 字样）、task-lock.test.ts 偶发；修复后全量 412 passed。
- 2026-12-25 17:55 +08:00 交付完成，归档并提交。

## 执行段 14

- 类型：功能变更（登录扫码二维码展示方式改造，方案 A）。
- 目标与范围：用户反馈登录面板 ASCII 二维码不可扫；按所选方案 A，worker 直连 B 站登录接口 generate/poll，渲染层用 qrcode 包画内联 SVG 二维码，补状态机（等待扫码/已扫码待确认/已过期可刷新/成功/失败），成功后 worker 写 cookie.json（与 bili23 同格式）。同步放宽规则中“外部 bili23 只走命令行”“不读取 Cookie”两条口径（登录例外 + 允许写入本次所得 Cookie）。
- 需求目录：已归档 `.viberigor/changes/archive/2026-12-25-bili23-login-qr-svg/`。
- 流程级别：L2（C2/R2），用户确认提案与实现。
- 开始时间：2026-12-25 19:40 +08:00，完成时间：2026-12-25 20:30 +08:00。

### 步骤

| 步骤 ID | 阶段 | 动作（做了什么） | 对应 Skill | 状态 | 产物或验证证据 |
|---|---|---|---|---|---|
| S14-1 | 提案与设计 | 写 change.yaml / proposal / design / spec delta / tasks；用户确认 qrcode 依赖与代理隧道方案 | vr-spec-propose | 已完成 | `change.yaml`、`proposal.md`、`design.md`、`specs/bili23-login-ui/spec.md`、`tasks.md` |
| S14-2 | 实现 | 1.1 契约扩展；1.2 bili-login-client（generate/poll/cookies/原子写文件/代理隧道）；2.1 worker 重写；2.2 runner 状态；2.3 IPC bili:loginRefresh + preload refreshBiliLogin；3.1 qrcode 依赖；3.2 login-panel SVG + 状态 + 倒计时 + details 日志 | vr-implement | 已完成 | 提交见 git log；单测 427 passed |
| S14-3 | 验证与归档 | 全量测试、lint、typecheck、make、打包测试；实测直连与代理隧道 generate；归档 | vr-verify-done / vr-spec-archive | 已完成 | verification.md；`archive/2026-12-25-bili23-login-qr-svg/` |

### 事件历史

- 2026-12-25 20:18 +08:00 代理隧道实测 412：`https.request` 自定义 `createConnection` 需 `agent: false`，已修并复测 200。
- 2026-12-25 20:12 +08:00 打包 asar 出现共享块 `login-contracts-*.cjs` 与 `rolldown-runtime-*.cjs`，已加入 asarAllowedEntry 白名单。
- 2026-12-25 20:30 +08:00 全量 427 passed / 3 skipped，lint/typecheck/make/打包测试通过，归档并提交。

## 执行段 15

- 类型：缺陷修复（登录面板二维码不显示）。
- 根因：Electron `utilityProcess` 的 `process.parentPort` 以 `{ data, ports }`（MessageEvent 风格）信封派发 `message` 事件，而 `src/worker/bili23-login-worker.ts` 直接把参数当命令对象（`command.kind`），`start` 命令被丢弃，二维码 `qr` 事件从未产生；面板停在 `starting`（按钮置灰、显示取消登录、无二维码）。阶段 worker 存在同源隐患。
- 修复：`bili23-login-worker.ts` 新增 `unwrapUtilityPortMessage` 解包 `{ data, ports }`（同时兼容裸消息的测试假端口）；`stage-worker.ts` 的 `message` 监听同样解包。补单测覆盖信封形态（`tests/unit/bili23-login-worker.test.ts`、`tests/unit/stage-worker.test.ts`）。
- 验证：单元测试 22 passed（两文件）；`npm run lint`、`npm run typecheck` 通过；`npm run make` 重新打包；用 Playwright 启动打包后的 `video2knowledge.exe` 实际点击「登录 B 站」，面板进入 `phase: waiting`，显示 220×220 内联 SVG 二维码与 179 秒倒计时。
- 遗留：尚未提交/推送（推送、PR、合并、发布需用户当次明确同意）。

## 执行段 16

- 类型：缺陷修复（扫码登录成功后报「写入 cookie.json 失败：登录结果缺少 SESSDATA」）。
- 需求目录：`.viberigor/changes/bili23-login-crossdomain-cookies/`（实现完后归档到 `.viberigor/changes/archive/2026-12-25-bili23-login-crossdomain-cookies/`）。
- 任务等级：L2（C2/R2）。起点 `e7d009d`。
- 根因：B 站 2026-08 起 WEB 扫码登录成功响应的 `data.url` 从带 `SESSDATA=` 查询参数的链接改为 `https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=...` 一次性票据链接；`poll` 响应不带 `Set-Cookie`，cookie 需带浏览器 UA 请求 crossDomain 链接后从 `Set-Cookie` 响应头读取。`pollQrCode` 只做 URL 解析得到 `{}`。
- 修复：`src/external/bili-login-client.ts`：`BiliLoginHttpResponse` 增加可选 `setCookie`，`requestOnce` 收集 `set-cookie`；新增 `parseSetCookieHeaders`/`fetchCrossDomainCookies`（仅 `passport.bilibili.com`/`passport.biligame.com` 的 HTTPS 链接；412 → `BILI_LOGIN_RISK_CONTROL`，非 2xx → `BILI_LOGIN_HTTP_ERROR`）；`pollQrCode` 成功分支在 `data.url` 不含 `SESSDATA=` 时兑换 crossDomain 链接。`tests/unit/bili-login-client.test.ts` 新增 4 个用例。
- 验证：`tests/unit/bili-login-client.test.ts` + `tests/unit/bili23-login-worker.test.ts` 22 passed；全量 37 files / 433 passed / 3 skipped；`npm run lint`、`npm run typecheck`、`npm run make` 退出 0；打包版 Playwright 实测点击「登录 B 站」进入 `data-phase="waiting"` 并显示 220×220 SVG 二维码。
- 规格同步：`.viberigor/specs/bili23-login-ui/spec.md` 更新 `Cookie file is written in bili23 format` 与 crossDomain 场景。
- 遗留：真机扫码确认后的 crossDomain 兑换与 cookie.json 生成需用户手动确认；推送/PR/合并/发布需用户当次明确同意。
- 提交：修复 `adfb530`，归档 `bf74e52`；变更目录已归档到 `.viberigor/changes/archive/2026-12-25-bili23-login-crossdomain-cookies/`。

## 执行段 17

- 类型：缺陷修复（crossDomain 兑换后真机报「轮询扫码状态失败：B 站登录接口返回 HTTP 302。」）。
- 需求目录：`.viberigor/changes/bili23-login-crossdomain-redirect/`（实现完归档）。
- 任务等级：L2。起点 `02774e7`。
- 根因：有效 crossDomain 票据返回 302（跳转 `https://www.bilibili.com`），cookie 在 302 响应本身的 `Set-Cookie` 头；`fetchCrossDomainCookies` 只接受 2xx，且生产路径 `requestJson` 对非 2xx 先抛 `BILI_LOGIN_HTTP_ERROR` 并丢弃 `setCookie`。
- 修复：`BiliLoginRequestOptions` 增加可选 `acceptRedirectStatus`；`requestJson` 在该选项下接受 3xx 并透传 `setCookie`；`fetchCrossDomainCookies` 传 `acceptRedirectStatus: true`、接受 2xx/3xx 解析 `Set-Cookie`，不跟随跳转。`tests/unit/bili-login-client.test.ts` 覆盖 302 兑换与 `requestJson` 302 透传/默认拒绝。
- 验证：两单测文件 23 passed；全量 37 files / 434 passed / 3 skipped；`npm run lint`、`npm run typecheck`、`npm run make` 退出 0。
- 规格同步：`.viberigor/specs/bili23-login-ui/spec.md` 更新 crossDomain 场景接受 2xx/3xx、不跟随跳转。
- 遗留：真机扫码确认后的 `cookie.json` 生成需用户手动确认；推送/PR/合并/发布需用户当次明确同意。

## 执行段 18

- 类型：缺陷修复（环境检查 `CONFIG_ERROR`；登录成功面板仍显示空白二维码卡片与倒计时）。
- 需求目录：`.viberigor/changes/bili23-config-auto-init/`（实现完归档）。
- 任务等级：L2。起点 `a38e5ff`（工作区含未提交面板修复）。
- 根因（环境检查）：`Bili23Client.probeEnvironment()` 要求 `config.json` 存在；bili23 3.0.0 的 `Config` 只在 `config set` 等保存操作时写 `config.json`，`login qr` 只写 `cookie.json`，所以页面提示的 `bili23 --no-color login qr` 无法初始化配置。现场 `cookie.json` 已写入（22:31），`config.json` 缺失。
- 根因（面板）：`layout()` 成功分支先清空倒计时，随后旧 `state.qrUrl`/`expiresAt` 逻辑又把倒计时写回并显示空白 `qrCard`；`refreshCredentials` 还覆盖了成功状态文案。
- 修复：
  - `src/external/bili23-client.ts`：`config.json` 缺失时先运行 `bili23 --no-color config set video_quality_id 80` 自动初始化；失败或仍缺失才报 `CONFIG_ERROR`。
  - 本机已执行该命令生成 `%LOCALAPPDATA%\Bili23-Downloader\Bili23-Downloader\config.json`（811 字节）。
  - `src/renderer/login-panel.ts`：成功时隐藏二维码卡片、停止并清空倒计时、调用凭据检查时不覆盖成功文案。
  - 单测：`tests/unit/bili23-client.test.ts` 覆盖自动初始化与失败；`tests/unit/renderer-login-panel.test.ts` 覆盖成功面板状态。
  - 规格同步：`.viberigor/specs/bili23-download/spec.md`、`.viberigor/specs/task-title-and-worker-timeout/spec.md`、`.viberigor/specs/bili23-login-ui/spec.md`。
- 验证：单测 35 + 5 passed；全量 37 files / 435 passed / 3 skipped（重跑）；`npm run lint`、`npm run typecheck`、`npm run make` 退出 0；真实 `probeEnvironment()` 返回 `{ ok: true, version: '3.0.0', cookieConfigured: true }`。
- 遗留：需用户用新打包版重启应用后在任务面板点「重试」确认环境检查通过；推送/PR/合并/发布需用户当次明确同意。

## 执行段 19

- 类型：缺陷修复（解析链接阶段 `LINK_PARSE_FAILED`）。
- 需求目录：`.viberigor/changes/bili23-wbi-keys/`（实现完归档到 `.viberigor/changes/archive/2026-12-26-bili23-wbi-keys/`）。
- 任务等级：L2。起点 `af145e1`。
- 现场排查：任务 `20261225T150939-BV14TUozyEh8-p1` 的 environment 成功，link 尝试 2 失败 `LINK_PARSE_FAILED`。`bili23 login status` 显示已登录，cookie.json 存在（仅 4 字段）；`config.json` 缺 `img_key`/`sub_key`。原始 `bili23 --no-color parse "https://www.bilibili.com/video/BV14TUozyEh8?p=1" --json` 退出 4，traceback 指向 `util/parse/parser/base.py:48 enc_wbi` 的 `config.get("img_key") + config.get("sub_key")` 为 `None + None` 抛 `TypeError`。实际接口：带 cookie `nav` HTTP 200 code 0 isLogin true；按 WBI 签名请求 `wbi/view` HTTP 200 code 0（标题正常，duration 2985，pages 1）；视频页 HTTP 200 标题正确。无 cookie 的 `nav` 也返回 wbi_img（code -101）。写入 nav 返回的 WBI key 后，`bili23 parse` 对目标任务退出 0 并输出合法 JSON。
- 根因：`Bili23Client.parseLink()`/`downloadEpisode()` 直接调用 bili23，未保证 bili23 3.0.0 需要的 WBI key 已写入 `config.json`；bili23 的 ParseError(4) 被映射为 `LINK_PARSE_FAILED`，界面提示误导。
- 修复：
  - 新增 `src/external/bili-wbi-client.ts`：无 cookie 请求 `https://api.bilibili.com/x/web-interface/nav`（`skipBilibiliCodeCheck` 放行 -101），从 `data.wbi_img.img_url`/`sub_url` 提取 32 位 `img_key`/`sub_key`。
  - `src/external/bili-login-client.ts`：`BiliLoginRequestOptions` 增加可选 `skipBilibiliCodeCheck`。
  - `src/external/bili23-client.ts`：`parseLink()`/`downloadEpisode()` 调用前经 `config path` 定位 `config.json`，把 WBI key 以原子替换合并写回（保留其它字段，不碰 `cookie.json`）；key 相同时不写；获取或写失败保留现有配置并继续调用 bili23。`probeEnvironment` 缓存 config path。
  - 单测：`tests/unit/bili23-client.test.ts` 新增 WBI key 写入/刷新/失败回退 3 个用例；新增 `tests/unit/bili-wbi-client.test.ts` 2 个用例。
  - 规格同步：`.viberigor/specs/bili23-download/spec.md` 新增 `WBI keys are refreshed before parse and download` 需求与 3 个场景。
- 范围确认（vr-clarify）：用户选择「先只交付解析修复」。下载素材阶段 bili23 3.0.0 `download` 必然退出 4（空 `video_qualities` 触发 `ParseError`，`_run_download` 占位）记为范围外问题 `I-001`（`.viberigor/issues.md`），待提交状态，不在本次修复。
- 验证：相关单测 44 passed；真实环境临时用例（先删真实 config.json 的 key 再跑 `new Bili23Client().parseLink('.../BV14TUozyEh8?p=1',1)`）通过并写回 32 位 key；全量 38 files / 440 passed / 3 skipped；`npm run lint`、`npm run typecheck`、`npm run make` 退出 0；打包产物更新到 `out/video2knowledge-win32-x64/video2knowledge.exe`。
- 遗留：用户用新打包版重启后重试「解析链接」验证通过；material 阶段需另开任务处理 `I-001`；推送/PR/合并/发布需用户当次明确同意。

## 执行段 20

- 类型：缺陷修复 + 最小架构调整（material 阶段 `bili23 download` 占位实现导致失败，改为应用内 B 站 API 下载）。
- 需求目录：`.viberigor/changes/bili23-material-downloader/`（实现完归档到 `.viberigor/changes/archive/2026-12-26-bili23-material-downloader/`）。
- 任务等级：L3（C3/R3，涉及 material 核心链路与 Cookie 信任边界；方案已由用户确认）。起点 `36e881c`。
- 现场：任务 `20261225T150939-BV14TUozyEh8-p1` link attempt 3 成功（AI幼儿园教程，2021s），material attempt 1 失败 `LINK_PARSE_FAILED`。`bili23 --no-color download ... --dry-run` 退出 4、无输出；源码 `_shared.py:96` 固定返回空 `video_qualities`/`audio_qualities`，`quality_selector.py:149` 抛 ParseError，`download.py:128` `_run_download` 仅占位引用 `Downloader`。带 cookie 探查 API：view code 0 cid=44626283686；playurl qn=80/fnval=4048 code 0 返回 1080P DASH（id 80 avc1 + audio 30280）与 `ai-zh`/`ai-ja` 字幕；本机 ffmpeg 8.0.1 可用。
- 方案确认：用户选择「应用内实现下载」——允许 `src/external` 层读取 `cookie.json` 仅作 B 站 API 认证，不显示/记录/导出 Cookie 值，主进程与 renderer 不接触。
- 实现：
  - 新增 `src/external/bili-material-client.ts`：读取 config 同目录 cookie（仅 `api.bilibili.com` 请求带 Cookie）；WBI 签名 view 定位 page/cid；playurl（qn=80, fnval=4048）选最高 ≤80 视频（优先 avc1）与最高音频；媒体下载仅允许 HTTPS Bilibili 主机并支持 backupUrl 回退（不带 Cookie）；ffmpeg 合并 `video.mp4`；`x/player/v2` 字幕转 `ai-<lang>.srt`/`human-<lang>.srt`；生成 `video.nfo`；错误映射 CREDENTIALS_REQUIRED/NETWORK_ERROR/EPISODE_NOT_FOUND/FFMPEG_MISSING/DISK_FULL/DOWNLOAD_FAILED/CONFIG_ERROR；`killChild()` 中止 HTTP/ffmpeg。
  - 新增 `src/external/bili-media-download.ts`：支持 HTTPS 代理 CONNECT、重定向次数限制、主机白名单的流式下载器。
  - `src/external/bili-wbi-client.ts`：新增 `encodeWbiParams`（WBI 签名与时间戳）。
  - `src/external/bili23-client.ts`：移除 bili23 `downloadEpisode`，公开 `resolveConfigPath()`。
  - `src/worker/stage-worker.ts`：生产入口组合 `Bili23Client` 与 `BiliMaterialClient`；`killChild` 同时终止两者。
  - 单测：新增 `tests/unit/bili-material-client.test.ts`（9 用例）与 `tests/unit/bili-media-download.test.ts`；更新 `bili-wbi-client.test.ts`（WBI 向量）与 `bili23-client.test.ts`（移除 download 旧断言）。
  - 规格/文档同步：`.viberigor/specs/bili23-download/spec.md`、`.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/artifacts/project/product/prd.md`、`.viberigor/rules/project.md`；`.viberigor/issues.md` 的 `I-001` 标记已修复（bili23-material-downloader）。
- 验证：相关单测通过；真实环境临时用例下载 `BV1GJ411x7h7?p=1` 成功（7.5s，video.mp4 75,234,071 字节、ai-zh.srt 1,364 字节、video.nfo 417 字节）；全量 40 files / 447 passed / 3 skipped（首轮 `task-lock.test.ts` 已知 flaky 失败，重跑通过）；`npm run lint`、`npm run typecheck`、`npm run make` 退出 0；打包产物更新到 `out/video2knowledge-win32-x64/video2knowledge.exe`。
- 遗留：用户用新打包版重启后重试目标任务 material 阶段验证完整链路；待用户确认推送/PR/合并/发布。

## 执行段 21

- 类型：功能（任务包提示词一键复制到剪贴板，站点无关，不碰远端 DOM）。
- 需求目录：`.viberigor/changes/task-package-prompt-copy/`（实现完归档到 `.viberigor/changes/archive/2026-12-27-task-package-prompt-copy/`）。
- 任务等级：L2（C2/R2，纯增量）。起点 `afeda42`。
- 方案确认：用户选择「一键复制提示词」并要求对自定义站点同样生效；粘贴发送仍由用户手动完成。
- 实现：
  - 新增 `src/shared/package-prompt-contracts.ts` 与 `src/main/package-prompt.ts`（`loadPackagePrompt` 现读任务包、`composePackagePrompt` 纯函数；错误码 INVALID_TASK_ID/INVALID_CHUNK/TASK_NOT_FOUND/CHUNK_OUT_OF_RANGE/PACKAGE_UNREADABLE）。
  - `src/main/ipc.ts`：新增受信通道 `packagePrompt:get` 与 `clipboard:write`（`IpcDependencies.clipboard` 注入，1 MB 上限，CLIPBOARD_INVALID/TOO_LARGE/UNAVAILABLE）；`src/main/index.ts` 传入 Electron `clipboard`。
  - `src/preload/index.ts`：暴露 `getPackagePrompt`、`copyToClipboard`。
  - 新增 `src/renderer/task-prompt-coordinator.ts`（跨面板共享当前任务+分块数，去重通知）；`task-panel.ts` 增加可选 hooks（openTask/详情加载后通知，`packageChunkCount` 与任务包摘要同口径）；`browser-panel.ts` 在状态行下新增「任务包提示词」区（分块按钮、✓ 会话内标记、区块错误行、无任务占位）；`app.ts` 组装。
  - 规格同步：`browser-workspace` spec 新增任务包提示词需求；architecture.md IPC 通道清单 +2；PRD R8 更新。
- 验证：新增/更新单测与集成用例共 87 相关用例通过；全量 43 files / 468 passed / 3 skipped；`npm run lint`、`npm run typecheck` 退出 0；`npm run make` 首轮因运行中的应用锁定 `out` 目录 EPERM，关闭应用后重跑成功。
- 遗留：用户用新打包版人工验证复制→粘贴→发送链路；待用户确认推送/PR/合并/发布。

## 执行段 22

- 类型：界面改进（浏览器面板头部压缩 + 提示词栏单行化 + 全屏模式）。
- 需求目录：`.viberigor/changes/browser-panel-compact-fullscreen/`（实现完归档到 `.viberigor/changes/archive/2026-12-27-browser-panel-compact-fullscreen/`）。
- 任务等级：L2。起点 `1be56df`。
- 用户反馈与选择：浏览器面板上方 6 行占空间；选择「压缩浏览器头部」「提示词区改紧凑栏（复制下一块推进+完成态折叠+重来）」「网页更大/可全屏」。
- 实现：
  - `src/renderer/browser-panel.ts`：`.browser-header` 合并标题/入口/自定义表单；状态行加 `browser-fullscreen-toggle`；提示词栏改为进度 + `package-prompt-chunk` 小状态块（data-copied）+ `package-prompt-next`（下一个未复制块）+ `package-prompt-reset`（全部复制后显示）；`applyFullscreen()` 写 workspace/root/panel 三处标记，切换时 `reportBounds()`；关闭站点/清除档案/卸载时复位。
  - `src/renderer/styles.css`：紧凑头部与内边距、提示词栏单行样式、`browser-error:empty` 不占行、全屏布局规则（单列全高，隐藏登录条/侧栏/头部工具栏，保留状态行与提示词栏）。
  - 规格同步：`browser-workspace` spec 更新提示词栏场景并新增紧凑头部/全屏需求。
  - 测试：`tests/unit/renderer-browser-panel.test.ts` 重写提示词栏用例并新增全屏/推进/重来/单块点击用例。
- 验证：两个 renderer 测试文件 59 passed；全量第三轮 43 files / 471 passed / 3 skipped（前两轮 task-lock 已知 flaky）；lint、typecheck 退出 0；`npm run make` 关闭应用后成功，已重启新打包版。
- 遗留：用户人工验证布局/提示词推进/全屏；待用户确认推送/PR/合并/发布。

## 执行段 23

- 类型：功能（内置网页提示词包接入完整 v0.6.2 Skill 内容）。
- 需求目录：待阶段 1 建立。
- 任务等级：待阶段 1 确认。
- 起点：`7beb4bf`。
- 状态：阶段 1–7 已完成，执行段 23 已关闭。
- 事件历史：
  - `2026-12-27` `S23-1`：用户确认内置网页提示词接入「适配网页的完整版」v0.6.2 Skill 内容（规则/知识编译规范/report-profiles/v0.6 输出模板/自检清单，去掉或改写 Python 脚本步骤）。
  - `2026-12-27` `S23-1`：用户指出问题在现有提示词功能不全面导致效果差；确认不改变整块复制方式，本次聚焦提示词内容补全。
  - `2026-12-27` `S23-1`：用户确认阅读目标采用默认自动路由（默认系统学习，网页 AI 自动识别内容类型），不加界面模式选择。
  - `2026-12-27` `S23-1`：澄清结论清单经用户回复“ok”认可；已生成 `change.yaml` 与 `proposal.md`，等待阶段 1 门禁确认。
  - `2026-12-27` `S23-1`：用户回复“ok”确认阶段 1 提案；阶段 1 提交 `d75d249`；进入阶段 2。
  - `2026-12-27` `S23-2`：已生成 `design.md`（D1–D6），等待阶段 2 门禁确认。
  - `2026-12-27` `S23-2`：用户要求“一口气实现，选择按默认的”，阶段 2 设计按默认确认；提交 `b150d86`；进入阶段 3。
  - `2026-12-27` `S23-3`：已生成 `subtitle-evidence-package` 与 `browser-workspace` 规格变更及 `tasks.md`（3 个任务）。
  - `2026-12-27` `S23-4`：完成 1.1（提交 `763bd01`）、2.1（提交 `23e40e0`）、3.1（提交 `501b1e0`）；全量 43 files / 473 passed / 3 skipped，lint/typecheck/make 通过。
  - `2026-12-27` `S23-5`：规格一致性 0 CRITICAL/WARNING/SUGGESTION；回归验证通过；启动独立子 agent 审查 `6e678fc..501b1e0`；正式规格已按规格变更同步（待阶段 6 提交）。
  - `2026-12-27` `S23-5`：独立代码审查结论 CRITICAL 0 / WARNING 2 / SUGGESTION 3；全部意见核实成立并修复（旧包 `PACKAGE_VERIFY_FAILED` 消息补「重新生成任务包」并补测试、补全提示词夹具与剪贴板断言、新增旧规则版本包校验与重新生成测试、四规则文件禁用词/绝对路径断言、修正任务 3.1 Files）；定向测试 62 passed，`npm test` 43 files / 475 passed / 3 skipped，lint/typecheck/make 通过；审查表与验收证据已更新。`tests/unit/task-lock.test.ts` 存量计时用例并行运行时偶发失败 2 次，单文件与 `--maxWorkers=1` / 默认并发复跑均通过，未改动该文件。
  - `2026-12-27` `S23-6`：规格同步完成：`subtitle-evidence-package` 与 `browser-workspace` 正式规格已合并规格变更；PRD R6/R8 已回写并注明来源 `task-package-skill-prompt`；`verification.md` 交付节已写规格同步报告与变更说明；提交阶段 6 产物 `7005ea3`。提交信息检查 `6e678fc..HEAD` 通过（`6038f65`/`7005ea3`）。
  - `2026-12-27` `S23-7`：`knowledge.md` 与 `baseline.md`（基于 `7005ea3`，43 files / 475 passed / 3 skipped）已更新；`git mv` 归档到 `.viberigor/changes/archive/2026-12-27-task-package-skill-prompt/`；正式规格两个能力均为已同步；归档目录齐全、3 个任务全部完成，无警告；阶段 7 提交后执行段 23 关闭。

### 步骤表

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S23-1 | 需求与分级 | 范围、验收、等级清楚；用户确认提案 | vr-clarify、vr-spec-propose | 已完成 | 已生成 `change.yaml` 与 `proposal.md`；L2（C2/R2）；用户回复“ok”；提交 `d75d249` | 进入阶段 2 |
| S23-2 | 方案 | 生成 `design.md`，确认规则组织、提示词结构、版本兼容与回退 | vr-spec-propose | 已完成 | 已生成 `.viberigor/changes/task-package-skill-prompt/design.md`；D1–D6：规范内嵌 instructions.md、v0.6 模板适配分块、提示词加自检段、版本升 1.1.0 不迁移旧包；用户“一口气实现，选择按默认的”；提交 `b150d86` | 进入阶段 3 |
| S23-3 | 规格与任务 | 生成规格变更与 `tasks.md`，任务可验证、无循环依赖 | vr-spec-propose | 已完成 | 已生成 `specs/subtitle-evidence-package/spec.md`（MODIFIED 七文件需求）、`specs/browser-workspace/spec.md`（MODIFIED 提示词复制需求）、`tasks.md`（3 个任务，1.1→2.1→3.1）；提交 `6e678fc` | 进入阶段 4 |
| S23-4 | 开发 | 按 `tasks.md` 逐个测试先行、实现、运行 Verify、记录并打勾提交 | vr-implement | 已完成 | 1.1 `763bd01`、2.1 `23e40e0`、3.1 `501b1e0`；全量 473 passed / 3 skipped，lint/typecheck/make 通过 | 进入阶段 5 |
| S23-5 | 回归与审查 | 规格一致性、六类验证、提交信息、独立代码审查和 QA 全部记录并有证据 | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 规格一致性 0 CRITICAL/WARNING/SUGGESTION；独立审查 0 CRITICAL/2 WARNING/3 SUGGESTION 全部修复并补回归测试；`npm test` 43 files / 475 passed / 3 skipped，lint/typecheck/make 通过；QA/验收记录已写 | 提交阶段 5 修复记录并进入阶段 6 |
| S23-6 | 交付 | 正式规格同步、PRD 回写、变更说明与提交 | vr-spec-sync、vr-git | 已完成 | 正式规格已按规格变更同步；PRD R6/R8 已回写；`verification.md` 交付节已写规格同步报告、变更说明与 PR/合并/发布未做原因；提交阶段 6 产物 `7005ea3` | 进入阶段 7 归档 |
| S23-7 | 沉淀与归档 | 写 knowledge.md、归档需求目录、更新 baseline.md 与执行记录并提交 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md` 已写并归档；`baseline.md` 基于 `7005ea3`（43 files / 475 passed / 3 skipped）；`git mv` 归档到 `.viberigor/changes/archive/2026-12-27-task-package-skill-prompt/`；正式规格已同步；阶段 7 提交后执行段 23 关闭 | 无（执行段关闭） |

## 执行段 24

- 类型：界面改进（任务管理界面布局与信息层级优化）。
- 需求目录：无（L1 任务，不建需求目录）。
- 任务等级：L1（C1/R1，仅 renderer 样式与列表选中态，不改 IPC、数据契约与业务行为）。
- 起点：`9bcf404`。
- 用户确认：范围选「布局与信息层级优化（推荐）」；创建表单选「单行紧凑（推荐）」。
- 实现：
  - `src/renderer/task-panel.ts`：创建输入占位改为「输入 BV 号、B 站 URL 或短链」；任务列表项写入 `data-active` 与 `aria-current`，打开/切换任务时重绘列表以移动选中标记。
  - `src/renderer/styles.css`：任务面板内边距 24px→16px；创建按钮内边距收紧；空错误区不占行；任务列表与阶段卡片间距/内边距收紧；选中任务高亮；任务详情与标题间距收紧；阶段次要信息行改为「尝试次数 + 错误码徽标 + 重试按钮」同一行，说明与操作指引紧凑排列，保留全部 `data-testid` 与文本。
  - `tests/unit/renderer-task-panel.test.ts`：新增列表选中态随切换移动的用例。
- 验证：定向 `renderer-task-panel.test.ts` 36 passed；全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 43 files / 476 passed / 3 skipped；`npm run lint`、`npm run typecheck` 退出 0；用 Electron 离屏截图核对 380px 侧栏下表单不截断、7 个阶段一屏可见、失败阶段次要信息为 3 行紧凑布局。
- 未解决：用户本地重启应用后可目视确认新样式；已执行 `npm run make` 成功并重启 `out/video2knowledge-win32-x64/video2knowledge.exe`；推送/PR/合并/发布未做（需用户当次明确同意）。

## 执行段 25

- 类型：功能（任务管理删除/重命名 + B 站分类元数据与筛选查找）。
- 需求目录：`.viberigor/changes/task-management-metadata/`。
- 任务等级：L3（C3/R3，跨存储/IPC/主进程/渲染层，删除任务目录不可恢复，新增外部 B 站接口调用并扩展 `task.json` 持久字段；阶段 2 做工程评审，阶段 4 按检查点分段确认）。
- 起点：`abc8667`。
- 用户确认：
  - 范围：元数据 + 筛选搜索全做，与删除/重命名一起交付。
  - 删除任务：二次确认后彻底删除 `<taskRootPath>/<taskId>` 整个目录；运行中或锁被占用时拒绝并提示。
  - 重命名：`task.json` 新增自定义显示名字段，优先于视频标题；不改目录名、`taskId`、`source.title`；清空恢复默认。
  - 入口：选中任务后在任务列表与「任务阶段」之间显示操作栏；重命名行内输入框，删除先变为确认/取消。
  - 抓取时机：新建任务 link 成功后抓取；旧任务列表加载后后台限并发补齐，不阻塞列表；详情提供「刷新信息」。
  - 列表组织：分区折叠分组 + 搜索筛选；无元数据归入「未分类」。
  - 详情展示：完整信息卡（分区层级、标签、UP 主、发布时间、时长、播放/点赞/弹幕统计、可展开简介）。
  - 接口调研：`view` 返回 `tid`/`tid_v2` 但 `tname`/`tname_v2` 为空，需内置 `tid_v2` 映射表；标签可用 `tag/archive/tags` 或 `view/detail`；匿名调用不发送 Cookie。
- 范围外问题：已记录 `I-002`（bili23 3.0.0 单 P `parse` 抛 `AttributeError`，与本次元数据接口无关）与 `I-003`（既存 `TaskStore.getTask`/`listTasks` 未校验 `isValidTaskId` 与记录 id 一致性，审查发现，未修）。
- 阶段 1：澄清结论清单已获用户确认；已写 `change.yaml` 与 `proposal.md`，门禁已通过并提交 `ad6641f`。
- 阶段 2：六项高风险取舍经用户确认（stage-worker 落点、顶层 `displayName`/`metadata` 契约、3 个 IPC 与错误码、后台补齐并发 1 且失败不自动重试、仅删除受阶段/锁占用限制、五态状态筛选口径）；已写 `design.md`（D1–D9、契约清单、兼容性、回归范围、回滚、3 个检查点、风险）。
- 工程评审（独立子 agent，只读）：首轮 3 项必须解决（1-1 重命名后详情名称落点缺失；1-2 后台元数据写回后已打开信息卡不刷新；1-3 在飞列表响应把已删任务加回）与建议项 1-4/1-5/2-1/3-1/3-2/3-3/4-1/5-1/5-2/6-1 全部修订；复查发现新必须问题 N-1（在飞 `getTask` 详情响应未受 token/epoch 保护，会回退重命名名称或重渲染已删任务详情）及建议项 N-2~N-5，已全部修订（详情请求 token/epoch/`activeTaskId` 保护、刷新失败后回读失败状态、删除失败对账先记 `deletedTaskIds`、空目录删除返回语义、写盘失败 `metadataAttemptedIds` 与 120 秒轮询停止）；最终复查“无必须解决问题、可放行阶段 2 门禁”。
- 阶段 2 门禁：用户回复“确认”通过；阶段 2 已提交 `880bda7`，提交信息检查 `ad6641f..HEAD` 通过。
- 阶段 3：已生成 `.viberigor/changes/task-management-metadata/specs/bilibili-video-metadata/spec.md`（新增 4 条需求）、`.viberigor/changes/task-management-metadata/specs/local-task-workspace/spec.md`（MODIFIED 标题显示需求 1 条、ADDED 删除/重命名/元数据补齐/列表搜索筛选分组/详情信息卡需求 5 条）与 `tasks.md`（5 组 10 个任务：1.1–1.2、2.1–2.3、3.1–3.3、4.1、5.1）；每个任务均有 Files/Steps/Verify，依赖顺序 1.1→1.2→2.1→2.2→2.3→3.1→3.2→3.3→4.1→5.1 无循环。用户授权“一口气完成，自动确认，默认选推荐的方案”，阶段 3 门禁按确认处理并提交 `86d51c1`。
- 阶段 4：任务 1.1 `46a1f56`、1.2 `b259c28`、2.1 `27ee0f0`、2.2 `98e9e9e`、2.3 `e4faf4c`、3.1 `5d6fb52`、3.2 `f59cecd`、3.3 `11475bd`、4.1 `6f7acec`、5.1 `99debe5` 全部完成，逐任务先写失败测试、跑 Verify、记 `verification.md` 并打勾；3 个检查点按用户授权自动确认；文档回写 `architecture.md`、`rules/project.md`、`prd.md` 已完成且正式规格未改。
- 阶段 5：规格一致性核对（任务 10/10、需求 10/10、场景 30/30、设计决定 9/9、规格外行为 0，无 CRITICAL/WARNING/SUGGESTION）；回归中修复新增测试两处稳定性问题 `92815e1`、`648d9ec`；全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 最终 48 文件、564 通过、3 跳过、0 失败，`npm run lint`/`typecheck`/`make` 退出 0，`tools/check-commit-msg.sh --range 86d51c1..HEAD` 退出 0；独立只读子 agent 审查 4 条 WARNING（#1 存量 `TaskStore.getTask`/`listTasks` 路径与记录 id 校验缺口记为 `I-003` 范围外；#2–#4 渲染层切换任务后的刷新/删除/重命名晚到响应已修复并提交 `6ca17d3`，新增 3 项回归测试先失败后通过）；QA 以端到端与 DOM 测试降级替代真实浏览器，`verification.md` 各节已填。
- 阶段 6：规格同步自检发现 `local-task-workspace` 规格变更把 5 条新增需求误置于 `## MODIFIED Requirements`（阶段 3 标题归类笔误），按提案 Capabilities 在不改需求文字前提下补 `## ADDED Requirements` 标题后同步：新建 `.viberigor/specs/bilibili-video-metadata/spec.md`（4 条新增需求，Purpose 原样搬入）；合并 `.viberigor/specs/local-task-workspace/spec.md`（替换 `Task list displays the parsed video title` 1 条修改需求，追加删除/重命名/元数据补齐/列表搜索筛选分组/详情信息卡 5 条新增需求），自检通过、两能力均判定已同步；PRD/架构/规则已在 `6f7acec` 回写并与正式规格一致；`verification.md`“交付”节写入变更说明、规格同步报告与 PR/合并/发布/发布后验证“未做：用户未授权”，范围外问题 `I-002`/`I-003` 保留“待提交”；阶段 6 提交 `81b415c`。\n- 阶段 7：写 `knowledge.md`（modules/tags 已填）；归档前核对变更目录齐全、`tasks.md` 10/10 `[x]`、两能力正式规格均“已一致”（已同步），`git mv` 归档至 `.viberigor/changes/archive/2026-12-27-task-management-metadata/`；`baseline.md` 基于 `81b415c` 更新（全量 48 文件 564 通过 3 跳过 0 失败、lint/typecheck/make 退 0、提交信息检查 `86d51c1..81b415c` 退 0、`manifest.mjs record/verify` 全部 `ok`）；执行段 25 关闭。

### 步骤表

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S25-1 | 需求与分级 | 范围、验收、等级清楚；用户确认提案 | vr-clarify、vr-spec-propose | 已完成 | 澄清结论已确认；已生成 `change.yaml` 与 `proposal.md`；L3（C3/R3）；用户确认后提交 `ad6641f`，提交信息检查通过 | 进入阶段 2 |
| S25-2 | 方案 | 生成 `design.md`，确认删除/重命名契约、元数据模型与接口、列表分组/筛选与后台补齐方案，并做工程评审 | vr-spec-propose、vr-design-options、vr-interface-design、vr-frontend、vr-critique | 已完成 | 六项取舍经用户确认；`design.md` 已生成；独立工程评审首轮 3 必须问题 + 全部建议项修订，复查 N-1 必须问题 + N-2~N-5 建议项修订，最终结论“无必须解决问题、可放行”；用户回复“确认”通过门禁；提交 `880bda7`，提交信息检查通过 | 进入阶段 3 |
| S25-3 | 规格与任务 | 生成规格变更与 `tasks.md`，任务可验证、无循环依赖 | vr-spec-propose | 已完成 | 已生成 `specs/bilibili-video-metadata/spec.md`、`specs/local-task-workspace/spec.md` 与 `tasks.md`（10 个任务，均有 Files/Steps/Verify，依赖无循环）；用户授权一口气完成并自动确认，阶段 3 门禁通过，阶段 3 提交见阶段 4 记录 | 进入阶段 4 |
| S25-4 | 开发 | 按 `tasks.md` 逐个测试先行、实现、运行 Verify、记录并打勾提交；L3 检查点分段确认 | vr-implement | 已完成 | 10/10 任务完成并提交（`46a1f56`…`99debe5`）；3 个检查点按授权自动确认；`tasks.md` 全勾选；`verification.md` 任务验证已记 | 进入阶段 5 |
| S25-5 | 回归与审查 | 规格一致性、六类验证、提交信息、独立代码审查和 QA 全部记录并有证据 | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 规格一致性/回归/审查/QA/验收条件/未覆盖范围已记录；审查 4 WARNING 处理完毕（3 修复 `6ca17d3`，1 范围外 `I-003`）；全量 48 文件 564 通过 3 跳过；提交信息检查退出 0 | 进入阶段 6 |
| S25-6 | 交付 | 正式规格同步、PRD/架构/规则回写、变更说明与提交 | vr-spec-sync、vr-git | 已完成 | 新建 `.viberigor/specs/bilibili-video-metadata/spec.md` 并合并 `.viberigor/specs/local-task-workspace/spec.md`（1 修改 + 5 新增），自检通过、均判定已同步；修正规格变更新增需求小节标题（不改文字）；PRD/架构/规则已回写（`6f7acec`）；`verification.md` 写变更说明与交付状态（PR/合并/发布/发布后验证未做：用户未授权）；提交 `81b415c`，提交信息检查通过 | 进入阶段 7 |
| S25-7 | 沉淀与归档 | 写 knowledge.md、归档需求目录、更新 baseline.md 与执行记录并提交 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md` 已写；`git mv` 归档至 `.viberigor/changes/archive/2026-12-27-task-management-metadata/`；`baseline.md` 基于 `81b415c` 更新（48 文件 564 通过/3 跳过、lint/typecheck/make/提交信息/manifest 全通过）；manifest 重记规则与架构哈希；执行段 25 关闭 | 回到阶段 1（等待下一个变更或推送/PR 授权） |

## 执行段 26

- 类型：界面样式调整（参考 B 站设计系统风格调整页面布局）。
- 需求目录：无（L1 任务，不建需求目录）。
- 任务等级：L1（C1/R1，仅调整 `src/renderer/styles.css` 的颜色、字体、圆角、间距与扁平化布局，不改 IPC、数据契约与业务行为）。
- 起点：`7b4cc6a`。
- 实现：
  - 按用户提供设计文档的观测 token 调整：页面底色 `#f1f2f3`、表面 `#ffffff`、前景 `#18191c`、次级 `#61666d`、元数据 `#9499a0`、发丝线 `#e3e5e7`；圆角 4/6/8px；间距 4/8/16；阴影扁平化 `none`；字体栈改为 `-apple-system` 系统族；标题类 15/22、元数据 13/17。
  - `src/renderer/styles.css`：`:root` token 对齐；主按钮与选中态改为中性前景色，不引入推导的品牌色；输入聚焦背景改 `#e3e5e7`；工作区、面板、任务项与阶段卡片的间距/内边距/圆角统一为 4/8/16 与 4/6px；元数据文本改用 `#9499a0`。
- 验证：`npm run lint`、`npm run typecheck` 退出 0；`npm test` 首次默认并发因计时用例偶发失败 1 项（`tests/integration/task-orchestration.test.ts` 的 `refuses a second job while one is running...`），`npm test -- --maxWorkers=1 --testTimeout=30000` 首次 2 项计时用例偶发失败，复跑 48 文件 / 564 通过 / 3 跳过 / 0 失败；本次未改业务代码与测试，`src/renderer` 相关单测全部通过；仅改 CSS，未重跑 `make`。
- 未解决：用户重启应用目视确认新布局；推送/PR/合并/发布未做（需用户当次明确同意）。
- 提交：`ccc1890`（提交信息检查通过）。

## 执行段 27

- 类型：界面改造（B 站风格布局结构与品牌色调整）。
- 需求目录：`.viberigor/changes/bilibili-style-layout/`（L2 任务，阶段 1 待创建）。
- 任务等级：L2（C2/R2，改 renderer DOM 结构与多文件样式，不改 IPC、数据契约与业务行为；待阶段 1 确认）。
- 起点：`ccc1890`。
- 触发：用户对执行段 26 反问「你确定现在是 B 站风格吗」，指出当前仅换 token、结构未变且主按钮改中性黑后更像黑白后台。
- 澄清结论（经用户逐项确认；后续落到 `proposal.md` 对应小节）：
  - Why：现有界面结构仍是原工作台，视觉不像 B 站；本次改为 B 站网页结构并引入品牌色强调。
  - What Changes（用户选方向 2「结构 + 品牌色」、形态 1「工作台外壳 B 站化」、配色 1「粉色主操作，蓝色辅助」）：
    1. 顶部改为 B 站式白色导航栏：放应用标题、登录入口与登录状态；原整行登录面板改为点击入口展开。
    2. 内容区改为浅灰底白色圆角卡片：左侧任务区卡片化（分组/任务列表为紧凑卡片），右侧浏览器面板为白色大卡片，两者仍左右并排。
    3. 品牌色：主操作按钮与当前选中任务强调用 B 站粉 `#fb7299`；链接/次级文字按钮、输入框聚焦描边、运行中状态、进度条用 B 站蓝 `#00aeec`；其余沿用执行段 26 的文档中性色、4/6/8px 圆角、扁平无阴影、系统字体栈。
    4. 只改 `src/renderer/`（`styles.css` 与 `app.ts`、`task-panel.ts`、`browser-panel.ts`、`login-panel.ts` 等 DOM 结构与样式）；不改 IPC、数据契约与业务接口。
  - Existing Behavior To Preserve（用户确认全部保留，无例外）：侧栏折叠/展开；登录面板全部功能（二维码、倒计时、刷新、检查登录状态、取消、日志，接口缺失时隐藏）；任务面板全部操作（创建、搜索、主/子分类筛选、状态筛选、清空、分组折叠、选中切换、重命名、删除确认/取消、阶段重试/取消、元数据刷新/简介展开、结果输入/校验/保存/重试、字幕语言重试、视频删除/跳过）；浏览器面板全部操作（入口打开/移除、自定义 URL、清除档案、关闭站点、状态行、全屏切换、提示词栏复制/推进/重来/详情）；设置故障状态面板；全部现有 `data-testid` 与 renderer 单测。
  - Acceptance Criteria：
    1. 启动应用可见顶部白色导航栏、浅灰底白色卡片、无阴影；点击登录入口展开原登录面板，各项登录功能与 testid 正常。
    2. 任务区卡片化后上述全部任务操作可用，testid 保留。
    3. 浏览器面板卡片化后上述全部浏览器操作可用，testid 保留。
    4. 品牌色只用于约定位置（粉 `#fb7299`、蓝 `#00aeec`），其余颜色为文档中性色，不引入其它品牌色。
    5. `npm run lint`、`npm run typecheck` 退出 0；renderer 单测与全量测试通过（已知计时类偶发失败按基线复跑确认）。
    6. 侧栏折叠仍生效；设置故障面板仍能正常显示。
  - Impact：仅仓库内 renderer 层；无外部系统或调用方受影响。
  - 假设：导航栏高约 48–56px，仅放应用标题和登录入口/状态，不新增全局搜索等功能；任务项不增加封面图，保持紧凑卡片样式（分区/元数据以文字呈现），不引入新图片资源；不新增展示字段或数据。
- 用户确认：用户对澄清结论清单回复「ok」。

### 步骤表

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S27-1 | 需求与分级 | 范围、验收、需保留行为澄清清楚并获用户认可；写 `change.yaml`、`proposal.md` 并确认等级 | vr-clarify、vr-spec-propose | 已完成 | 澄清结论已获用户「ok」并落到 `proposal.md`；已生成 `.viberigor/changes/bilibili-style-layout/change.yaml` 与 `proposal.md`，等级 L2（C2/R2），能力 `bili23-login-ui` 新增 1 条需求；用户已授权「一口气开发完成，按默认推荐来」，阶段 1 门禁按默认确认；阶段 1 提交 `a46c3b8` | 进入阶段 2 |
| S27-2 | 方案 | 生成 `design.md`，写清导航栏/登录浮层/品牌色/卡片化方案、兼容、回归与回退 | vr-spec-propose、vr-frontend | 已完成 | 已生成 `.viberigor/changes/bilibili-style-layout/design.md`（D1–D7、影响分析、兼容、回归范围、回退、风险）；L2 无检查点/未决问题；用户授权自动确认，阶段 2 门禁通过；阶段 2 提交 `4fbd193` | 进入阶段 3 |
| S27-3 | 规格与任务 | 生成规格变更与 `tasks.md`，任务可验证、无循环依赖 | vr-spec-propose | 已完成 | 已生成 `specs/bili23-login-ui/spec.md`（ADDED：Login panel opens from the top navigation bar，2 个场景）与 `tasks.md`（3 个任务：1.1 导航/登录入口、1.2 品牌色与卡片样式、2.1 集成检查；依赖 2.1→1.1/1.2 无循环）；用户授权自动确认，阶段 3 门禁通过；阶段 3 提交 `94278c4` | 进入阶段 4 |
| S27-4 | 阶段 4 任务 1.1 | 顶部导航栏与登录入口展开/收起先写失败测试再实现，保留全部原 testid | vr-implement | 已完成 | 新增测试先失败后通过；renderer 3 文件 94 项通过，lint/typecheck 退出 0；`verification.md` 已记任务 1.1；提交 `d20aebd` | 提交任务 1.1 并执行 1.2 |
| S27-5 | 阶段 4 任务 1.2 | B 站品牌配色与卡片化布局样式，清理旧色与阴影 | vr-implement | 已完成 | `styles.css` 品牌粉/蓝 token、粉色主按钮与选中任务卡片、蓝色链接/聚焦/运行中/进度条、白色圆角卡片与无投影；lint/typecheck 退出 0，renderer 3 文件 94 项通过；Electron 离屏截图核对 collapsed/expanded 通过；`verification.md` 已记任务 1.2；提交 `3eef756` | 提交任务 1.2 并执行 2.1 |
| S27-6 | 阶段 4 任务 2.1 | 集成检查：全量回归与界面截图核对 | vr-implement | 已完成 | 全量 `npm test -- --maxWorkers=1 --testTimeout=30000`：48 文件 566 通过/3 跳过/0 失败；lint/typecheck 退出 0；`verification.md` 已记任务 2.1；提交 `345c15e` | 提交任务 2.1 并进入阶段 5 |
| S27-7 | 阶段 5 验证与审查 | 规格一致性、六类回归、提交信息检查、独立只读审查、QA 证据与审查修复 | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 规格一致性无偏差；`npm run make` 退出 0；提交信息 `check-commit-msg.sh --range 94278c4..345c15e` exit 0；独立审查 0 CRITICAL / 3 WARNING / 5 SUGGESTION，已修复 W1–W3 与 S1/S2/S3/S5（登录展开隐藏原生浏览器视图、设置面板外边距、品牌标识与复选框中性色、入口凭据失败状态/aria-live/唯一 id、窄窗口导航适配），S4 对比度保留为已知取舍；修复后全量 48 文件 569 项通过、lint/typecheck 退出 0、离屏截图重跑；`verification.md` 已补全；阶段 5 提交 `eec68a2` | 进入阶段 6 |
| S27-8 | 阶段 6 规格同步与交付 | 同步正式规格并记录交付说明 | vr-spec-sync | 已完成 | `.viberigor/specs/bili23-login-ui/spec.md` 已追加 ADDED 需求及 2 个场景；`verification.md` 交付节已写变更说明，PR/合并/发布/发布后验证记为未做（用户未授权）；提交 `9f5e146` | 进入阶段 7 |
| S27-9 | 沉淀与归档 | 写 `knowledge.md`、归档需求目录、更新 `baseline.md` 与执行记录并提交 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md` 已写（modules/tags 已填）；需求目录已归档至 `.viberigor/changes/archive/2026-12-28-bilibili-style-layout/`（3/3 任务 `[x]`、正式规格已同步）；`baseline.md` 基于 `9f5e146` 更新（48 文件 569 通过/3 跳过、lint/typecheck/make/提交信息/manifest 通过）；执行段 27 关闭 | 无（等待用户验收或下一个变更） |

### 阶段 7 归档记录

- 归档目录：`.viberigor/changes/archive/2026-12-28-bilibili-style-layout/`（`change.yaml`、`proposal.md`、`design.md`、`tasks.md`、`verification.md`、`knowledge.md`、`specs/bili23-login-ui/spec.md`）。
- 归档前核对：任务 3/3 全部 `[x]`；正式规格 `.viberigor/specs/bili23-login-ui/spec.md` 已包含「Login panel opens from the top navigation bar」需求及 2 个场景（已同步）；`verification.md` 任务验证、规格一致性、回归验证、审查、QA、验收条件、未覆盖的范围、交付均已填写。
- 基线：`baseline.md` 基于 `9f5e146` 更新（全量 48 文件 569 通过、3 跳过、0 失败；lint/typecheck/make 退出 0；提交信息检查 `94278c4..9f5e146` exit 0）。
- 提交：阶段 7 归档提交 `d285bbe`（`docs: 归档 B 站风格布局变更`），提交信息由本地 hook 检查通过。
- 执行段 27 关闭。

## 执行段 28

- 类型：缺陷修复（B 站链接解析选错合集目标 + 字幕获取无校验/串台导致证据错配）。
- 目标范围：修复 `src/external/bili23-client.ts` 的 `parseLink` 合集选错 BV 与合集标题写错；修复 `src/external/bili-material-client.ts` 使用旧 `player/v2`、无 `cid`/时长校验、失败静默的问题；新增共享错误码并同步 `bili23-download` 规格与测试；不修改任务现场目录、不把 Cookie 写入仓库/日志/产物。
- 需求目录：`.viberigor/changes/bili-link-subtitle-mismatch/`（阶段 1 已提交 `603e795`，阶段 2 设计已完成）。
- 任务等级：L3（C3/R3，改 external 层核心链路、外部 B 站接口与共享错误契约；已确认）。
- 起点：`3ab9e83`（`docs: 记录 B 站风格布局归档提交`）。
- 触发：用户报告任务 `20261228T013816-BV1QnPszSEq5-p1` 实际视频正确但任务源元数据为 `BV1QS3TzHEca`《古墓.风水》且字幕串台为镜头膜视频；用户回复「可以」同意开修复变更。
- 已核实事实（三问证据）：
  - 现象：任务实际 `video.mp4`（ffprobe 1683.711667s）与 `video.nfo` 为 `BV1QnPszSEq5`《秦始皇…》（1684s）；`task.json.source` / `package/source.json` 记录 `BV1QS3TzHEca`《古墓.风水》2075s；`ai-zh.srt` 102 cues、末条 `00:03:10,620`，SHA-256 `2c2c2710a52b28d17cf12f9d882b03ba9ad59c4cbed319ebd35e8518f014e0e9`，内容为镜头膜视频；全阶段 `succeeded`，任务包不可信。
  - 复现：`bili23 --no-color parse "https://www.bilibili.com/video/BV1QnPszSEq5?p=1" --json` 顶层标题「古墓.风水」，展开 12 个不同 BV 的合集分集，目标 `BV1QnPszSEq5` 在 `number=11`（cid 36496805631、duration 1684）；`parseLink` 用 `entry.number === episodeNumber`（p=1）取到第 1 集 `BV1QS3TzHEca`（cid 30823288663、duration 2075）并返回顶层合集标题。
  - 根因：bili23 3.0.0 的 `number` 是全局显示序号而非 URL `p`；material 使用旧 `x/player/v2` 不校验响应 `cid`/`bvid` 与字幕时长，`writeSubtitles()` 为 `void` 且静默 catch/continue，`downloadEpisode()` 始终成功。公开案例（yt-dlp PR #11708 等）记录旧 `player/v2` 可能返回串台/过期缓存字幕。当前 Cookie 下 `nav` 返回 `code=-101 isLogin=False`、两个 BV 的 `player/v2` 均 0 条字幕轨道，运行当时响应无日志，无法直接复现具体串台 URL，但代码缺陷链确定。
- 阶段 1 产物：
  - `.viberigor/changes/bili-link-subtitle-mismatch/change.yaml`（`created: 2026-12-28`）。
  - `.viberigor/changes/bili-link-subtitle-mismatch/proposal.md`（Type bug / Level L3；What Changes 2 项；Existing Behavior To Preserve；Acceptance Criteria 10 条；Modified `bili23-download` 3 条需求；Impact；5 项取舍按用户「一口气完成，默认按推荐的来」确认：错误码 `SUBTITLE_MISMATCH`、时长区间 `[duration*0.5-60, duration+60]`、短链指向合集返回 `LINK_PARSE_FAILED`、合集标题取目标条目、不改 subtitle/package）。
- 阶段 2 产物：
  - `.viberigor/changes/bili-link-subtitle-mismatch/design.md`（Context/Goals/Non-Goals/Impact/D1–D7/Compatibility/Regression/Rollback/Checkpoints/Risks/Open Questions/Engineering Review）；阶段 2 提交 `80c5eca`。
  - 独立只读子 agent 工程评审：必须解决 0 项、建议解决 9 项（S1–S9）、可以不管 6 项（N1–N6），结论“可以进入阶段 3”；S1–S9 已全部吸收到设计、提案与测试/验证计划（含单条匹配 `p>1` 返回 `EPISODE_NOT_FOUND`、`view` 响应可选 `bvid` 校验、共享 BVID helper、`LINK_PARSE_FAILED` 文案、WBI/架构/规则文档同步、AC7/AC10 验证方式与阶段 5 真实接口响应形状核对）。
  - 已采集问题现场目录 `20261228T013816-BV1QnPszSEq5-p1` 改动前文件清单与 SHA-256 快照（12 个文件，存于临时目录，用于阶段 5 AC10 前后比对）。
- 当前未授权推送/PR/合并/发布。

### 步骤表

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S28-1 | 需求与分级 | 明确现象、根因、保留行为、验收条件、等级与待确认取舍；生成 `change.yaml`、`proposal.md` 并获用户确认 | vr-debug、vr-spec-propose | 已完成 | 已生成 `change.yaml` 与 `proposal.md`（L3 C3/R3，10 条 AC，5 项取舍按用户「一口气完成，默认按推荐的来」确认）；阶段 1 提交 `603e795` | 进入阶段 2 |
| S28-2 | 方案 | 生成 `design.md`、方案对比与评审；确认解析匹配、标题语义、字幕校验顺序/阈值、错误传播与测试策略 | vr-spec-propose、vr-design-options、vr-critique、vr-official-docs | 已完成 | 已生成 `design.md`（D1–D7、兼容、回归、回退、检查点、风险）；独立工程评审 0 必须/9 建议/6 可不管，S1–S9 全部吸收；阶段 2 提交 `80c5eca` | 进入阶段 3 |
| S28-3 | 规格与任务 | 生成 `bili23-download` 规格变更与可验证 `tasks.md` | vr-spec-propose | 已完成 | 已生成 `specs/bili23-download/spec.md`（MODIFIED 3 条需求及场景）；`tasks.md` 5 个任务（1.1、2.1、2.2、3.1、4.1，均有 Files/Steps/Verify，依赖无循环，CP1/CP2 自动确认）；阶段 3 提交 `448c3a3` | 进入阶段 4 |
| S28-4 | 实现与测试 | 先写失败测试再实现两个客户端与错误码；逐任务验证 | vr-implement | 已完成 | 已建立 `verification.md`（任务起点 `448c3a3`）；任务 1.1 先失败（5 项）后实现，45 项通过；任务 2.1 先失败（9 项）后实现，29 项通过；任务 2.2 先失败（6 项）后实现，23 项通过；任务 3.1 补齐错误传播与停链断言，全量 48 文件 595 通过 / 3 跳过，lint/typecheck 退出 0；任务 4.1 同步架构与规则字幕接口描述，`git diff --check` 无输出；CP1/CP2 自动确认 | 进入阶段 5 |
| S28-5 | 验证与审查 | 规格一致性、全量回归、独立审查、提交信息与验证记录 | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 规格一致性第 1 轮发现 W1（缺 `data`/`data.cid` 返回 `DOWNLOAD_FAILED`）并修复 `dd6dbf8`，第 2 轮无 CRITICAL/WARNING；lint/typecheck 退出 0，`npm run make` 退出 0；全量 47/48 文件通过（596 通过/3 跳过，仅基线已知 `task-lock` 1 项历史失败）；提交信息检查退出 0；独立审查 0 CRITICAL/0 WARNING/2 SUGGESTION（#1 不处理记已知限制，#2 补 `view` 无 `bvid` 兼容测试）；QA 真实 CLI 事实、真实 `view` 形状、`player/wbi/v2` HTTP 412 未验证、现场快照 11 文件一致、Cookie 扫描 0 匹配均记入 `verification.md` | 进入阶段 6 |
| S28-6 | 规格同步与交付 | 同步正式规格与变更说明 | vr-spec-sync | 已完成 | `bili23-download` 合并 3 条修改需求（WBI 字幕请求、链接按 BVID 选择与短链合集失败、material 字幕身份/时长校验与错误映射），自检 3/3 精确匹配、无重复/无变更标题、其余 7 条需求与顺序未变；PRD R1/R4/R11 来源回写；变更说明、规格同步报告与交付状态（PR/合并/发布/发布后验证未做，原因未获当次授权）记入 `verification.md` | 进入阶段 7 |
| S28-7 | 沉淀与归档 | 写 `knowledge.md`、归档需求目录、更新 `baseline.md` 与执行记录 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md` 写入 archive 目录（`modules: [external, worker, shared]`）；需求目录已移至 `.viberigor/changes/archive/2026-12-28-bili-link-subtitle-mismatch/`（7 文件齐全、任务 5/5 勾选、正式规格已同步）；`baseline.md` 基于 `130a7a4` 更新：lint/typecheck/make exit 0、全量 48 文件 597 通过/3 跳过、manifest 13/13 ok、提交信息检查 exit 0；新观察到两项存量 `waitFor` 计时偶发已记入已知失败；执行段 28 关闭 | 无（下一任务回阶段 1） |

### 事件历史

- 2026-12-28 用户报告任务 `20261228T013816-BV1QnPszSEq5-p1` 视频正确但元数据/字幕错配；核实为 `parseLink` 合集选错 BV + 字幕获取无校验/串台，用户回复「可以」同意开修复变更。
- 2026-12-28 12:30:59 +08:00 开始执行段 28（L3），完成阶段 1 产物并停在阶段 1 门禁待用户确认。
- 2026-12-28 用户指示「一口气完成，默认按推荐的来」，阶段 1 门禁按推荐方案确认（`SUBTITLE_MISMATCH`、时长容差 `[duration*0.5-60, duration+60]`、短链合集返回 `LINK_PARSE_FAILED`、合集标题取目标条目、仅 material 校验），提交阶段 1 产物 `603e795` 并进入阶段 2。
- 2026-12-28 完成阶段 2 `design.md`，独立只读工程评审“可以进入阶段 3”（0 必须/9 建议/6 可不管），S1–S9 全部吸收；已采集问题现场目录改动前快照；阶段 2 提交 `80c5eca`。
- 2026-12-28 完成阶段 3 规格变更（MODIFIED 3 条需求）与 `tasks.md`（5 个任务，含 CP1/CP2 自动确认），阶段 3 提交 `448c3a3`。
- 2026-12-28 进入阶段 4，建立 `verification.md`（任务起点 `448c3a3`），开始任务 1.1。
- 2026-12-28 完成任务 1.1（提交 `bda1662`）与任务 2.1（`9eaf8bc`，WBI `player/wbi/v2`、身份校验、`SUBTITLE_MISMATCH`）；任务 2.2 完成（提交 `f1692c5`，时长/内容/全轨原子校验与失败传播），先写失败测试后实现并验证通过；任务 3.1 完成（提交 `fb96aa8`，补充 worker 与编排错误传播/停链/package 不变断言），目标 3 文件 82 通过、全量 595 通过 / 3 跳过、lint/typecheck 退出 0；任务 4.1 完成（提交 `6fb5730`，同步架构与规则字幕接口描述），阶段 4 全部任务完成。
- 2026-12-28 进入阶段 5：规格一致性第 1 轮无 CRITICAL、W1（播放器响应缺 `data`/`data.cid` 返回 `DOWNLOAD_FAILED` 而非 `SUBTITLE_MISMATCH`）；先写失败测试并修复提交 `dd6dbf8`，第 2 轮复核通过。lint/typecheck 退出 0，`npm run make` 退出 0；全量仅基线已知 `task-lock` 计时敏感 1 项失败（596 通过/3 跳过）；提交信息检查退出 0；独立只读子 agent 审查 0 CRITICAL/0 WARNING/2 SUGGESTION（#1 非对象字幕轨过滤不处理为已知限制，#2 补 `viewBvid: null` 兼容测试）；QA 完成真实 CLI `bili23 parse` 核对、真实 `nav`/`view`/`player/wbi/v2` 形状核对（`player/wbi/v2` HTTP 412 风控，真实登录态字幕获取未验证）、问题现场 11 文件快照一致与 Cookie 值扫描 0 匹配；阶段 5 记录完成（`68212e2`）。
- 2026-12-28 完成阶段 6：同步 `.viberigor/specs/bili23-download/spec.md`（合并 3 条修改需求，自检通过），回写 PRD R1/R4/R11 来源，写变更说明、同步报告与交付状态，提交 `130a7a4` 并进入阶段 7。
- 2026-12-28 完成阶段 7：写 `knowledge.md`；逐文件 `git mv` 保留历史归档至 `.viberigor/changes/archive/2026-12-28-bili-link-subtitle-mismatch/`（原目录已不存在，7 文件齐全，任务 5/5 勾选，规格已同步）；在 `130a7a4` 复跑 lint/typecheck/make 均退出 0；全量最终运行 48 文件 597 通过/3 跳过（此前两次全量分别出现 `task-management-flow` 与 `task-orchestration` 存量 `waitFor` 超时各 1 次，定向重跑均通过，已记入 baseline 已知失败；`task-lock` R2 单文件 5 次 4 次失败/1 次通过，也已更新失败比例）；更新 `baseline.md`；manifest `record` 重记 `rules/project.md` 与 `architecture.md` 后 verify 13/13 ok；提交信息检查 448c3a3..130a7a4 exit 0；执行段 28 关闭。

## 执行段 29

- 类型：项目标识替换（使用用户提供的粉色电视图标替换默认蓝色播放占位图标）。
- 需求目录：无（L1 任务，不建需求目录）。
- 任务等级：L1（C1/R1，仅替换图标/品牌标识资源与 renderer 展示，不改 IPC、数据契约与业务行为）。
- 起点：`e85124b`（执行期间 README 说明由并行提交 `93c82ea` 更新，并已带上本任务 README 标识行与再生成命令）。
- 实现：
  - `resources/icon-source.png`：从用户提供的 1024×1024 图片裁切粉色圆角方块主体、去除浅灰背景并输出 512×512 透明 PNG 作为标识源。
  - `scripts/generate-icon.mjs`：保留纯 Node 无外部依赖，改为解码 `resources/icon-source.png` 并做预乘 alpha 面积重采样，生成 16/32/48/256 多尺寸 `resources/icon.ico`（256 为 PNG 条目）、256×256 `resources/icon.png` 和 128×128 `src/renderer/assets/logo.png`。
  - `src/renderer/app.ts`、`styles.css`、`index.html`：导航栏 `.app-brand-mark` 去掉占位字符 `▶`，改以 logo 图片显示；页面加入 logo favicon。
  - `README.md`：顶部展示项目标识并补充图标再生成命令。
  - `tests/unit/portable-package-config.test.ts`、`tests/unit/renderer-task-panel.test.ts`：新增源图/界面 logo 尺寸断言与品牌占位字符清空断言。
- 验证：`node scripts/generate-icon.mjs` 生成 3 个资源；定向 `npm test -- portable-package-config renderer-task-panel` 2 文件 71 通过；`npm run lint`、`npm run typecheck` 退出 0；`npm run make` 退出 0 且构建输出包含 `assets/logo-*.png`；全量 `npm test` 597 通过/1 失败（3 跳过），唯一失败为基线已记录的 `task-lock` 计时敏感用例，定向复跑同项仍失败，与本次改动无关；`manifest.mjs verify` 13/13 ok；`git diff --check` 无输出。
- 未解决：`task-lock` 存量计时敏感用例仍偶发失败（基线已记录，不属本次范围）；无真实桌面窗口/任务栏图标目视验证（留待用户本地确认）；已按用户当次授权推送 `main` 至 `origin/main`（`93c82ea..0af9bf7`），PR/合并/发布未做（需用户当次明确同意）。
- 提交：`0af9bf7`（`feat(icon): 将项目标识替换为粉色电视图标`）。

## 执行段 30

- 类型：缺陷修复（用户反馈应用图标仍是旧的蓝色播放图标）。
- 需求目录：无（L1 任务，不建需求目录）。
- 任务等级：L1（C1/R1，仅补充窗口 `icon` 选项与资源路径解析，不改 IPC、数据契约与业务行为）。
- 起点：`f105b3b`（执行段 29 补记）。
- 原因：执行段 29 只更新了 `resources/icon.ico` 与打包可执行文件图标，但 `createApplicationShell()` 创建 `BaseWindow` 时未传入 `icon` 选项，开发运行及部分 Windows 任务栏/标题栏场景会回退到 Electron/可执行文件缓存图标，导致用户看到的图标仍是旧的蓝色播放图标。
- 实现：
  - `src/main/app-resources.ts`：新增 `resolveAppIconPath()`，打包构建返回 `<resourcesPath>/icon.ico`（由 `forge.config.mjs` 的 `extraResource` 提供），开发运行返回 `<appPath>/resources/icon.ico`。
  - `src/main/window.ts`：`BaseWindow` 构造参数显式传入 `icon: resolveAppIconPath(...)`，覆盖开发与打包两种启动方式。
  - `tests/unit/app-resources.test.ts`、`tests/unit/window-security.test.ts`：新增开发/打包路径解析断言，以及窗口选项带存在的 `resources/icon.ico` 断言。
- 验证：定向 `npx vitest run tests/unit/app-resources.test.ts tests/unit/window-security.test.ts` 2 文件 16 通过；`npm run lint`、`npm run typecheck` 退出 0；`npm run make` 退出 0，`out/video2knowledge-win32-x64/resources/icon.ico` 存在（99332 字节，与 `resources/icon.ico` 一致）；全量 `npm test -- --testTimeout=30000` 48 文件 598 通过/3 跳过/1 失败，唯一失败为基线已记录的 `task-management-flow` `waitFor` 计时敏感用例（与本次改动无关；本次 `task-lock` 通过）。
- 未解决：仍需用户重新启动新构建的应用（或重新解压新 zip）确认窗口/任务栏图标已更新；Windows 若固定过旧任务栏图标可能需取消固定后重新固定；已按用户当次授权推送 `main` 至 `origin/main`（`0bfdd85..7ad5f32`），PR/合并/发布未做（需用户当次明确同意）。
- 提交：`615e9a5`（`fix(icon): 为窗口显式设置应用图标`）。

## 执行段 31

- 类型：缺陷修复 + 核心链路收口（`link` 阶段改走应用内 B 站公开 `view` 接口，`b23.tv` 短链改为应用内 HTTPS 重定向解析，不再调用 `bili23 parse`）。
- 触发：用户报告任务 `20261228T082046-BV1E7wtzaEdq-p1` 在 `link` 第 2 次尝试失败 `LINK_PARSE_FAILED`；排查确认为 bili23 3.0.0 单 P `single_parser` 引用不存在的 `Translator.EPISODE_TYPE` 导致必然崩溃（`I-002`），多 P/合集正常；用户回复「同意」采用应用内 `view` 接口方案并开修复变更。
- 目标范围：`src/external` 新增应用内链接解析（匿名 `x/web-interface/view` + `b23.tv` HTTPS 重定向），`link` 与 `probe-short-link` 不再调用 `bili23 parse`；更新 `LINK_PARSE_FAILED` 文案；同步 `bili23-download`、`local-task-workspace` 规格及架构/规则/PRD 描述；不修改任务现场目录、不读取/输出 Cookie。
- 需求目录：已归档至 `.viberigor/changes/archive/2026-12-28-bili-link-view-parse/`。
- 任务等级：L3（C3/R3，改 `external` 层链接解析与短链探测、核心任务入口、外部 B 站接口与共享错误语义；需阶段 2 工程评审与阶段 5 独立审查）。
- 状态：阶段 1–7 已完成，执行段 31 已关闭。
- 起点：`cc176c5`（`docs: 更正 rebase 后的提交哈希`）。
- 已核实事实：
  - 现场任务 `task.json`：environment 成功（bili23 3.0.0），link attempt 2 failed `LINK_PARSE_FAILED`（08:21:03–08:21:07Z），metadata 抓取成功并回填 `source.title`，`source.uploader=""`、`durationSeconds=null`。
  - 复现：`bili23 --no-color parse "https://www.bilibili.com/video/BV1E7wtzaEdq?p=1" --json` 退出 4，stderr 为 `AttributeError: type object 'Translator' has no attribute 'EPISODE_TYPE'`（`src/util/parse/episode/video.py:38`）；多 P/合集 `BV1KSKwzJEEV` 退出 0；公开 `view` 接口确认 `BV1E7wtzaEdq` `pages=1`、`ugc_season=no`、duration 1951。
  - 根因：bili23 3.0.0 `Translator` 已无 `EPISODE_TYPE`，单 P 分支必然崩溃；`parseLink` 把退出码 4 映射 `LINK_PARSE_FAILED`，文案误导为网络/bili23 配置问题。
- 阶段 1 产物：
  - `.viberigor/changes/bili-link-view-parse/change.yaml`（`created: 2026-12-28`）。
  - `.viberigor/changes/bili-link-view-parse/proposal.md`（Type bug / Level L3；What Changes 3 项；Existing Behavior To Preserve；Acceptance Criteria 10 条；Modified `bili23-download`、`local-task-workspace`；Impact；5 项待确认取舍）。

### 步骤表

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S31-1 | 需求与分级 | 确认现象、根因、保留行为、验收条件、等级与待确认取舍；生成 `change.yaml`、`proposal.md` 并获用户确认 | vr-debug、vr-spec-propose | 已完成 | `change.yaml`、`proposal.md` 已提交 `cab1edb`；用户授权按默认一口气完成 | 进入阶段 2 |
| S31-2 | 方案 | 写 `design.md` 并完成工程评审（L3） | vr-spec-propose | 已完成 | `design.md` 含 5 项决策、兼容/回归/回退/检查点/风险；评审无阻塞问题 | 阶段 3 规格与任务 |
| S31-3 | 规格与任务 | 写两份规格变更与 `tasks.md` 并检查任务粒度/依赖 | vr-spec-propose、vr-task-breakdown | 已完成 | `specs/bili23-download/spec.md`、`specs/local-task-workspace/spec.md`、`tasks.md`（1.1→1.2→1.3→2.1） | 进入阶段 4 |
| S31-4 | 开发 | 按 `tasks.md` 逐个先写失败测试再实现，记录 `verification.md` 并提交（L3 检查点 1/2/3） | vr-implement、vr-verify-done | 已完成 | 任务 1.1 `4987906`、1.2 `5b7d852`、1.3 `18cb362`、2.1 `669caa9`；`verification.md` 任务验证 4 行 | 进入阶段 5 |
| S31-5 | 回归与审查 | 规格一致性、六类回归、提交信息、独立代码审查、QA 与验收证据逐条写入 `verification.md` | vr-spec-verify、vr-code-review、vr-browser-qa、vr-verify-done | 已完成 | 规格一致性第 1 轮 W1 补测 `f7d32c5`、第 2 轮 0 CRITICAL/0 WARNING；独立审查第 1 轮 WARNING #1 过时文档与 SUGGESTION #2 初始 URL 校验修复 `730e527`/`459e711`，第 2 轮无新问题 `c6116ba`；全量 49 文件 618 通过/3 跳过/1 已知失败、`npm run make` 退出 0、提交信息检查退出 0；`verification.md` 完整 | 进入阶段 6 |
| S31-6 | 交付 | 正式规格同步、PRD 回写、变更说明与交付记录、问题清单回写 | vr-spec-sync、vr-git、vr-issue-capture | 已完成 | `bili23-download`（删 1 增 1 改 2）、`local-task-workspace`（改 3）同步；PRD R1 来源与约束/README/方案文档更新；`I-002` 回写已修复；`verification.md` 交付节填写；提交 `730e527`、`9f62d1e`/`c6116ba`；PR/合并/发布未做（需用户当次明确同意） | 进入阶段 7 |
| S31-7 | 沉淀与归档 | 写 `knowledge.md`、核对自足与规格已一致、`git mv` 归档、更新 `baseline.md` 与摘要、关闭执行段 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md`；归档 `.viberigor/changes/archive/2026-12-28-bili-link-view-parse/`（目录齐全、任务 4/4 完成、正式规格已同步）；`baseline.md` 基于 `c6116ba`（49 文件 622 项 618 通过/3 跳过/1 已知失败）；manifest 13/13 `ok` | 执行段关闭 |

### 事件历史

- 2026-12-28 用户报告任务 `20261228T082046-BV1E7wtzaEdq-p1` link 失败 `LINK_PARSE_FAILED`；排查确认 bili23 3.0.0 单 P `parse` 崩溃（`I-002`），给出三个方案；用户询问推荐，推荐方案 2（应用内 `view` 接口收口，bili23 退出主链路）并说明短链一并接管；用户回复「同意」开修复变更。
- 2026-12-28 开始执行段 31（L3），写出阶段 1 提案，停在阶段 1 门禁等待用户确认范围、验收条件与 5 项待确认取舍。
- 2026-12-28 用户回复「一口气完成这个方案，需要选择的地方按默认处理」；按默认确认阶段 1 提案与 5 项取舍，提交 `cab1edb`；写 `design.md`（5 项决策、检查点自动确认并留提交恢复点）、两份规格变更与 `tasks.md`（4 个任务）。
- 2026-12-28 独立工程评审 `design.md`：无必须解决问题；采纳建议补短链 45 秒总 deadline、301/302/303/307/308 与相对 Location、端口/userinfo 校验、错误抛出码清单、字段校验细节（空白标题、cid 正安全整数、duration 回退边界）并写入工程评审节；阶段 2/3 产物与执行记录提交 `0804656`。
- 2026-12-28 进入阶段 4，建立 `verification.md`（任务起点 `0804656`）；任务 1.1 完成：新增 `src/external/bili-link-client.ts`（匿名 `x/web-interface/view`、`b23.tv` HTTPS 重定向与 45 秒 deadline）、`requestJson` 返回 `location`、更新 `LINK_PARSE_FAILED` 文案与可选 `episodeSpecified` 契约及单测；定向 3 文件 58 通过，typecheck/lint 退出 0；提交 `4987906`（检查点 1）。
- 2026-12-28 任务 1.2 完成：删除 `Bili23Client.parseLink`/`syncWbiKeys` 与 WBI 同步依赖，worker 的 link/probe-short-link 改接 `BiliLinkClient` 并增加 `probeShortLink`，编排层透传 `episodeSpecified` 并使用探测返回的 `episodeNumber` 拼规范 URL；先更新测试确认失败，定向 5 文件 113 通过，typecheck/lint 退出 0；提交 `5b7d852`（检查点 2）。
- 2026-12-28 任务 1.3 完成：更新 `.viberigor/artifacts/project/architecture/architecture.md` 与 `.viberigor/rules/project.md` 中 link/短链/WBI 现行描述，明确应用内匿名 `view` + HTTPS 重定向、错误语义和 material WBI/Cookie 边界；`rg` 核对无旧约定，typecheck/lint 退出 0，`manifest.mjs record/verify` 13/13 `ok`。
- 2026-12-28 任务 2.1 完成：定向 4 文件 111 通过；真实匿名 `view` 接口核对 `BV1E7wtzaEdq`（单 P 1951s）、`BV1KSKwzJEEV`、`BV1QnPszSEq5`（后两者 view 当前均单 P 且带 `ugc_season`）；真实 `b23.tv/BV1E7wtzaEdq` 与 `b23.tv/BV1KSKwzJEEV?p=1` 均 302 到完整视频 URL，临时 live `BiliLinkClient` 冒烟 2 用例通过后删除；源码检索无 link 路径 `bili23 parse`；提交检查点 3（`669caa9`）。
- 2026-12-28 进入阶段 5：规格一致性第 1 轮发现 W1（缺 `link`/`probe-short-link` 作业运行时直接证明不触碰 WBI/config 的测试），在 `tests/unit/stage-worker.test.ts` 增加两条经真实 `BiliLinkClient`（桩 HTTP）用例并先失败后通过，提交 `f7d32c5`；第 2 轮复核 0 CRITICAL/0 WARNING。全量回归 49 文件 618 通过、3 跳过、仅 1 项 baseline 已知 `task-lock` 失败；`npm run lint`/`typecheck`/`make` 退出 0；提交信息检查退出 0；真实匿名 `view`/`b23.tv` 与 Cookie 字段值扫描 0 匹配、现场保护核对写入 `verification.md`。
- 2026-12-28 独立代码审查第 1 轮：CRITICAL 0、WARNING 1（存量 README/PRD/方案文档仍写旧 `bili23 parse` 现行行为）、SUGGESTION 1（`probeShortLink` 初始 URL 未校验端口/userinfo）。逐条核实成立：先写失败测试后对初始 URL 复用 `isAllowedRedirectHop` 并补断言（`459e711`），阶段 6 同步更新 README/方案/PRD 与两份正式规格并回写 `I-002`（`730e527`），验证记录与交付节写入并提交 `9f62d1e`；第 2 轮复查 `f7d32c5..9f62d1e` 无新问题，记录提交 `c6116ba`。
- 2026-12-28 阶段 6：`vr-spec-sync` 合并 `bili23-download`（删除旧 WBI parse 需求、新增 material WBI 需求、修改 link 元数据与 CLI 退出码需求）与 `local-task-workspace`（修改三条短链/输入/脚手架需求）到正式规格，自检通过；更新 PRD R1 来源、MVP 范围与约束依赖、README 与方案文档；`I-002` 回写已修复；`verification.md` 交付说明、同步报告与步骤表填写；提交 `730e527`。PR/合并/发布/发布后验证记为未做，需用户当次明确同意。
- 2026-12-28 阶段 7：写 `knowledge.md`（模块 external/worker/main/shared，标签与根因/有效方案/验证证据/预防）；核对需求目录自足、`tasks.md` 4/4 完成、两份正式规格均已一致；`git mv` 逐文件归档至 `.viberigor/changes/archive/2026-12-28-bili-link-view-parse/`；更新 `baseline.md` 基于 `c6116ba`（49 文件 622 项 618 通过、3 跳过、1 已知 `task-lock` 失败，`npm run make`/提交信息/manifest 13/13 通过）；更新摘要并关闭执行段 31；本提交为阶段 7 归档与基线提交。

## 执行段 32

- 类型：缺陷修复（material 阶段下载素材失败 `NETWORK_ERROR`）。
- 需求目录：无（L1 任务，不建需求目录）。
- 任务等级：L1（C1/R1，仅修正素材下载读取 `cookie.json` 构造 Cookie 头的编码缺陷并补回归测试，不改公共契约、状态机、IPC 或持久化格式）。
- 起点：`b9b3f44`（执行段 31 阶段 7 归档提交）。
- 触发：用户截图显示任务 `20261228T094933-BV1pb8o6yE8f-p1` 下载素材第 2 次尝试失败 `NETWORK_ERROR`；现场 `source/attempt-001/video.mp4` 与 `attempt-002/video.mp4` 均已生成（221,824,806 字节），失败发生在合并后的 `writeSubtitles()`。
- 复现与根因：使用本机配置/登录态（不打印 Cookie 值）实测 `nav` 200 且已登录、`wbi/view` 与 `playurl` 均 `code=0`，但 `x/player/wbi/v2` 返回 HTTP 412 / `code=-412 request was banned`。原因是 `cookie.json` 中 `SESSDATA` 为 URL 解码后的值，含原始逗号（2 个）且 `%` 为 0；按原值拼接 Cookie 头时 B 站 WBI 播放器接口判定请求非法并返回 412。将 `SESSDATA` 逗号恢复为 `%2C` 后，同一接口返回 HTTP 200 / `code=0`、`data.cid`/`data.bvid` 匹配、7 条 AI 字幕轨，实测 `ai-zh` 字幕 2552 条 cue、末条 5998.39s 符合目标时长 6000s。原实现将 HTTP 412 的请求异常在 `writeSubtitles()` 中捕获为 `NETWORK_ERROR`，界面显示误导性的“网络错误，无法访问 B 站”。
- 实现：
  - `src/external/bili-material-client.ts`：新增 `encodeCookieValue()`，按 Cookie 头允许字符集对 `cookie.json` 读出的字段值做百分号编码（覆盖逗号、分号、空白等，保持已有 `%2C` 编码不变），`readCookieHeader()` 用编码后的值拼接 Cookie 头。
  - `tests/unit/bili-material-client.test.ts`：新增回归用例，分别验证解码态 `SESSDATA` 的逗号被编码为 `%2C` 且已编码值不被二次编码，所有 `api.bilibili.com` 请求均携带正确 Cookie 头。
- 验证：
  - 先新增回归用例运行 `npx vitest run tests/unit/bili-material-client.test.ts --testTimeout=30000`，新增用例失败（实际 Cookie 头含原始逗号），实现后同一命令 26 项全部通过。
  - 真实接口冒烟（临时 vitest 文件运行后删除）：使用真实 `BiliMaterialClient`、真实 `bili23` 配置与 `cookie.json`（仅 `getJson` 走真实 B 站 API，媒体下载与 ffmpeg 用桩），对 `BV1pb8o6yE8f?p=1` 执行 `downloadEpisode()` 返回 `{ ok: true }` 且产出 `.srt` 字幕文件。
  - `npm run lint` 与 `npm run typecheck` 退出 0；全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 49 文件 620 通过 / 3 跳过；`git diff --check` 无输出；`git status` 显示未跟踪的 `release/` 为本次任务开始前既有构建产物，未纳入提交。
- 未解决：用户需重启/使用新构建的应用重试目标任务以完成真实素材下载全流程；已生成现场任务目录未被修改；推送/PR/合并/发布未做（需用户当次明确同意）。
- 提交：本次提交（`fix(external): 编码素材请求的 Cookie 值`）。

## 执行段 33

- 类型：功能新增（B 站分 P 视频的分 P 选择列表与 Bili23 风格任务标题语义）。
- 需求目录：`.viberigor/changes/bilibili-part-selection/`（L3，阶段 1 提案已确认提交 `831dfba`；阶段 2 `design.md` 与阶段 3 规格/任务清单已完成并提交）。
- 任务等级：L3（C3/R3：新增任务创建前匿名分 P 预查分支和待选择结果的固定 IPC 契约，改变 `source.title`/新增 `source.videoTitle` 语义与任务面板创建状态，跨 external/shared/main/pipeline/renderer；需阶段 2 工程评审、阶段 4 检查点、阶段 5 独立审查）。
- 起点：`34de494`（`fix(external): 编码素材请求的 Cookie 值`）。
- 触发：用户要求针对 B 站分 P 视频参考 `https://github.com/ScottSloan/Bili23-Downloader` 的处理方式；已克隆参考仓库到临时目录并核对其 `VideoParser.get_page_number`、`VideoEpisodeParser.pages_parser`、`multi_part_lists.py` 与命名模板：`view` 响应 `pages[]` 的 `page`/`part`/`cid`/`duration`，多 P 用分 P 标题作叶子标题、视频标题作父标题，另有分 P 勾选弹窗（本次不采用批量勾选，只借鉴列表与标题语义）。
- 已确认范围（用户逐项回答）：
  - 无显式 `p` 的 BV 号、完整 URL、`b23.tv` 短链（短链自身和重定向 URL 都无 `p`）创建前统一匿名查分 P；单 P 直接按 `p=1` 创建，多 P 展示分 P 列表；显式 `p`（含短链重定向 URL 的 `p`）直接创建不展示。
  - 只列目标视频自己的 `pages[]`，不展开 `ugc_season` 合集里的其他视频。
  - 单选一行后点「创建任务」，已有任务标记且可选中复用（返回 `created=false` 并打开已有任务）；不批量、不自动、不队列。
  - 多 P 任务标题改为分 P 标题（`source.title = page.part`，空回退 `data.title`），视频标题保存到 `source.videoTitle`；单 P 保持 `source.title = data.title`；旧任务无该字段时兼容回退、不迁移。
  - 预查沿用匿名 `view` 校验与错误映射，不读/不发 Cookie，不自动重试，失败不建任务目录/记录。
- 阶段 1 产物：
  - `.viberigor/changes/bilibili-part-selection/change.yaml`（`created: 2026-12-28`）。
  - `.viberigor/changes/bilibili-part-selection/proposal.md`（Type feature / Level L3；What Changes 4 项；Existing Behavior To Preserve；Acceptance Criteria 10 条；Modified `local-task-workspace`、`bili23-download`、`subtitle-evidence-package`、`task-title-and-worker-timeout`；Impact）。
- 当前未授权推送/PR/合并/发布；阶段 1 已提交 `831dfba`；阶段 2/3 设计与规格提交见步骤表；用户 2026-12-28 明确要求「一口气开发完，需要选择按推荐默认」，后续方案/阶段 3 门禁与阶段 4 检查点均按推荐默认连续推进，不逐项停下询问。

### 步骤表 33

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S33-1 | 需求与分级 | 澄清范围、验收条件与需保留行为并获用户认可；写 `change.yaml`、`proposal.md` 并等待阶段 1 门禁确认 | vr-clarify、vr-spec-propose | 已完成 | 澄清结论已获用户认可；`change.yaml` 与 `proposal.md`（L3 C3/R3，10 条验收条件，4 项能力影响）已提交 `831dfba` | 进入阶段 2 |
| S33-2 | 方案设计 | 写 `design.md`，完成 L3 工程评审与修订，按用户授权以推荐默认通过方案门禁 | vr-spec-propose、vr-interface-design、vr-security、vr-frontend、vr-critique、vr-module-design | 已完成 | 独立评审 Q1–Q9 已逐条处理：Q1 旧任务重试保留非空标题且 `videoTitle` 不改变指纹；Q2 统一 `createTaskFromTarget` 避免无 p/短链预查直建覆写 `created=false` 任务；Q3 补 `CreateTaskResult`/`TaskApi` 联合类型与 outcome `videoTitle`/短链 BVID 校验；Q4 `probe-parts` 专用 catch 不落 `SUBTITLE_UNREADABLE`；Q5 修正非短链选中不预查导致 link `EPISODE_NOT_FOUND` 的取舍说明；Q6 补 AC8 文档同步与扫描核对；Q7 检查点 1 同步全部 link 夹具且验 typecheck；Q8 回退验证给出夹具/临时 worktree 步骤；Q9 删除未用 `uploader?`；`design.md` 修订完成并通过方案门禁（推荐默认） | 进入阶段 3 |
| S33-3 | 规格与任务清单 | 修订 `proposal.md` 能力清单，写 5 份 `specs/` 变更与 `tasks.md`，按推荐默认通过阶段 3 门禁 | vr-spec-propose、vr-task-breakdown | 已完成 | `proposal.md` 补 `browser-workspace` 与 `bili23-download` `probe-parts` 超时需求；写出 `local-task-workspace`、`bili23-download`、`subtitle-evidence-package`、`task-title-and-worker-timeout`、`browser-workspace` 规格变更与 3 组 11 个任务（检查点 1–3），阶段 2/3 产物一并提交 | 进入阶段 4 实现 |
| S33-4 | 实现 | 按 `tasks.md` 检查点 1→2→3 先写失败测试再实现，逐任务记录 `verification.md` 并提交 | vr-implement、vr-verify-done | 已完成 | 任务 1.1–1.5 `8c078f1`/`ad8511c`/`68fb816`/`64fb43a`/`17a7ff2`，任务 2.1–2.5 `d49063b`/`9166af9`/`7b9d9dd`/`f7413d7`/`b9abfe3`，任务 3.1–3.3 `81a79f0`/`ebf24fc`；检查点 1–3 定向测试与 typecheck 通过；`tasks.md` 全部勾选 | 进入阶段 5 |
| S33-5 | 回归与审查 | 全量回归、真实匿名 `view` 核对、回退兼容验证、规格一致性检查、独立代码审查，修复并记录 `verification.md` | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 49 文件 706 通过/3 跳过、lint/typecheck/`npm run make`/提交信息检查退出 0；真实 `view` 核对 `BV1fE411q7Wz` 15 页与 `BV1LpD3YsETa` 2 页逐项一致；回退兼容验证旧代码读新夹具通过；独立规格一致性与代码审查均 0 CRITICAL/0 WARNING/2 SUGGESTION（S1 计数更正、S2 非法 episode 消息修复 `dff8dbc`）；格式修复 `5826bdb`、记录 `7eae7a9`；Cookie 扫描 2273 文件 0 匹配 | 进入阶段 6 |
| S33-6 | 交付与规格同步 | 同步 5 份正式规格，回写 PRD/架构/规则/领域模型/README 并扫描过时描述，填写变更说明/规格同步报告/交付表 | vr-spec-sync | 已完成 | 5 份正式规格合并（`local-task-workspace` 新增 1/修改 5、`bili23-download` 修改 2、`subtitle-evidence-package` 新增 1、`task-title-and-worker-timeout` 修改 2、`browser-workspace` 修改 1），自检脚本 5/5 `OK`、重跑 `already-synced`；PRD/架构/规则/领域模型/README 已回写，过时描述扫描无残留；`verification.md` 交付与规格同步报告已填；manifest 重记两项哈希并 verify 13/13 `ok`；提交见阶段 6 提交 | 进入阶段 7 |
| S33-7 | 归档与基线 | 写 `knowledge.md`；按 `vr-spec-archive` 核对并归档需求目录；按 `vr-test-baseline` 更新 `baseline.md`；关闭执行段 33 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md` 写好；`.viberigor/changes/bilibili-part-selection/` 已 `git mv` 逐文件归档至 `.viberigor/changes/archive/2026-12-28-bilibili-part-selection/`；`baseline.md` 更新为基于 `894f1be`（lint/typecheck 退出 0、全量 49 文件 706 通过/3 跳过、75.52s、`npm run make` 退出 0）；manifest verify 13/13 `ok`；提交信息检查 `a1457e9..894f1be` 退出 0；阶段 7 提交与执行段 33 关闭见本次提交 | 执行段 33 已关闭 |

### 事件历史

- 2026-12-28 用户提出针对 B 站分 P 视频参考 Bili23-Downloader 处理方式；完成参考仓库调研与当前项目现状核对，经用户逐项确认选择「增加分 P 选择列表」及触发时机、列表范围、交互、标题语义和短链重定向 `p` 规则。
- 2026-12-28 开始执行段 33（L3），写出阶段 1 提案 `.viberigor/changes/bilibili-part-selection/proposal.md`，停在阶段 1 门禁等待用户确认范围与验收条件。
- 2026-12-28 用户确认阶段 1 提案（提交 `831dfba`），随后明确「一口气开发完，需要选择按推荐默认」。完成阶段 2 `design.md` 并通过 `vr-critique` 独立工程评审（会话 `ses_d43a29215ffefCf64Kfl8ybkXd`），按评审 Q1–Q8 与自查 3 项（只读根检查、probing 不提供取消、选中 `created=false` 始终打开任务）修订设计。阶段 3 修订 `proposal.md` 能力清单并写出 5 份规格变更与 `tasks.md`，提交阶段 2/3 产物后进入阶段 4。
- 2026-12-28 阶段 4 全部任务 1.1–3.3 按检查点 1–3 实现并提交（`8c078f1`/`ad8511c`/`68fb816`/`64fb43a`/`17a7ff2`、`d49063b`/`9166af9`/`7b9d9dd`/`f7413d7`/`b9abfe3`、`81a79f0`/`ebf24fc`）；阶段 5 完成全量回归（49 文件 706 通过/3 跳过）、真实匿名 `view` 核对、回退兼容验证、规格一致性与独立代码审查（均 0 CRITICAL/0 WARNING/2 SUGGESTION，S1 计数更正、S2 非法 episode 消息修复 `dff8dbc`）、格式修复 `5826bdb`、记录 `7eae7a9`。
- 2026-12-28 阶段 6 同步 5 份正式规格（合并、自检 5/5 `OK`、重跑 `already-synced`），回写 PRD/架构/规则/领域模型/README 并扫描无过时描述，写 `verification.md` 交付表/规格同步报告/变更说明，manifest 重记并 verify 13/13 `ok`，提交 `894f1be`。
- 2026-12-28 阶段 7 写 `knowledge.md`，`vr-spec-archive` 核对后归档至 `.viberigor/changes/archive/2026-12-28-bilibili-part-selection/`，`vr-test-baseline` 更新 `baseline.md` 为基于 `894f1be` 并复跑 lint/typecheck/全量测试/`npm run make` 通过，manifest verify 13/13 `ok`，提交阶段 7 归档与基线更新并关闭执行段 33；未推送/开 PR/合并/发布，`I-003` 留待用户决定。

## 执行段 34

- 类型：功能新增（浏览器面板任务包提示词一键顺序注入与重新一键注入）。
- 需求目录：`.viberigor/changes/archive/2026-12-29-package-prompt-inject/`（L3，阶段 1–7 已完成并归档）。
- 任务等级：L3（C3/R3：跨 main/preload/renderer/shared，新增受信 IPC 通道并修改远端视图安全边界相关规格；重新注入会清空远端输入框内容）。
- 起点：`7f26c2f`（`chore(release): 升级版本至 0.1.1`）。
- 已确认范围（用户逐项回答）：
  - 保留现有「复制第 N 块」、分块小块与「重来」，另加独立「一键注入」按钮。
  - 一键注入按 1→N 顺序把全部分块提示词以约 1 秒间隔依次粘贴进当前站点网页输入框，不自动发送；主进程只使用远端视图编辑命令，不执行页面脚本、不操作 DOM。
  - 预先在网页输入框点一下聚焦；重新一键注入先清空输入框已有内容，再注入全部块。
- 阶段 1 产物：
  - `.viberigor/changes/package-prompt-inject/change.yaml`（`created: 2026-12-29`）。
  - `.viberigor/changes/package-prompt-inject/proposal.md`（Type feature / Level L3；What Changes 4 项；Existing Behavior To Preserve；Acceptance Criteria 8 条；Modified `browser-workspace`；Impact 含输入框清空与站点粘贴限制风险）。

### 步骤表 34

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S34-1 | 需求与分级 | 澄清范围、验收条件与需保留行为；写 `change.yaml`、`proposal.md`，等待阶段 1 门禁确认 | vr-clarify、vr-spec-propose | 已完成 | 用户已授权按推荐默认连续推进，阶段 1 提案通过门禁并提交 `41ff4c4`；`change.yaml` 与 `proposal.md` 已写 | 进入阶段 2 方案 |
| S34-2 | 方案 | 写 `design.md`（直接修改点、接口影响、存量状态、技术决策 D1–D5、兼容、回归、回退、检查点、风险），并做 L3 独立工程评审与修订 | vr-spec-propose、vr-critique | 已完成 | `design.md` 已写；L3 独立工程评审 1 必须解决 + 3 建议解决 + 2 已查无：Q1（`injectedTasks` 与切换任务重置口径冲突）→ D4 明确任务切换清空 `copiedChunks`/`injectedTasks` 并纳入回归；Q2（`clearProfile` 未入 `enqueue`）→ Context/Impact/D1 改为把 `clearProfile` 包入 `enqueue` 并补串行测试，说明 `closeActiveView` 同步语义；Q4（重新注入清空警告缺失）→ D3/UI 聚焦提示在重新注入态切换为清空警告；Q5/Q7（测试缺口与运行中站点切换/关闭未取消）→ D4 增加 `applyState` 活动视图目标变化取消、回归补切回旧任务与站点切换/关闭用例；按用户授权以推荐默认通过门禁并提交 | 进入阶段 3 规格变更与任务清单 |
| S34-3 | 规格与任务 | 写 `browser-workspace` 规格变更（修改任务包提示词需求与场景）与 `tasks.md`（1.1 workspace 注入/队列串行、1.2 IPC/preload 安全、2.1 renderer 注入 UI/状态机/样式），按任务拆解检查覆盖、依赖与检查点边界 | vr-spec-propose、vr-task-breakdown | 已完成 | `specs/browser-workspace/spec.md` 与 `tasks.md` 已写；8 条验收条件与新增/既有场景逐条落到 1.1/1.2/2.1；检查点 1 落在 1.2、检查点 2 落在 2.1；3 个任务均为先写失败测试再实现、单次提交可审；按用户授权以推荐默认通过门禁并提交 | 进入阶段 4 按任务实施 |
| S34-4 | 实施 | 按 `tasks.md` 先写失败测试再实现 1.1/1.2/2.1；检查点 1/2 记录到 `verification.md` 后勾选并提交 | vr-implement | 已完成 | 1.1 `f8c3309`（`BrowserWorkspace.injectPrompt`/`clearProfile` 入队，browser-workspace 37 passed）；1.2 `9feb5a8`（`browser:injectPrompt` 受信通道与 preload，package-prompt-ipc/ipc-security/external-boundary 41 passed）；2.1 `6e7c970`（renderer 注入/停止/重新注入 UI 与状态机，renderer 三文件 124 passed）；typecheck/lint 全通过，`tasks.md` 三项均勾选 | 进入阶段 5 回归、规格一致性、独立审查与 QA |
| S34-5 | 回归与审查 | 六类回归对照基线、规格一致性、独立代码审查、QA 与验收条件证据写入 `verification.md` | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 全量回归（审查修复后）49 文件 48 通过/1 已知 `task-lock` 失败（737 项 733 通过/1 失败/3 跳过），lint/typecheck/make 退出 0；规格一致性第 1 轮 0 CRITICAL/0 WARNING；独立只读代码审查 0 CRITICAL/0 WARNING/3 SUGGESTION，3 条均已核实修复并补测（`chunkCount` 变化取消与清理完成态、待执行定时器停止），提交 `11a7762`；规格一致性/回归验证/审查/QA/验收条件/未覆盖范围已写入 `verification.md`；真实桌面站点人工 QA 未执行并记录原因与人工复核步骤 | 进入阶段 6 规格同步与文档回写 |
| S34-6 | 交付 | 用 `vr-spec-sync` 合并正式规格，回写 PRD R8/架构 IPC/项目规则/README/方案文档，写规格同步报告与变更说明 | vr-spec-sync、vr-git | 已完成 | 提交 `31cb66c`：正式规格已合并（14 场景逐字一致、自检通过）；PRD R8、`architecture.md`、`rules/project.md`、`README.md`、`docs/方案-视频知识速览.md` 已修改；manifest 重记规则与架构两项并 verify 13/13 `ok`；规格同步报告与变更说明写入 `verification.md`“交付”，交付状态：正式规格已同步，PR/合并/发布/发布后验证未做（未获用户当次明确同意） | 进入阶段 7 归档 |
| S34-7 | 沉淀与归档 | 写 `knowledge.md`，归档需求目录，更新 `baseline.md`，关闭执行段并提交 | vr-spec-archive、vr-test-baseline、vr-git | 已完成 | `knowledge.md` 已写；需求目录已 `git mv` 至 `.viberigor/changes/archive/2026-12-29-package-prompt-inject/`（正式规格已一致、任务 3/3 完成、目录齐全）；`baseline.md` 更新为基于 `31cb66c`（阶段 7 复跑 lint/typecheck/全量 49 文件 737 项 734 通过/3 跳过、`npm run make` 退出 0；已知 `task-lock` 偶发失败已记录）；manifest verify 13/13 `ok`；提交信息检查 `2de9658..31cb66c` 退出 0；执行段 34 关闭，阶段 7 归档与基线提交见本次提交 | 等待用户决定下一任务、推送/PR/发布与 `I-003` |

### 事件历史

- 2026-12-29 用户询问任务包提示词复制能否一键完成并新增一键注入按钮；逐项确认：保留复制另加注入按钮、约 1 秒间隔注入全部分块到输入框、不做自动发送、需先在输入框点一下、重新注入先清空再注入全部块。
- 2026-12-29 开始执行段 34（L3），写出阶段 1 提案 `.viberigor/changes/package-prompt-inject/proposal.md`。
- 2026-12-29 用户授权「一口气开发完，选择使用推荐默认的」；阶段 1 提案按推荐默认通过门禁并提交。
- 2026-12-29 写出阶段 2 `design.md` 并交全新上下文子 agent 做 L3 独立工程评审；逐条核对修订评审发现（任务切换重置、`clearProfile` 串行、重新注入清空提示、浏览器目标变化取消与测试缺口）后以推荐默认通过门禁并提交。
- 2026-12-29 写出阶段 3 规格变更 `.viberigor/changes/package-prompt-inject/specs/browser-workspace/spec.md` 与 `tasks.md`，按任务拆解核对覆盖与检查点边界；以推荐默认通过门禁并提交，进入阶段 4。
- 2026-12-29 阶段 4 完成 1.1 `f8c3309`、1.2 `9feb5a8`、2.1 `6e7c970`，检查点 1/2 证据写入 `verification.md` 并勾选 `tasks.md`；进入阶段 5。
- 2026-12-29 阶段 5 全量回归、规格一致性第 1 轮（0 CRITICAL/0 WARNING）、独立只读代码审查（0 CRITICAL/0 WARNING/3 SUGGESTION）；3 条建议核实修复并补测（提交 `11a7762`），重跑 lint/typecheck/全量/make；真实桌面站点人工 QA 未执行并写明原因与人工复核步骤；`verification.md` 审查/QA/验收条件/未覆盖范围/回归验证填写完成。
- 2026-12-29 阶段 6 规格同步并回写 PRD R8、架构 IPC 契约、项目规则、README、方案文档，manifest 重记并 verify 13/13 `ok`；提交 `31cb66c`；交付状态：正式规格已同步，PR/合并/发布未做（未获用户当次明确同意）。
- 2026-12-29 阶段 7 写 `knowledge.md`，`git mv` 归档需求目录至 `.viberigor/changes/archive/2026-12-29-package-prompt-inject/`，更新 `baseline.md`（基于 `31cb66c`，阶段 7 复跑 49 文件 737 项 734 通过/3 跳过、`task-lock` 本轮通过），关闭执行段 34。

## 执行段 35

- 类型：功能新增（任务详情「视频信息」卡分 P 列表、打开/创建其他分 P 与多选批量创建并自动排队处理）。
- 需求目录：`.viberigor/changes/task-detail-part-batch/`（L3，已归档至 `.viberigor/changes/archive/2026-12-29-task-detail-part-batch/`，执行段已关闭）。
- 任务等级：L3（C3/R3：扩展任务元数据与分 P 数据的固定 IPC/记录契约，新增任务详情分 P 列表与批量创建流程，跨 external/shared/main/worker/renderer；改动任务创建入口和 PRD「不批量创建」边界，需阶段 2 工程评审、阶段 4 检查点和阶段 5 独立审查）。
- 起点：`28b5acd`（`docs: 归档任务包提示词一键注入变更并更新基线`）。
- 已确认范围（用户逐项回答，2026-12-29）：
  - 入口放在任务详情「视频信息」卡（截图位置），新建任务表单的分 P 选择保持现状。
  - 批量处理 = 勾选多个无任务分 P 批量创建独立任务并自动进入现有单通道处理队列；已有任务分 P 复用不重复创建；不新增跨任务批量重试/取消/删除等操作。
  - 选择其他分 P 不修改当前任务，而是打开已有任务或创建该分 P 的独立新任务。
  - 分 P 数据通过现有匿名 `view` 接口获取并缓存；失败不阻塞七阶段流程。
- 阶段 1 产物：
  - `.viberigor/changes/task-detail-part-batch/change.yaml`（`created: 2026-12-29`）。
  - `.viberigor/changes/task-detail-part-batch/proposal.md`（Type feature / Level L3；What Changes 4 项；Existing Behavior To Preserve；Acceptance Criteria 11 条；Modified `local-task-workspace`、`bilibili-video-metadata`；Impact 含 PRD 边界更新）。

### 步骤表 35

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S35-1 | 需求与分级 | 逐项澄清入口、批量含义、改动范围、需保留行为与验收条件并获用户认可；写 `change.yaml`、`proposal.md`；等待阶段 1 门禁确认 | vr-clarify、vr-spec-propose | 已完成 | 澄清结论已获用户认可（入口=任务详情「视频信息」卡；批量=批量创建并自动进入现有单通道队列）；`change.yaml` 与 `proposal.md`（L3 C3/R3，11 条验收条件，Modified `local-task-workspace`、`bilibili-video-metadata`）已写并获用户确认，提交 `be7f4ca` | 阶段 2 方案设计 |
| S35-2 | 方案 | 写 `design.md` 并完成 L3 独立工程评审，确认模块/接口/兼容/回归/回退与 L3 检查点 | vr-design-options、vr-interface-design、vr-frontend、vr-critique、vr-spec-propose | 已完成 | 已写 `design.md`（D1–D6，含关键决策、兼容/回归/回退与 3 个检查点）；独立工程评审第 1 轮（子 agent `ses_d3f607b2effehuLTVFmzEGB01f`）2 必须/8 建议/3 可不管，修订后同一评审者复查通过（0 必须），2 项建议（N-01 队列合并顺序、N-02 测试路径）和 1 项文案（N-03）已顺手修订；用户回复“确认”，方案门禁通过，提交 `17e3736` | 提交阶段 2 产物并进入阶段 3 |
| S35-3 | 规格与任务 | 写 `specs/<能力>/spec.md` 与 `tasks.md`，用 `vr-task-breakdown` 建覆盖对照并检查粒度/依赖/可验证性，通过门禁并提交 | vr-spec-propose、vr-task-breakdown | 已完成 | 写 `local-task-workspace`（新增 2 条、修改 6 条）与 `bilibili-video-metadata`（修改 3 条）规格变更及 `tasks.md`（4 组 9 任务，检查点 1/2/3 落在任务边界，覆盖 11 条 AC 与全部场景；同步 `proposal.md` 能力清单）；用户“确认”选定推荐默认连续推进，阶段 3 门禁通过；提交 `24c29c7` | 进入阶段 4 执行任务 1.1 |
| S35-4 | 实施 | 按 `tasks.md` 先写失败测试再实现 1.1–4.1；检查点 1/2/3 记录到 `verification.md` 后勾选并提交 | vr-implement | 已完成 | 任务 1.1 `43dca96`、2.1 `87b1c8d`、2.2 `620df2d`、2.3 `1692d9e`、2.4 `0c29cc6`、格式 `31c5a45`、3.1 `76e39eb`、3.2 `d78bb4c`、4.1 `17536db`（端到端 `task-detail-parts-flow`）；`tasks.md` 全部勾选，检查点 1/2/3 均通过 | 进入阶段 5 回归、规格一致性、独立审查与 QA |
| S35-5 | 回归与审查 | 六类回归对照基线、规格一致性、独立代码审查、QA 与验收条件证据写入 `verification.md` | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 规格一致性 0C/0W/0S；独立审查第 1 轮 4S、第 2 轮 2S 均已处理关闭、第 3 轮 0C/0W/0S（`e2b0b02`）；`075e00e` 测试基座修正、`7c45c55` 瞬态 rename 重试修复、`378d2c4`/`d9bf8f0`/`c93c46b` 审查修复；最终全量 50 文件 809 通过/3 跳过/0 失败（90.86s），lint/typecheck/make/manifest/提交信息检查退出 0；回归/QA/验收/交付记录 `7556715` | 进入阶段 6 规格同步与文档回写 |
| S35-6 | 交付 | 用 `vr-spec-sync` 合并正式规格，回写 PRD/架构/项目规则/领域模型/roadmap/README，写规格同步报告与变更说明 | vr-spec-sync、vr-git | 已完成 | 正式规格 `local-task-workspace`（新增 2 条、替换 6 条）与 `bilibili-video-metadata`（替换 3 条）已合并并自检通过；PRD R2/R14/MVP/不做什么/界面流程/风险、`architecture.md`、`rules/project.md`、`domain-model.md`、`roadmap.md`、`README.md` 已同步；manifest 重记规则与架构两项并 verify 13/13 `ok`；提交 `cc3ee11` | 进入阶段 7 经验归档与基线刷新 |
| S35-7 | 经验与归档 | 写 `knowledge.md`，归档需求目录，刷新 `baseline.md`，关闭执行段并提交 | vr-spec-archive、vr-test-baseline、vr-git | 已完成 | `knowledge.md` 已写；需求目录 `git mv` 至 `.viberigor/changes/archive/2026-12-29-task-detail-part-batch/`；`baseline.md` 基于 `cc3ee11` 刷新（全量 50 文件 812 项 809 通过/3 跳过、lint/typecheck/make 退出 0）；执行段 35 关闭 | 完成 |

### 事件历史

- 2026-12-29 用户反馈任务详情「视频信息」只能看到分 P 信息，不能从这里选择其他分 P，也不能批量处理；提出需要设计。
- 2026-12-29 按 `vr-clarify` 逐项确认：入口放任务详情「视频信息」卡；「批量处理」= 批量创建并自动进入现有单通道队列（不新增跨任务批量阶段控制）；澄清结论清单获用户确认。
- 2026-12-29 开始执行段 35（L3），写出阶段 1 提案 `.viberigor/changes/task-detail-part-batch/proposal.md` 并登记，停在阶段 1 门禁等待用户确认范围、验收条件与能力清单。
- 2026-12-29 用户确认阶段 1 提案范围、验收条件与能力清单，进入阶段 2 方案；阶段 1 产物已提交 `be7f4ca`。
- 2026-12-29 `S35-2`：写出 `design.md`（D1–D6）；调用 `vr-critique` 交独立子 agent `ses_d3f607b2effehuLTVFmzEGB01f` 做 L3 工程评审，第 1 轮发现 2 项必须解决（多 P 元数据补取填 `source.title` 挡住 `link` 分 P 标题、短链显式 `p` 复用仍改写 `source.input`）及 8 项建议解决、3 项可不管。
- 2026-12-29 `S35-2`：修订 `design.md`：D1 元数据成功仅单 P 且标题空白才回填、保留其他字段宽容降级并明确只硬校验 `bvid`/`pages`；D2 固定同任务元数据在途/排队合并顺序、渲染层 `partFetch` 状态机并明确阶段 3/6 更新手动刷新规格句；D3 `TaskStore.createTask` 实例内创建串行与写失败清理、测试路径/夹具清单；D4 短链显式 `p` 复用不改写；D6/兼容/回归/回退/检查点/风险同步。同一评审者复查结论通过（0 必须）；2 项建议（N-01、N-02）与 1 项文案（N-03）已修订。
- 2026-12-29 `S35-2`：用户回复“确认”，阶段 2 方案门禁通过；提交 `17e3736` 并进入阶段 3（规格变更与任务清单）。
- 2026-12-29 `S35-3`：写 `specs/local-task-workspace/spec.md`、`specs/bilibili-video-metadata/spec.md` 与 `tasks.md`；按 `vr-task-breakdown` 做覆盖对照（AC1–AC11、全部场景落任务，`design.md` 的 3 个检查点分别落在 1.1、2.4、3.2 任务边界，依赖无循环），同步 `proposal.md` 能力清单；按用户“确认”选定的推荐默认通过阶段 3 门禁；提交 `24c29c7` 并进入阶段 4。
- 2026-12-29 `S35-4`：按任务依次实现并提交 1.1 `43dca96`、2.1 `87b1c8d`、2.2 `620df2d`、2.3 `1692d9e`、2.4 `0c29cc6`、格式 `31c5a45`、3.1 `76e39eb`、3.2 `d78bb4c`、4.1 `17536db`；`tasks.md` 全部勾选，检查点 1/2/3 记录于 `verification.md`。
- 2026-12-29 `S35-5`：规格一致性第 1 轮 0 CRITICAL/0 WARNING/0 SUGGESTION（`24c29c7..17536db`，任务 8/8、需求 11/11、场景 53/53、设计决定 6/6）；独立只读审查第 1 轮 4 SUGGESTION、第 2 轮 2 SUGGESTION 均处理关闭，第 3 轮复查 0C/0W/0S（`e2b0b02`）；`075e00e` 修正 `task-recovery-flow` 测试基座、`7c45c55` 修复 Windows 瞬态 rename 锁（`TaskStore.writeTask` 有限重试）、`378d2c4`/`d9bf8f0`/`c93c46b` 审查修复；最终回归 `c93c46b` 全量 50 文件 809 通过/3 跳过/0 失败，lint/typecheck/make/manifest/提交信息检查退出 0，回归/QA/验收/交付记录 `7556715`。
- 2026-12-29 `S35-6`：按 `vr-spec-sync` 合并 `.viberigor/specs/local-task-workspace/spec.md`（新增 2 条、替换 6 条）与 `.viberigor/specs/bilibili-video-metadata/spec.md`（替换 3 条）并自检通过；回写 `prd.md`、`architecture.md`、`rules/project.md`、`domain-model.md`、`roadmap.md`、`README.md`；manifest 重记规则与架构两项并 verify 13/13 `ok`；提交 `cc3ee11`。
- 2026-12-29 `S35-7`：写 `knowledge.md`（共用分 P 解析与 `metadata.pages`、详情自动补取与刷新合并、`tasks:createParts` 幂等批量、`TaskStore.createTask` 串行与清理、Windows 瞬态 rename 重试与队列链吞错根因）；归档需求目录至 `.viberigor/changes/archive/2026-12-29-task-detail-part-batch/`；基于 `cc3ee11` 刷新 `baseline.md`（全量 50 文件 812 项 809 通过/3 跳过，lint/typecheck/make 退出 0）；关闭执行段 35。

## 执行段 36

- 类型：功能新增（任务详情「视频信息」卡合集列表、打开/创建合集条目与多选批量创建并自动排队处理）。
- 需求目录：`.viberigor/changes/archive/2026-12-29-task-detail-collection-batch/`（L3，已完成并关闭）。
- 任务等级：L3（C3/R3：扩展任务元数据中匿名 `view` 的合集解析/缓存契约，新增任务详情合集列表与批量创建流程及固定 IPC，跨 external/shared/main/worker/renderer；改动 PRD「不展开合集」边界，需阶段 2 工程评审、阶段 4 检查点和阶段 5 独立审查）。
- 起点：`669d4b2`（`docs: 归档任务详情分 P 批量创建变更并刷新基线`）。
- 已确认范围（用户逐项回答，2026-12-29）：
  - 新开变更支持 B 站合集；入口放在任务详情「视频信息」卡，新建任务表单保持现状不展开合集。
  - 合集区域展示整个合集所有分区的全部集数并标记当前集，保留分区标题；已有任务条目按精确 `canonicalUrl` 标记，其余可创建。
  - 合集内某集自身是多 P 视频时，每集只对应一个条目（按该集 `page.page`，缺省 P1），不展开该集其他分 P。
  - 「批量处理」=勾选多个无任务合集条目批量创建独立任务并自动进入现有单通道队列；已有任务复用不重复创建；不新增跨任务批量重试/取消/删除等操作。
  - 选择其他合集条目不修改当前任务，而是打开已有任务或创建该集的独立新任务；合集数据通过现有匿名 `view` 接口获取并缓存，失败不阻塞七阶段流程。
- 阶段 1 产物：
  - `.viberigor/changes/task-detail-collection-batch/change.yaml`（`created: 2026-12-29`）。
  - `.viberigor/changes/task-detail-collection-batch/proposal.md`（Type feature / Level L3；What Changes 4 项；Existing Behavior To Preserve；Acceptance Criteria 11 条；Modified `local-task-workspace`、`bilibili-video-metadata`；Impact 含 PRD 合集边界更新）。

### 步骤表 36

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S36-1 | 需求与分级 | 逐项澄清入口、合集展示范围、合集内多 P 集处理、批量含义、改动范围、需保留行为与验收条件并获用户认可；写 `change.yaml`、`proposal.md`；等待阶段 1 门禁确认 | vr-clarify、vr-spec-propose | 已完成 | 澄清结论已获用户认可（入口=任务详情「视频信息」卡；展示整个合集全部分区并标记当前；合集内每集按 page 一条；批量=批量创建并进入现有单通道队列）；`change.yaml` 与 `proposal.md` 已写，用户回复“ok”确认阶段 1 范围与验收条件，提交阶段 1 产物 | 进入阶段 2 方案设计 |
| S36-2 | 方案 | 按 proposal、现有代码/规格与归档知识写 `design.md`（D1–D5、兼容、回归、回退、检查点）；完成 L3 工程评审并处理问题；等待用户确认方案与关键决定 | vr-spec-propose、vr-critique（工程评审） | 已完成 | `design.md` 已写（D1 合集数据模型与降级解析；D2 共用抓取与自动补取状态机；D3 单条复用与 `tasks:createCollectionEpisodes` 批量固定 IPC；D4 合集区域界面/状态；D5 兼容与阶段 6 文档边界）；独立子 agent 按 `vr-critique` 工程评审：0 必须解决、5 建议解决（page 缺失与损坏区分、未知合集加载/失败不隐藏、批量按展示顺序组装、当前集不依赖未声明字段、failed 旧任务验收口径）、3 可以不管；5 条建议解决已全部修订进 `design.md`/`proposal.md`/delta spec（解析侧缺失/null 缺省 1、存在但非法跳过；隐藏仅限 `null` 或有效集数 <=1；批量按展示顺序过滤去重；当前集用 `bvid`+`episodeNumber` 构造规范 URL；failed 旧任务显示失败+重试不自动请求），评审结论可进入阶段 3；用户指示“一口气干完，选择默认推荐的”，按默认推荐确认方案 | 进入阶段 3 规格与任务 |
| S36-3 | 规格与任务 | 写 `specs/bilibili-video-metadata/spec.md`、`specs/local-task-workspace/spec.md` 与 `tasks.md`（检查点 1–3 与端到端 4.1）；提交阶段 2/3 产物 | vr-spec-propose | 已完成 | delta spec 两份与 `tasks.md` 已写（任务 1.1、2.1、2.2、3.1、3.2、4.1，覆盖检查点 1–3 与端到端）；用户授权默认推进 | 进入阶段 4 按检查点实施 |
| S36-4 | 实施 | 按 `tasks.md` 先写失败测试再实现 1.1–4.1；检查点 1/2/3 记录到 `verification.md` 并逐任务提交；完成端到端集成测试与临时回退失败证据 | vr-implement、vr-verify-done | 已完成 | 任务 1.1 `8402969`、2.1 `f5165fc`、2.2 `6e785a5`、3.1/3.2 `a42a310`（合集详情区域/自动补取/单建/批量/隔离/样式，定向 renderer 163 项通过）、4.1 `37760cd`（新增 `tests/integration/task-detail-collection-flow.test.ts`，3 文件 237 项通过）；临时回退 `bilibili-view-collection.ts`/`bili-metadata-client.ts`/`task-orchestration.ts`/`ipc.ts`/`task-panel.ts` 到起点 `b394011` 确认集成测试失败（`collection` 为 `undefined`）并已恢复；`tasks.md` 全部勾选 | 进入阶段 5 全量回归、规格一致性检查与独立审查 |
| S36-5 | 回归与审查 | 全量回归 + lint/typecheck/make；规格一致性检查；独立只读代码审查并处理问题；记录到 `verification.md` | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 规格一致性检查记录于 `verification.md`（6 任务/8 需求/46 场景/D1–D5 均符合）；独立只读审查 0 CRITICAL、2 WARNING、2 SUGGESTION，已修复（合集在途状态按任务隔离、迟到单建成功仍对账列表、全损坏缓存按未知自动补取一次，新增 3 个渲染测试）；修复后全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 52 文件 878 通过/3 跳过/0 失败；lint/typecheck 退出 0；`npm run make` 成功（zip 158,803,434 字节） | 进入阶段 6 文档与正式规格同步 |
| S36-6 | 交付 | 合并正式规格；同步 PRD、架构、领域模型、roadmap、项目规则与 README；重记 manifest；写变更说明并提交 | vr-spec-sync、vr-git | 已完成 | `bilibili-video-metadata` 4 需求/13 场景、`local-task-workspace` 18 需求/93 场景已合并并自检；PRD R2/R14/MVP/不做什么/界面与流程/约束、架构、领域模型、roadmap、`rules/project.md`、README 已同步；`manifest verify` 13 项全部 `ok`；变更说明与同步报告写入 `verification.md`「阶段 6 验证」；推送/PR/合并/发布未做（需用户当次同意） | 进入阶段 7 经验记录、归档与基线更新 |
| S36-7 | 沉淀与归档 | 写 `knowledge.md`；归档需求目录；基于阶段 7 提交前 HEAD 刷新 `baseline.md`；关闭执行段 36 并提交 | vr-spec-archive、测试基线 | 已完成 | `knowledge.md` 已写并随需求目录 `git mv` 至 `.viberigor/changes/archive/2026-12-29-task-detail-collection-batch/`；`baseline.md` 基于 `17f9db1` 刷新（全量 52 文件 881 项 878 通过/3 跳过/0 失败 84.36s，lint/typecheck/make 退出 0，manifest 13/13 `ok`）；执行段 36 关闭 | 交付完成；等待用户决定推送/PR/合并/发布或开始下一变更 |

### 事件历史

- 2026-12-29 用户反馈：从任务详情无法看到 B 站合集的其他集，并展示 `[连载] 2026南京大学《生成式软件工程》(蒋炎岩)` 19 集合集截图；核实 `BV1pb8o6yE8f` 的 `view` 返回 `videos: 1`、`pages` 仅 1 项、`ugc_season` 含 19 个独立 BV 集。
- 2026-12-29 按 `vr-clarify` 逐项确认：新开变更支持合集；入口放任务详情「视频信息」卡；合集区域展示整个合集所有分区全部集数并标记当前、保留分区标题；合集内某集自身多 P 时每集按 `page.page`（缺省 P1）只列一条；批量=批量创建独立任务并自动进入现有单通道队列，复用不重复创建，不新增跨任务批量操作。
- 2026-12-29 开始执行段 36（L3），写出阶段 1 提案 `.viberigor/changes/task-detail-collection-batch/proposal.md` 并登记，停在阶段 1 门禁等待用户确认范围、验收条件与能力清单。
- 2026-12-29 用户回复“ok”确认阶段 1 范围与验收条件，提交 `4b0d87d`；写出阶段 2 `design.md` 并交独立子 agent 按 `vr-critique` 工程评审（0 必须解决、5 建议解决、3 可以不管），5 条建议解决全部修订；写出两份 delta spec 与 `tasks.md`。
- 2026-12-29 用户指示“一口气干完，选择默认推荐的”，按默认推荐确认阶段 2 方案与阶段 3 任务，进入阶段 4 连续实施（各检查点仍记录验证证据与恢复点提交）。
- 2026-12-29 阶段 4 完成：任务 1.1 `8402969`、2.1 `f5165fc`、2.2 `6e785a5`、3.1/3.2 `a42a310`、4.1 `37760cd`。检查点 1–3 与端到端集成验证均已记录于 `verification.md`，`tasks.md` 全部勾选；4.1 临时回退核心实现确认集成测试失败后已恢复。进入阶段 5：全量回归 52 文件 875 通过/3 跳过/0 失败，lint/typecheck 退出 0，`npm run make` 成功（`video2knowledge-win32-x64-0.1.1.zip` 22:32 生成）。
- 2026-12-29 阶段 5 完成：规格一致性检查记录于 `verification.md`；独立只读审查发现 0 CRITICAL、2 WARNING、2 SUGGESTION，已全部修复（合集在途状态按任务隔离、迟到单建成功仍对账列表、全损坏缓存按未知自动补取一次，新增 3 个渲染测试）；修复后全量 52 文件 878 通过/3 跳过/0 失败，lint/typecheck 退出 0，`npm run make` 成功（zip 158,803,434 字节）。
- 2026-12-29 阶段 6 完成：正式规格 `bilibili-video-metadata`（4 需求/13 场景）与 `local-task-workspace`（18 需求/93 场景）已合并并自检；PRD、架构、领域模型、roadmap、项目规则、README 已同步并重记 manifest（13 项 `ok`）；同步报告与变更说明写入 `verification.md`；提交 `17f9db1`。
- 2026-12-29 阶段 7 完成：写 `knowledge.md`；需求目录归档至 `.viberigor/changes/archive/2026-12-29-task-detail-collection-batch/`；基于 `17f9db1` 刷新 `baseline.md`（全量 52 文件 881 项 878 通过/3 跳过/0 失败 84.36s，lint/typecheck/make 退出 0）；manifest 13/13 `ok`；关闭执行段 36。

## 执行段 37

- 类型：功能新增（任务详情合集列表分区「全选/取消全选」切换按钮）。
- 需求目录：无（L1 任务，不建需求目录）。
- 任务等级：L1（C1/R1，仅 renderer 合集区域 DOM 交互与样式，不改 IPC、数据契约、状态机或持久化格式）。
- 起点：`f473b91`（`docs: 归档任务详情合集变更并刷新基线`）。
- 触发：用户附合集批量创建列表截图，要求在当前批量右上角增加全选按钮选项。
- 实现：
  - `src/renderer/task-panel.ts`：每个合集分区标题行右侧新增 `detail-collection-select-all-<分区索引>` 按钮；按该分区可创建合集条目（排除当前、已有任务、非法与重复项）计算全选集合；未全选时点击全选，已全选时点击取消全选；同步所有对应复选框（含跨分区重复键）与已选数量/批量按钮状态；无可用条目或合集操作在途时禁用，按钮文案在「全选」与「取消全选」间切换。
  - `src/renderer/styles.css`：新增 `.detail-collection-section-header` 标题行布局与 `.detail-collection-select-all` 红色文字按钮样式及禁用态。
  - `tests/unit/renderer-task-panel.test.ts`：新增 2 项渲染测试，覆盖分区全选/取消全选、跨分区互不影响、计数与批量按钮同步，以及无可用条目和批量提交中禁用。
- 验证：
  - 先新增 2 项测试运行 `npm test -- --run tests/unit/renderer-task-panel.test.ts -t "select-all"`，实现前 2 项失败；实现后同一命令 2 项通过。
  - `npm test -- --run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts` 2 文件 168 项通过。
  - `npm run lint` 与 `npm run typecheck` 退出 0；全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 52 文件 880 通过/3 跳过/0 失败。
  - 后续用户询问打包产物后重跑 `npm run make`：首次因运行中的 `out\video2knowledge-win32-x64\video2knowledge.exe` 锁定输出目录失败，经用户同意关闭应用后重跑成功；产物 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.1.zip`（158,803,677 字节，2026-12-30 00:26:24），`.vite/renderer/main_window/assets` 构建产物已含 `detail-collection-select-all`。
  - `git diff --check` 无输出。
- 交付：用户明确要求 push 代码并更新 release；`main` 已推送至 `origin/main`（`f473b91..8b04a03`，随后记录提交再推送）；GitHub Release `v0.1.1` 资产 `video2knowledge-win32-x64-0.1.1.zip` 已覆盖更新为 158,803,677 字节（SHA256 `5897bf95c91a24d6a30d238a52b4ef07d8bf597d988d8bbd3651ff3417024796`），release 说明同步补充合集批量创建、分区全选与 SHA256。真实桌面窗口人工目视复核未执行。
- 提交：本次提交（`feat: 合集分区列表增加全选切换按钮`）。

## 执行段 38

- 类型：Bug 修复（嵌入浏览器视图最小化恢复后空白）。
- 需求目录：无（L1 任务，不建需求目录）。
- 任务等级：L1（C1/R1，仅主进程 `BrowserWorkspace` 局部 bounds 状态回归，不改 IPC、数据契约或持久化格式）。
- 起点：`54b67e2`（`docs: 记录推送与发布产物更新`）。
- 触发：用户报告软件切出当前窗口再切回后，嵌入浏览器区域空白，状态仍显示“当前站点：chatglm.cn（加载中）”。
- 根因（`vr-debug` 三问）：
  - 产生处：`BrowserWorkspace.handleWindowResize` / `setBounds` 使用窗口 `getContentSize()` 做 clamp；窗口最小化时内容区为 `0×0`，把 `active.bounds` 覆盖为 `{ x: 0, y: 0, width: 0, height: 0 }`。
  - 触发条件：最小化→恢复。最小化触发 `resize`（0×0）与 `minimize`→`onHide`→`setVisible(false)`；恢复时 `resize` 再次 clamp 零 bounds，随后 `restore`→`onShow`→`setVisible(true)`，`showable` 要求 `bounds.width > 0 && bounds.height > 0` 不成立，视图保持隐藏；渲染层 host 尺寸与最小化前相同，`ResizeObserver` 不再上报 bounds，视图持续空白。
  - 开关：窗口最小化为 0×0 content size。纯焦点切换（Alt+Tab/覆盖窗口）实测不复现；真实打包版最小化恢复稳定复现：截图空白、CDP 显示嵌入页 `readyState=complete`/DOM 完整但 `document.visibilityState=hidden`，拖动窗口尺寸触发重新上报 bounds 后立即恢复为 `visible`。
- 修复：
  - `src/main/browser-workspace.ts`：`setBounds` 与 `handleWindowResize` 在 `getContentSize()`/传入内容尺寸宽高非正时直接返回，不覆盖已保存的有效 bounds；恢复后 `setVisible(true)` 继续使用原 bounds 并重新显示视图。
  - `tests/unit/browser-workspace.test.ts`：新增回归用例，模拟最小化期间 `handleWindowResize(0,0)`、`setBounds(0,0)`、`setVisible(false)` 后恢复，断言原 bounds 保留且视图重新可见；实现前失败（bounds 变为 `0×0`），实现后通过。
- 验证：
  - `npx vitest run tests/unit/browser-workspace.test.ts -t "keeps the last valid bounds across minimize/restore"`：实现前 1 失败；实现后通过。
  - `npx vitest run tests/unit/browser-workspace.test.ts tests/unit/window-security.test.ts`：2 文件 48 项通过。
  - `npm run lint` 与 `npm run typecheck` 退出 0；`git diff --check` 无输出。
- 提交：本次提交（`fix(browser): 最小化恢复后保留视图边界并重新显示`）。

## 执行段 39

- 类型：功能新增（任务产物清理与自动删除视频：`material` 重试成功后清理旧 attempt、设置面板自动删除开关、结果按钮改名与反馈）。
- 需求目录：`.viberigor/changes/task-cleanup-auto-delete-video/`。
- 任务等级：L3（C3/R3：改动任务编排素材成功分支与结果校验完成分支的核心行为，扩展 `settings.json` 持久契约与固定 IPC/preload，新增顶栏设置面板与开关 UI，并需改写 `bili23-download` 既有「旧 attempt 不删除」规约；需阶段 2 工程评审、阶段 4 检查点和阶段 5 独立审查）。
- 起点：`052a8a2`（`fix(browser): 最小化恢复后保留视图边界并重新显示`）。
- 已确认范围（用户逐项确认，2026-12-30）：
  - 旧 attempt 清理时机：新 `material` attempt 成功后清理；范围：删除除当前 attempt 外旧 `source/attempt-NNN` 目录，并移除 `task.json.artifacts` 中指向旧目录的记录，保留当前 attempt 记录。
  - 自动删除开关：默认关闭，入口为顶栏「设置」面板，持久化到 `settings.json`，开启后对后续完成（校验通过）的任务自动删除当前视频。
  - 「更新任务完成」按钮统一改名「任务完成」；点击仍执行结果校验；失败在按钮旁醒目提示；成功后显示完成状态。
- 阶段 1 产物：
  - `.viberigor/changes/task-cleanup-auto-delete-video/change.yaml`（`created: 2026-12-30`）。
  - `.viberigor/changes/task-cleanup-auto-delete-video/proposal.md`（Type feature / Level L3；What Changes 4 项；Existing Behavior To Preserve；Acceptance Criteria 11 条；Modified `bili23-download`、`task-recovery`、`application-settings`、`result-validation`；Impact 与阶段 1 已确认取舍）。

### 步骤表 39

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S39-1 | 需求与分级 | 逐项澄清旧 attempt 清理时机与记录处理、自动删除开关默认值与入口、按钮改名与反馈并获用户认可；写 `change.yaml`、`proposal.md`；等待阶段 1 门禁确认 | vr-clarify、vr-spec-propose | 进行中 | 澄清结论已获用户认可；`change.yaml` 与 `proposal.md` 已写，等待用户确认阶段 1 范围与验收条件 | 用户确认后提交阶段 1 产物并进入阶段 2 |
| S39-2 | 方案 | 写 `design.md`（清理实现、删除复用、设置字段/IPC/UI、按钮反馈、兼容/回归/回退与检查点）；完成 L3 独立工程评审并处理问题；等待用户确认方案 | vr-spec-propose、vr-critique（工程评审）、vr-frontend | 待开始 | — | — |
| S39-3 | 规格与任务 | 写四份 delta spec 与 `tasks.md`，用 `vr-task-breakdown` 检查粒度/依赖/可验证性；通过门禁并提交 | vr-spec-propose、vr-task-breakdown | 待开始 | — | — |
| S39-4 | 实施 | 按 `tasks.md` 先写失败测试再实现并逐任务提交；检查点记录到 `verification.md` | vr-implement、vr-verify-done | 待开始 | — | — |
| S39-5 | 回归与审查 | 全量回归、规格一致性、独立审查、QA 与验收证据写入 `verification.md` | vr-spec-verify、vr-code-review、vr-verify-done | 待开始 | — | — |
| S39-6 | 交付 | 合并正式规格，回写 PRD/架构/规则/领域模型等文档并写变更说明 | vr-spec-sync、vr-git | 待开始 | — | — |
| S39-7 | 沉淀与归档 | 写 `knowledge.md`，归档需求目录，刷新 `baseline.md`，关闭执行段并提交 | vr-spec-archive、vr-test-baseline、vr-git | 待开始 | — | — |

### 事件历史

- 2026-12-30 用户提出两项需求（清理 `material` 重试遗留旧 attempt 与记录；新增完成自动删除视频开关），并反馈结果按钮改名与失败提示。
- 2026-12-30 按 `vr-clarify` 逐项确认：旧 attempt 仅在新 attempt 成功后清理并移除旧记录；自动删除开关默认关闭、入口顶栏设置面板、持久化 `settings.json`、对后续校验通过任务生效；结果按钮统一「任务完成」，失败按钮旁醒目提示，成功显示完成状态。用户认可澄清结论。
- 2026-12-30 开始执行段 39（L3），写出阶段 1 提案 `.viberigor/changes/task-cleanup-auto-delete-video/proposal.md` 并登记，停在阶段 1 门禁等待用户确认范围、验收条件与能力清单。


## 执行段 40

- 类型（接入／升级／前置阶段／首版建设／任务）：任务（增量功能，Settings 全局配置增强与常驻 UI 入口）
- 目标与范围：扩展 `settings.json` Schema 至 10 字段，新增常驻三分页设置面板（常规/进阶/界面）与分页/全量重置，下载链路、Worker 超时、UI 状态读取 Settings；旧配置自动升级补全默认值。
- 关联需求或任务编号、需求目录：`settings-enhancement`；归档于 `.viberigor/changes/archive/2026-12-30-settings-enhancement/`。
- 任务等级（L0–L4）：L2（C3/R2）
- 开始时间：2026-12-30 13:47:00 +08:00
- 结束时间：2026-12-30 17:10:00 +08:00

### 计划文件清单

- 输入：`src/shared/settings-schema.ts`、`src/pipeline/settings-store.ts`、`src/main/ipc.ts`、`src/main/index.ts`、`src/main/window.ts`、`src/main/task-orchestration.ts`、`src/main/stage-job-runner.ts`、`src/external/bili23-client.ts`、`src/external/bili-material-client.ts`、`src/renderer/app.ts`、`src/renderer/settings-panel.ts`、`src/renderer/styles.css`、`src/worker/stage-worker.ts`、现有测试与 `baseline.md`。
- 固定产物：`change.yaml`、`proposal.md`、`design.md`、8 份 delta spec、`tasks.md`、`verification.md`、`knowledge.md`、8 份正式规格同步、`baseline.md` 刷新。

### 步骤

| 步骤 ID | 阶段 | 动作与完成条件 | 所用 Skill | 状态 | 产物与验证证据 | 下一动作 |
|---|---|---|---|---|---|---|
| S40-1 | 需求与分级 | 范围、16 条验收条件、5 项澄清与 L2 定级确认 | vr-spec-propose、vr-clarify | 已完成 | `change.yaml`、`proposal.md` | 进入阶段 2 |
| S40-2 | 方案 | `design.md` 含默认值表/影响/兼容/回归/回退/检查点，经独立工程评审与修订复查 | vr-spec-propose、vr-critique、vr-frontend | 已完成 | `design.md`；评审 17 必须/7 建议全部闭环 | 进入阶段 3 |
| S40-3 | 规格与任务 | 8 份 delta spec 与 31 个任务（CP1–CP5），依赖无环、每任务含 Files/Steps/Verify | vr-spec-propose、vr-task-breakdown | 已完成 | 8 份 `delta.md`、`tasks.md` | 进入阶段 4 |
| S40-4 | 实施 | CP1–CP5 全部实现，31 任务打勾 | vr-implement、vr-verify-done | 已完成 | `verification.md` 任务验证全通过 | 进入阶段 5 |
| S40-5 | 回归与审查 | 全量回归、规格一致性、问题修复与 QA/AC 证据 | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 58 文件 926 通过 / 3 跳过 / 0 失败；lint/typecheck/make 退出 0 | 进入阶段 6 |
| S40-6 | 交付 | 8 份新能力正式规格同步；按用户要求保持未提交、未开 PR | vr-spec-sync | 已完成 | `.viberigor/specs/<8 能力>/spec.md`；`verification.md` 交付节记录未做原因 | 进入阶段 7 |
| S40-7 | 沉淀与归档 | `knowledge.md`、归档需求目录、刷新 `baseline.md`、关闭执行段 | vr-spec-archive、vr-test-baseline | 已完成 | `.viberigor/changes/archive/2026-12-30-settings-enhancement/`；`baseline.md` 已刷新；执行段关闭 | 无 |

### 事件历史

- 2026-12-30 `S40-1`：用户审查现有 Settings 仅 4 字段且无常驻入口，提出扩展配置并新增设置面板；完成 5 项澄清（代理/UA 仅素材下载链路、窗口状态默认开启、两档重置、源画质选项、导入导出 P2），L2 提案与 16 条 AC 通过门禁。
- 2026-12-30 `S40-2`：`design.md` 完成，独立工程评审 17 必须/7 建议/3 可不管，修订后复查通过。
- 2026-12-30 `S40-3`：8 份 delta spec 与 31 任务（CP1–CP5）完成，任务拆解修订依赖与 Verify 后门禁通过。
- 2026-12-30 `S40-4`：CP1–CP5 实施完成。修复 4 项集成暴露缺陷：`SettingsStore.updateSettings` 白名单校验与 `enqueueWrite` 串行队列、`PAGE_DEFAULTS` 移除受保护 `autoDeleteVideo`、`Bili23Client` 显式质量写入已有 config、`bili23Command` 经 `readCommandSetting` 注入且编排层不出现外部边界禁用的字面量。
- 2026-12-30 `S40-5`：`npm run typecheck`、`npm run lint`、`npm test`（58 文件 926 通过 / 3 跳过 / 0 失败）与 `npm run make` 通过；`make` 暴露主进程顶层 `await` 导致 CJS `INVALID_TLA_FORMAT`，改为 `startApplicationShell` 的 `onShellReady` 返回 `createOptions` 后通过；存量 `task-lock.test.ts` R2 计时偶发失败已记入基线已知失败。
- 2026-12-30 `S40-6`：8 份 delta spec 均为 ADDED，已同步新建 `.viberigor/specs/` 下 8 份正式规格；按用户要求全部改动保持未提交，未推送/开 PR。
- 2026-12-30 `S40-7`：写 `knowledge.md`，归档需求目录至 `.viberigor/changes/archive/2026-12-30-settings-enhancement/`，刷新 `baseline.md`；修复执行记录历史 UTF-8 编码损坏（从 `git HEAD` 恢复并核对中文可读）；执行段 40 关闭。

## 执行段 42

- 类型：缺陷修复（L1，`BV1gYSszhExp` material 阶段下载立即失败）。
- 需求目录：无（L1 不建需求目录）。
- 任务等级：L1（C1/R1）。
- 起点：`58a38c8`。
- 根因：`ALLOWED_MEDIA_HOST_SUFFIXES` 只列 `.bilivideo.com`/`.hdslb.com`/`.bilibili.com`，B 站已把视频/音频流迁到 `*.mcdn.bilivideo.cn` 与 `*.edge.mountaintoys.cn`，playurl 返回的 30 个媒体 URL 全部被 `isAllowedMediaUrl` 过滤掉，material 阶段在 `no allowed media stream URLs` 处立即失败（每次约 1 秒，与任务记录 4 次重试耗时吻合），task.json 只落通用文案「下载失败。」。
- 修复：
  - `src/external/bili-media-download.ts`：`ALLOWED_MEDIA_HOST_SUFFIXES` 补 `.bilivideo.cn` 与 `.mountaintoys.cn`（后缀匹配策略与 `.hdslb.com` 一致，旧行为保留）。
  - `src/shared/evidence-contracts.ts`：`StageErrorInfo` 新增可选 `diagnostic?: string | null`。
  - `src/external/bili-material-client.ts`：`fail()` 把 `diagnostic` 合并进 `error` 对象（`{ ...base, diagnostic }`）。
  - `src/main/task-orchestration.ts`：`applyStageError` 把 `event.error.diagnostic` 拼进 `stage.message`（`下载失败。（<diagnostic>）`），无 diagnostic 时保持原消息。
- 测试：
  - `tests/unit/bili-media-download.test.ts`：新增回归用例「accepts the CDN hosts Bilibili currently returns for playurl」（先红后绿）。
  - `tests/unit/bili-material-client.test.ts`：新增「surfaces the rejected media host in the diagnostic when no stream URL is allowed」，断言 `error.diagnostic === 'no allowed media stream URLs'` 且 JSON 序列化不含 Cookie。
  - `tests/integration/task-orchestration.test.ts`：新增两条——带 diagnostic 时 `stage.message` 透传具体原因；无 diagnostic 时保持通用消息。
  - 真实端到端冒烟：用真实 `BiliMaterialClient` 下载 `BV1gYSszhExp` 成功（`video.mp4` 262,795,473 字节 1080P、`ai-zh.srt` 30,472 字节、`video.nfo` 500 字节），临时用例文件已删除。
- 验证：全量 `npm test` 58 文件 / 930 passed / 3 skipped / 0 failed；`npm run lint` 退 0；`npm run typecheck` 退 0；提交信息检查 `58a38c8` 通过。
- 遗留：工作区有未跟踪目录 `.viberigor/changes/settings-panel-enhancement/`（非本次创建，属执行段 40 遗留副本），未动，待用户决定。
- 推送：用户明确同意后已推送 `58a38c8`、`7b5ae06`、`af94c65` 到 `origin/main`（`eef4200..af94c65`）；未开 PR、未合并、未发布。

## 执行段 43

- 类型：设置面板改进（任务根目录修改入口、开关标签左对齐修复、自动删除按产物类型独立控制）。
- 需求目录：`.viberigor/changes/settings-panel-enhancement/`（已归档至 `.viberigor/changes/archive/2026-12-30-settings-panel-enhancement/`）。
- 任务等级：L2（C2/R2：改动集中于设置子系统 schema/store/IPC/preload/渲染层与任务编排删除分支；新增字段默认值向后兼容，无需数据迁移）。
- 起点：`fc211ac`（`docs: 记录执行段 42 已推送到 origin/main`）。
- 已确认范围（用户前期逐项确认 + 阶段 5 裁决）：
  - 常规页顶部新增「任务根目录」字段（只读路径 +「选择」按钮，调用 `chooseTaskRoot`，成功后刷新）。
  - 开关行布局修复：`.settings-switch-field` 改 flex，label 左对齐、`defaultHint` 右对齐。
  - 自动删除由单一 `autoDeleteVideo` 扩展为 4 个独立布尔（`autoDeleteVideo`/`autoDeleteSubtitles`/`autoDeletePackage`/`autoDeleteFinalNote`），UI 为多选下拉；新增 `settings:setAutoDeleteSettings(partial)` IPC（部分更新，未知键/非布尔拒绝）；`settings:setAutoDeleteVideo` 保留兼容但渲染层不再使用；legacy `updateSettings` 拒绝 4 个 autoDelete 字段。
  - 阶段 5 审查裁决（C1）：补齐删除实现——校验通过后按开关实际删除对应产物，而非改文档迁就空转开关。
- 阶段 4 提交：`d6e22ee`（代码：13 文件 +459/-19）、`6a15335`（需求目录文档）。
- 阶段 5 提交：`8eae2bf`（fix：`src/main/task-orchestration.ts` 新增 `isAutoDeleteFieldEnabled` 通用 reader 与 4 个显式方法、`resolveTaskRelativeFile` 遍历防护、`removeCurrentAttemptSubtitles/Package/FinalNote` 镜像既有视频删除助手（paths/subtitle/package 结构体置空、current artifact 置 `deleted`、不调 updateTask），`validateAndComplete` 成功分支按 4 开关逐一执行；`tests/integration/result-validation-flow.test.ts` 新增「四开关全开→四类产物删除且用户草稿保留」「仅开视频→其余保留」2 条先红后绿用例）。
- 阶段 6 提交：`a0bb737`（`application-settings` spec：「Auto-delete video setting」整块替换为「Auto-delete settings by product type」含删除接线场景；`settings-management` spec：任务根目录字段 3 场景 + 新增「Switch field layout」「Auto-delete by product type (settings panel UI)」；PRD 新增 R16 与自动删除生效状态条目；架构文档补 `settings:update`/`settings:setAutoDeleteVideo`(legacy)/`settings:setAutoDeleteSettings` 三条 IPC 契约；manifest 重记 architecture.md 哈希）。
- 阶段 7：`knowledge.md` 已写（按产物类型扩展开关须验证每项行为有实际挂接、AC 避免只验方法存在、删除类开关需同步清空 paths/artifact lifecycle）；需求目录 `git mv` 归档；`baseline.md` 基于 `a0bb737` 刷新（58 文件 932 通过/3 跳过/0 失败 114.08s、lint/typecheck 退 0、`npm run make` 退出 0、manifest verify 13/13 `ok`）；关闭执行段 43。
- 验证汇总：全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 58 文件 932 通过/3 跳过/0 失败；`npm run typecheck`、`npx eslint`、`npm run make` 退出 0；`task-lock.test.ts` R2 已知偶发（阶段 5 出现 1 次，复跑 14/14 通过）。独立审查子 agent 因模型限流失败（第二次），按执行段 41 先例降级主执行者自查（1 CRITICAL 已修复，0 WARNING，0 SUGGESTION）。
- 推送：未推送（`d6e22ee`/`6a15335`/`8eae2bf`/`a0bb737` 及本次归档基线提交均在本地 `main`）；未开 PR、未合并、未发布，待用户决定。

## 执行段 44

- 类型：缺陷修复（L1，`BV1gYSszhExp` material 阶段 `NETWORK_ERROR` 只落通用文案、无法区分代理故障与 B 站侧故障）。
- 需求目录：无（L1 不建需求目录）。
- 任务等级：L1（C1/R1）。
- 起点：`d74fadf`（执行段 43 归档基线提交）。
- 根因（已向用户交付诊断报告）：用户级环境变量 `HTTP_PROXY`/`ALL_PROXY=http://127.0.0.1:7897`（Clash）+ `settings.proxy` 为空 → `proxyUrlFromEnv`（`bili-media-download.ts:36-47`）让 CDN 下载走 Clash；当时 Clash 路由瞬时故障导致 6 个候选 URL 全部失败。`downloadFromCandidates`（原 743-773 行）吞掉全部单候选错误（每 URL 2 次尝试、仅 ENOSPC 重抛），`fail('NETWORK_ERROR', 'video/audio stream download failed')` 只落通用文案，真实底层错误（如 `ECONNREFUSED 127.0.0.1:7897`）不可见。复现：直连 ~20.15 MB/s 正常、走 7897 代理 ~19.40 MB/s 正常、死代理 9999 端口 5ms 内 `ECONNREFUSED`；当前网络健康，故障为瞬时。鉴权无问题（SESSDATA 在、view/playurl code 0）。
- 修复（提交 `696e174`，2 文件 +91/-11）：
  - `src/external/bili-material-client.ts`：`downloadFromCandidates` 改为返回 `Promise<{ ok: boolean; lastError: unknown }>`，catch 中先记录 `lastError` 再判断 ENOSPC 重抛（ENOSPC 行为不变，仍由 `downloadEpisode` catch 映射 DISK_FULL）；两处调用点改为读取 `outcome.ok`/`outcome.lastError`；新增 `describeStreamDownloadFailure(label, error)` 助手——优先取 `sanitizeErrorMessage`（200 字符截断、过滤 cookie/凭据/盘符路径行）产物，为空时回退 `error.code`，再无则裸文案，产出 `video stream download failed: <detail>` / `audio stream download failed: <detail>` 形式的 diagnostic 传入既有 `fail('NETWORK_ERROR', ...)`。
  - `tests/unit/bili-material-client.test.ts`：新增 2 条用例——视频全候选失败、音频全候选失败时 `NETWORK_ERROR` 的 `diagnostic` 精确等于 `video/audio stream download failed: mirror failed`（fake `download` 抛 `Error('mirror failed')`，复用既有 `failDownloadUrlPart` 机制），并断言结果 JSON 不含 `secret-` 凭据泄漏。
  - 契约向后兼容：`fail()` 签名、`MaterialDownloadOutcome` 结构、`download-contracts.ts` NETWORK_ERROR 契约均未改；diagnostic 展示由既有 `task-orchestration.ts` 的 `（<diagnostic>）` 拼接完成。
  - 临时诊断脚本 `scripts/diagnose-bili.ts`、`scripts/diagnose-bili2.ts` 未提交，提交前已删除。
- 验证汇总：`npm test` 58 文件 934 通过/3 跳过/0 失败（36.25s，含新增 2 条）；`npm run lint` 退出 0；`npm run typecheck` 退出 0。
- 待办（沿用执行段 43 遗留，未选）：推送/PR/发布本地提交（`d6e22ee`/`6a15335`/`8eae2bf`/`a0bb737`/`d74fadf`/`696e174`）；范围外 `I-003`；存量审查 #3；desktop-window QA。
- 关闭执行段 44。

## 执行段 45

- 类型：缺陷修复（L1，`BV1gYSszhExp` 在应用内下载时 B 站 CDN 对全部候选 URL 返回 HTTP 403）。
- 需求目录：无（L1 不建需求目录）。
- 任务等级：L1（C1/R1）。
- 起点：`3b89ec3`（执行段 44 状态记录提交）。
- 根因（探针对照已实锤）：B 站 CDN WAF（`server: openresty`）对**空/缺失的 User-Agent** 一律 403。同一新鲜 CDN URL 四组对照：`User-Agent: `（空值）403、不发 UA 403、bili23 Edge UA 200（241,291,654 字节）、Chrome UA 200；直连与 Clash 7897 代理均 200，排除出口 IP/代理/签名 URL 过期因素。应用侧触发链：`settings.json` 中 `customUserAgent: ""`（空字符串，非 nullish）→ `task-orchestration.ts:3132` / `stage-worker.ts:655-656` 透传 → `bili-material-client.ts` 原 UA 解析 `this.customUserAgent ?? (config.user_agent 非空 ? ... : DEFAULT)` 中 `"" ?? ...` 取到空串，config 的 `user_agent`（bili23 Edge UA）与 `DEFAULT_USER_AGENT` 分支永远不可达 → API 阶段（nav/view/playurl）不校验空 UA 照常 code 0，一到 CDN 流下载即 403。
- 修复：`src/external/bili-material-client.ts` `downloadEpisode` 的 UA 解析改为三段非空判定——`customUserAgent` 为非空字符串才使用，否则回退 config `user_agent`（非空），再否则 `DEFAULT_USER_AGENT`（与既有 config 分支同风格，`typeof` + `length > 0` 守卫）。构造器默认 `getJson` 的 UA 注入（原 436-438 行）本就 truthy 守卫，无需改。
- 测试：`tests/unit/bili-material-client.test.ts` 新增回归用例「falls back to the config user_agent when customUserAgent is an empty string」（先红后绿：修复前断言 `User-Agent` 期望 `test-agent` 实得 `''`），断言全部 API 调用与全部媒体下载调用的 `User-Agent` 均为 `test-agent`。
- 验证汇总：全量 `npm test` 58 文件 935 通过/3 跳过/0 失败（31.50s，含新增 1 条）；`npm run lint` 退出 0；`npm run typecheck` 退出 0。
- 临时诊断脚本 `C:\Users\ThinkPad\AppData\Local\Temp\opencode\bili-ua-probe.mjs`、`bili-repro.mjs` 位于会话临时目录，不在仓库内，无需清理仓库文件。
- 待办（沿用执行段 44 遗留，未选）：推送/PR/发布本地提交（`d6e22ee`/`6a15335`/`8eae2bf`/`a0bb737`/`d74fadf`/`696e174`/`3b89ec3` 及本次修复提交）；范围外 `I-003`；存量审查 #3；desktop-window QA。
- 关闭执行段 45。

## 执行段 46

- 类型：缺陷修复（L1，`BV1gYSszhExp` UA 修复后 material 转为 `DOWNLOAD_FAILED: ffmpeg merge failed`，尝试 #10-#12）。
- 需求目录：无（L1 不建需求目录）。
- 任务等级：L1（C1/R1）。
- 起点：`fc9d3b4`（执行段 45 状态记录提交）。
- 现场与诊断改动：尝试 #10 报通用文案后，`src\external\bili-material-client.ts` 合并 catch 由 `fail('DOWNLOAD_FAILED', 'ffmpeg merge failed')` 改为透出 `sanitizeErrorMessage(error)`（沿用脱敏/截断规则），重打包后用户重试（尝试 #12）拿到真实根因：`ffmpeg merge failed: The argument 'file' cannot be empty. Received ''`——这是 Node `child_process.spawn('')` 的 TypeError，不是 ffmpeg 输出。
- 根因（实锤）：`settings.json` 中 `ffmpegPath: ""`（空串默认值）→ `task-orchestration.ts:3133` 原样透传（material 阶段 `networkAndPaths` 无空串守卫，bilibili command 在 `:3139-3142` 有 `!== ''` 守卫故 environment 未踩坑）→ `stage-worker.ts:658-660` `!== undefined` 判定透传 → `defaultRunFfmpeg` 原 `const ffmpegCmd = this.ffmpegPath ?? 'ffmpeg'` 中 `"" ?? ...` 取到空串 → `spawn('')` 同步抛 `ERR_INVALID_ARG_VALUE`（进 executor 同步抛出→Promise reject→catch 落 DOWNLOAD_FAILED）。与执行段 45 空串 `customUserAgent` 同一 bug 类（空串短路 `??`）。
- 对照复现存档：尝试 #10 期间 `C:\Users\ThinkPad\AppData\Local\Temp\opencode\bili-ffmpeg-probe.mjs` 用应用相同 UA/playurl/ffmpeg 参数拉真实 `avc1.640033`+`mp4a.40.2` 流并合并，ffmpeg exit=0、merged 262,795,473 字节（含 `HTTPS_PROXY=7897` 对照），证明素材与 ffmpeg 8.0.1 本身无恙，差异仅在 app 传给 spawn 的命令串。
- 修复（提交 `48e56a9`）：新增导出 `resolveFfmpegCommand(ffmpegPath)`——非空字符串才用自定义路径，空串/undefined/非字符串回退 `'ffmpeg'`；`defaultRunFfmpeg` 改用它解析。`tests\unit\bili-material-client.test.ts` 新增「falls back to system ffmpeg when ffmpegPath is empty or undefined」（先红：导出不存在，后绿）。
- 验证汇总：全量 `npm test` 58 文件 936 通过/3 跳过/0 失败（38.24s，含新增 1 条）；`npm run lint` 退出 0（prettier --fix 一次换行）；`npm run typecheck` 退出 0。
- 已核对无坑：`bili23-client.ts:133` `options.bili23Command ?? options.command ?? 'bili23'` 存在同型空串风险，但唯一来源 `task-orchestration.ts:3139-3142` 已有 `command !== null && command !== ''` 守卫，本次不改（留存量审查 #3 关注）。
- 重新打包（执行段 46 第二次，代码含本修复 + 诊断透出改动）：`npm run make` 完成（`video2knowledge.exe` 08:51:51、zip 08:52:18），旧 app 进程已先关闭。
- 用户验证（2026-12-31）：新包中重试 `BV1gYSszhExp` 下载成功，material 阶段通过，问题闭环。关闭执行段 46。
- 临时诊断脚本 `bili-ua-probe.mjs`/`bili-repro.mjs`/`bili-ffmpeg-probe.mjs` 位于会话临时目录，不在仓库内。
- 待办（沿用遗留，未选）：推送/PR/发布本地提交（现共 12 个未推送：`d6e22ee`…`f58a2c6`）；范围外 `I-003`；存量审查 #3；desktop-window QA。

## 执行段 47

- 类型：设置面板 UI 形态替换（L2，「处理完成后自动删除」由 `<select multiple>` 多选下拉改为 4 个复选框）。
- 需求目录：`.viberigor/changes/settings-auto-delete-checkboxes/`。
- 任务等级：L2（C1/R1：仅渲染层控件形态 + 单测改写 + 正式规格措辞同步；字段/IPC/编排语义不变，无数据迁移）。
- 起点：`0abc3a7`（执行段 46 用户确认提交）。
- 用户已确认：UI 形式为 4 个复选框（纵向排列）；保存时机为每个复选框 change 即保存（不引入手动保存按钮）。
- 步骤：

| S47-1 | 需求与分级 | 范围、验收条件、等级与影响清楚，用户确认提交 | vr-spec-propose | 已完成 | 建需求目录与 `change.yaml`，写 `proposal.md`（MODIFIED `settings-management` 一条 Requirement + 3 Scenario 措辞，3 条 What Changes，7 条 AC，L2）；testid 策略标为待阶段 2 决定 | 阶段 2 方案 |
| S47-2 | 方案与门禁 | 方案决定、影响与兼容性明确，用户确认提交 | vr-spec-propose（design.md） | 已完成 | 写 `design.md`：4 复选框 change-即-全量保存（用户已确认）；行结构复用 `switchRow` 的 class 体系但不直接调用（避免逐行默认提示），整组交给 `fieldRow`；testid 按复选框拆分（`settings-auto-delete-{video,subtitles,package,final-note}`），废弃 `settings-auto-delete-types`（仅单测引用）；CSS 增 `.settings-check-group` 删 `select[multiple]` 死规则 | 阶段 3 规格与任务 |
| S47-3 | 规格与任务清单 | 规格变更与任务清单完整，每个任务有 Files/Verify，依赖顺序成立 | vr-spec-propose（spec delta + tasks.md） | 已完成 | 写 `specs/settings-management/spec.md` MODIFIED 整块替换一条 Requirement + 3 Scenario（措辞改为复选框组，字段/IPC/失败语义不变）；写 `tasks.md` 3 组 4 任务（1.1 测试先行 → 2.1 实现 → 2.2 CSS → 3.1 端到端），依赖顺序成立，无循环 | 阶段 4 执行 |
| S47-4 | 执行任务 | 每个任务有测试或说明、Verify 通过并打勾提交 | vr-implement | 已完成 | 1.1 改写测试（红灯：`Missing element: settings-auto-delete-video`，其余 5 用例通过）；2.1 `settings-panel.ts` 4 复选框 change-即-全量保存（6/6 通过）；2.2 CSS 增 `.settings-check-group` 删 `select[multiple]` 死规则（`rg` 无残留）；3.1 定向 32/32、全量 58 文件 936 通过/3 跳过/0 失败、lint/typecheck 退出 0；写 `verification.md` 阶段 4 记录，tasks.md 全勾 | 阶段 5 验证 |
| S47-5 | 回归与审查 | 规格一致性检查、代码审查、问题修复并留证据 | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 规格一致性：CRITICAL 0 / WARNING 0 / SUGGESTION 1（S1 保存失败态无用例）；代码审查（子 agent + 主执行者核实）：CRITICAL 0、WARNING 1（W1 并发保存「后返回者赢」回退）、SUGGESTION 1（S2，与 S1 同源）。W1 已修复：`settings-panel.ts:254` `autoDeleteSaveSeq` 序号守卫 + 回归用例（有效性验证：禁用守卫该用例失败、恢复后通过）；S1/S2 已补「自动删除保存失败时显示错误且不更新内存设置」用例；修复后定向 9/9、全量 58 文件 939 通过/3 跳过/0 失败、lint/typecheck 退出 0、`rg 'settings-auto-delete-types|select\[multiple\]'` 无匹配；结果写入 `verification.md`「## 规格一致性」「## 审查」节 | 阶段 6 交付 |
| S47-6 | 交付 | 规格同步、变更说明、提交、推送 | vr-spec-sync、vr-git | 已完成 | 规格同步：`.viberigor/specs/settings-management/spec.md` MODIFIED 整块替换为复选框组措辞（无残留差异）；`prd.md` R16 回写为复选框组；变更说明写入 `verification.md`「## 交付」（项目无 CHANGELOG）；PR 未做（项目流程直接推送 origin main）、CI 未做（仓库无 GitHub Actions 工作流）、合并即推送本身；提交 `ba3312f`（3 文件）；`git push origin main` 成功（`fc211ac..ba3312f`，用户当次同意） | 阶段 7 归档 |
| S47-7 | 沉淀与归档 | knowledge.md、需求目录归档、基线更新、执行段关闭 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md`（W1 并发保存「后返回者赢」根因与序号守卫方案、testid 拆分与死规则清理、applyPartial 留档不动的边界）；需求目录移至 `.viberigor/changes/archive/2026-12-31-settings-auto-delete-checkboxes/`；`baseline.md` 刷新（939 通过/3 跳过/0 失败，基于提交 `ba3312f`；本轮阶段 7 全量首跑遇 task-lock R2 已知偶发失败 1 次，单文件复跑 14/14 通过确认为抖动，全量重跑通过）；I-003 经用户确认后提交为 GitHub issue #1，`issues.md` 回写提交方式/位置与状态 | 收尾 |

## 执行段 48

- 类型：错误码拆分 + 重复渲染修复（L2，字幕阶段零候选与语言不匹配共用 `SUBTITLE_NO_AVAILABLE`，失败文案无法区分「没有字幕文件」和「有字幕但语言不匹配」，且任务详情把重试指引渲染了两遍）。
- 需求目录：`.viberigor/changes/subtitle-no-tracks-error-split/`。
- 任务等级：L2（C3/R3：错误表 1 条 + 流水线 1 分支 + UI 1 分派 + 4 个测试文件；仅本地错误文案与渲染，无任务数据/包/成功路径变化）。
- 起点：`ba3312f`（执行段 47 提交）。
- 用户已确认（澄清结论，批准一口气跑完实现）：零候选 → 新码 `SUBTITLE_NO_TRACKS`（needsUser，文案「该视频未提供字幕（素材目录中没有字幕文件。）」/「请手工将该视频的字幕 .srt 文件放入素材目录后重试；MVP 不执行 ASR 转写。」，UI 不渲染语言选择器、显示素材目录绝对路径）；语言不匹配保持 `SUBTITLE_NO_AVAILABLE` + 语言选择器；删除 task-panel 硬编码重复指引（testid `subtitle-guidance`）；`stage-worker.ts` L415 package 防御守卫保持旧码；renderer 经可选 `getSettings` 取 `taskRootPath`，拿不到时不显示路径行。
- 步骤：

| S48-1 | 需求与分级 | 范围、需保留行为、验收条件、等级与影响清楚，用户确认提案 | vr-spec-propose、vr-clarify | 已完成 | 诊断失败任务 `BV1Ugtb6KEsf-p1`（B 站 player API 字幕列表为空、`discoverSubtitles` 0 个 .srt 候选、`selectSubtitle` L340 落通用文案）；建需求目录与 `change.yaml`；写 `proposal.md`（两场景拆分、3 条 What Changes、6 条 AC、Preserve、L2 定级 C3/R3）；澄清结论获用户批准并要求一口气跑完 | 阶段 2 方案 |
| S48-2 | 方案与门禁 | 方案决定、影响与兼容性明确 | vr-spec-propose（design.md） | 已完成 | 写 `design.md`：新码语义与已批准文案、零候选分支改码/语言分支不动、UI 按 code 分派（NO_AVAILABLE 选择器 + 删重复指引；NO_TRACKS 显示 `taskRootPath + '/' + taskId + '/' + paths.source` 绝对路径、拿不到时不显示路径行）、`getSettings` 为 TaskApi 可选方法（缺失时降级）、守卫保持旧码；历史任务旧 code 不迁移、未知 code 走通用渲染；L2 无 Checkpoints 节、Open Questions "None" | 阶段 3 规格与任务 |
| S48-3 | 规格与任务清单 | 规格变更与任务清单完整，每个任务有 Files/Verify，依赖顺序成立 | vr-spec-propose（spec delta + tasks.md） | 已完成 | 写 `specs/subtitle-evidence-package/spec.md` MODIFIED 两条需求整块替换（「Candidate SRT discovery and subtitle selection」需求句尾拆两码 + 零候选改新码场景 + 新增语言不匹配场景，其余 4 场景原样带上；「Task detail displays subtitle and package state」需求句按 code 分派 + 新增「无字幕轨显示素材目录路径、无语言选择器」场景，其余场景带上）；写 `tasks.md` 4 组 5 任务（1.1 → 1.2 → {2.1, 3.1} → 4.1），依赖无环、逐任务有 Verify | 阶段 4 执行 |
| S48-4 | 执行任务 | 每个任务有测试或说明、Verify 通过并打勾提交 | vr-implement | 已完成 | 1.1 错误表新增 `SUBTITLE_NO_TRACKS`（needsUser，文案不含路径），契约测试 6/6，提交 `c4f7091`；1.2 零候选分支改用新码（红灯：旧码断言失败 → 绿灯 9/9），提交 `c627d12` + 记录 `367c821`；2.1 `task-panel.ts` 按 code 分派（NO_AVAILABLE 只留语言选择器、删硬编码重复指引 `subtitle-guidance`；NO_TRACKS 不渲染选择器、经可选 `getSettings` 显示素材目录绝对路径，拿不到时不显示），红灯 2 failed → 绿灯 124/124，提交 `39f84c0` + 记录 `e47e510`；3.1 `stage-worker-pipeline` 零候选用例断言改新码（`stage-worker.ts` L415 package 守卫保持旧码不动），红灯 → 绿灯 5/5，提交 `c71d1f5` + 记录 `f2b6a9b`；4.1 lint/typecheck 修复（prettier 格式、`getSettings` 改属性式声明兼容 `exactOptionalPropertyTypes`），提交 `05d6b60`；全量 58 文件 945 项 942 通过/3 跳过/0 失败，lint/typecheck 退出 0，tasks.md 全勾并记录验证，提交 `408c2f2` | 阶段 5 验证 |
| S48-5 | 回归与审查 | 规格一致性检查、代码审查、问题修复并留证据 | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 规格一致性：CRITICAL 0 / WARNING 0 / SUGGESTION 0；代码审查（独立子 agent，`b564cb8..408c2f2`）：CRITICAL 0 / WARNING 0 / SUGGESTION 1（NO_TRACKS 分支路径行过渡文案「素材目录：正在读取…」），按「只纠正文档」处理——`design.md` Risks 补过渡态与静默移除为已接受行为；两份结果写入 `verification.md`「## 规格一致性」「## 审查」节，提交 `a816cff` | 阶段 6 交付 |
| S48-6 | 交付 | 规格同步、变更说明、提交、推送 | vr-spec-sync、vr-git | 已完成 | 规格同步：`.viberigor/specs/subtitle-evidence-package/spec.md` 两条 MODIFIED 需求整块替换（「Candidate SRT discovery and subtitle selection」拆两码 + 零候选新码/语言不匹配场景；「Task detail displays subtitle and package state」按 code 分派 + 素材目录路径场景），提交 `db73995`（1 文件，+15/-5）；项目无 `prd.md` 不回写；PR 未做（项目流程直接推送 origin main）、CI 未做（仓库无 GitHub Actions 工作流）、推送待用户当次同意 | 阶段 7 归档 |
| S48-7 | 沉淀与归档 | knowledge.md、需求目录归档、基线更新、执行段关闭 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md`（新码语义与 UI 分派约定、`stage-worker` package 守卫保持旧码的理由、`exactOptionalPropertyTypes` 下可选方法签名属性拒绝显式 undefined 需属性式声明、历史任务旧 code 不迁移/未知 code 走通用渲染）；需求目录移至 `.viberigor/changes/archive/2026-12-31-subtitle-no-tracks-error-split/`，提交 `a51555d`（chore，7 文件）；`baseline.md` 刷新（基于 `a51555d`，58 文件 945 项 942 通过/3 跳过/0 失败，端到端行补 NO_TRACKS 渲染备注，覆盖缺口补人工 QA 待执行 bullet）；关闭执行段 | 收尾 |
- 待办：(a) 验收（可选，待用户）：向 `C:\Users\ThinkPad\Desktop\20261231T042319-BV1Ugtb6KEsf-p1\source\attempt-001\` 放 .srt 后重试，验证 NO_TRACKS 渲染与素材目录路径行；(b) 已完成：经用户同意升版本 v0.1.2（6 文件）提交 `2d46d1e`（`chore(release): 升级版本至 0.1.2`，58 文件 945 项 942 通过/3 跳过、lint/typecheck 退出 0），连同执行段 44–48 全部本地提交（`b564cb8`…`a51555d`）推送至 `origin/main`（`3fbb355..2d46d1e`）；离线 `npm run make` 打包 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.2.zip`（158,810,381 字节，SHA256 `ce9832b564636014b0a9de20c340a7a003bf266c338a66e983d2f6200ddaa9f3`，2026-12-31 14:32）；GitHub Release `v0.1.2`（tag 指向 main HEAD `2d46d1e`，publishedAt `2026-12-31T06:43:21Z`）已创建并上传该 zip 资产，正文沿用 v0.1.1 模板（便携 zip 说明 + 运行前置 + 本次变更段 44–48 + SHA256 行），下载直链 https://github.com/SinanHammer/video2knowledge/releases/download/v0.1.2/video2knowledge-win32-x64-0.1.2.zip。


## 执行段 50

- 需求目录：`.viberigor/changes/archive/2027-01-01-package-full-skill-single-prompt/`（已归档）
- 任务等级：L2（C3/R2）
- 起点：`9fa08ca`
- 澄清结论（用户已确认）：补全范围 = 把 Lite v0.6 zip 的 `SKILL.md`、4 篇 `references/`、9 个 `scripts/*.py` 放进 `package/` 供手动上传；注入提示词改为单条启动指令，不再逐块注入；`packagePrompt:get` 保留 `chunkIndex` 参数以兼容 IPC 契约；`PACKAGE_RULES_VERSION` 升 `1.2.0`。
- 进度：阶段 1–7 完成，执行段已关闭。
- 步骤：
| S49-1 | 需求与分级 | 范围、验收、需保留行为、等级与影响清楚，用户确认提交 | vr-spec-propose、vr-clarify | 已完成 | 已写 `change.yaml`、`proposal.md`，用户确认「ok」 | 阶段 2 方案 |
| S49-2 | 方案与门禁 | 方案决定、影响与兼容性明确，用户确认提交 | vr-spec-propose | 已完成 | 写 `design.md`（D1–D6、Risks），用户「继续」确认阶段 2 门禁 | 阶段 3 规格与任务 |
| S49-3 | 规格与任务清单 | 三份规格变更与任务清单完整、依赖顺序成立 | vr-spec-propose、vr-task-breakdown | 已完成 | 3 份 spec delta（`subtitle-evidence-package` 3 条 MODIFIED、`browser-workspace` 1 条、`portable-package` 2 条）与 `tasks.md` 6 任务，用户「继续」确认；阶段 1–3 提交 `56e58d4` | 阶段 4 执行 |
| S49-4 | 执行任务 | 每个任务有测试或说明、Verify 通过并打勾提交 | vr-implement | 已完成 | 1.1 `ebdd197`、1.2 `483afa5`、2.1 `214c320`、2.2 `614ff9c`、3.1 `8eef6bc`、3.2 `d64e2b3`；14 个 Skill 文件与 Lite v0.6 zip 逐字节一致（100,549 字节）；阶段 3.2 后全量 62 文件 966 通过/3 跳过，`npm run make` 产出 zip | 阶段 5 验证 |
| S49-5 | 回归与审查 | 规格一致性检查、代码审查、问题修复并留证据 | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 规格一致性：CRITICAL 0 / WARNING 5（W1–W4 已修复，W5 规则/架构文档旧约束待用户审批更新）/ SUGGESTION 1（已修复）；独立代码审查子 agent：CRITICAL 0 / WARNING 5 / SUGGESTION 1（W1 `ebdd197` 混入 FunASR 错误码改动记录未解决不重写历史，W2/W3/W4 修复，W5 待规则审批，S1 已修）；修复提交 `d83a4dd`（资源目录 env 传递与不回退、README/面板上传范围提示、设计与任务记录更正）；修复后全量 `npm test` 62 文件 983 通过/4 跳过/0 失败（42.36s），lint/typecheck 退出 0，`npm run make` 退出 0，便携集成 3 通过/1 跳过，打包资源 18 文件 115,977 字节且 14 个 Skill 文件 SHA-256 与源一致；`verification.md` 规格一致性/回归验证/审查/QA/验收条件/未覆盖范围/交付节已填写 | 阶段 6 交付 |
| S49-6 | 交付 | 规格同步、PRD 回写、变更说明与提交 | vr-spec-sync、vr-git | 已完成 | 阶段 6 提交 `3548098`（5 文件）：正式规格 `subtitle-evidence-package` 修改 3 条、`browser-workspace` 修改 1 条、`portable-package` 修改 2 条需求合并完成（同步报告全部「合并/已一致」，无新建/退役/阻塞），`prd.md` 回写 R6/R8；变更说明与规格同步报告写入 `verification.md`；无待提交范围外问题；未推送/未开 PR/未合并/未发布（未获用户当次明确同意） | 阶段 7 归档 |
| S49-7 | 沉淀与归档 | `knowledge.md`、需求目录归档、基线更新、执行段关闭 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md` 写好（完整 Skill 包原始字节镜像、worker 资源目录环境变量传递、单条启动指令契约兼容、面板单次注入状态机、提交边界）；需求目录移至 `.viberigor/changes/archive/2027-01-01-package-full-skill-single-prompt/`；`baseline.md` 刷新（基于 `3548098`，62 文件 987 项 983 通过/4 跳过/0 失败，lint/typecheck/make 退出 0，便携集成 3 通过/1 跳过，覆盖缺口补人工 QA 与规则待更新）；manifest verify 13/13 `ok`；关闭执行段 | 收尾 |
- 待办：(a) 验收（可选，待用户）：在真实桌面窗口打开任务，向真实网页 AI 手动上传整个 `package/`（21 文件含 9 个 Python 脚本）后点击「复制指令」/「一键注入」，观察真实输入框行为与网页 AI 产出效果；(b) 已完成（`46b44e3`）：经用户批准更新 `.viberigor/rules/project.md:55-56` 与 `.viberigor/artifacts/project/architecture/architecture.md` 中旧 `1.1.0`/按块注入约束为 `1.2.0`/完整 Skill 包/单条启动指令一次注入，并重记 manifest（verify 13/13 `ok`）；(c) 推送已完成（2027-01-01 经用户同意推送 `origin/main` `9fa08ca..6b1e287`）；开 PR/合并/发布待用户当次明确同意。

## 执行段 51

- 类型：任务（L3，新增用户主动触发的本地 FunASR/SenseVoice-Small 转写后端与设置面板配置）
- 需求目录：`.viberigor/changes/archive/2027-01-01-funasr-asr-backend/`（已归档）
- 任务等级：L3（C3/R3）
- 起点：`9fa08ca`
- 进度：阶段 1–7 完成，执行段已关闭。
- 步骤：
| S51-1 | 需求与分级 | 5 项澄清结论获用户认可，提案 L3/7 条 AC 门禁通过 | vr-clarify、vr-spec-propose | 已完成 | `change.yaml`、`proposal.md` | 阶段 2 方案 |
| S51-2 | 方案 | `design.md` 完成并经独立工程评审 | vr-spec-propose、vr-critique | 已完成 | `design.md` | 阶段 3 规格与任务 |
| S51-3 | 规格与任务 | 两份规格变更与 12 个任务完成 | vr-spec-propose、vr-task-breakdown | 已完成 | `specs/funasr-transcription/spec.md`、`specs/application-settings/spec.md`、`specs/subtitle-evidence-package/spec.md`、`tasks.md` | 阶段 4 开发 |
| S51-4 | 开发 | 按任务顺序测试先行实现，`tasks.md` 全勾 | vr-implement、vr-verify-done | 已完成 | 代码与定向测试通过；阶段 5 修复与任务证据提交 `d5436db`（39 文件） | 阶段 5 回归与审查 |
| S51-5 | 回归与审查 | 规格一致性复检 0C/0W/0S；独立子 agent 代码审查 1 CRITICAL/6 WARNING/3 SUGGESTION 与额外分类器问题全部修复并补测；typecheck/lint 退出 0；全量 62 文件 986 项 982 通过/4 跳过/0 失败；manifest 13/13 `ok`；`check-commit-msg.sh --range 9fa08ca..d64e2b3` 退出 0 | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | `verification.md` 审查/回归/QA/AC/未覆盖范围/交付节已更新 | 阶段 6 交付 |
| S51-6 | 交付 | 规格同步、PRD 回写、文档同步与提交 | vr-spec-sync、vr-git | 已完成 | 阶段 6 提交 `a6c23a9`（6 文件）：正式规格 `funasr-transcription` 新建、`application-settings`/`subtitle-evidence-package` 合并、`prd.md` 回写 R16/R17；审查修复同步架构/README/规格/归档文档；未推送/未开 PR/未合并/未发布（未获用户当次明确同意） | 阶段 7 归档 |
| S51-7 | 沉淀与归档 | `knowledge.md`、需求目录归档、基线更新、执行段关闭 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md` 写好；需求目录移至 `.viberigor/changes/archive/2027-01-01-funasr-asr-backend/`；`baseline.md` 刷新（基于 `d64e2b3`，62 文件 986 项 982 通过/4 跳过/0 失败，审查修复在归档工作区执行并随归档提交入库）；manifest 重记 `architecture.md` 哈希并 verify 13/13 `ok`；关闭执行段 | 收尾 |
- 待办：(a) 验收（待用户）：在源码/开发目录手动执行 `bash scripts/setup_models.sh --with-funasr`、`.venv-funasr\Scripts\python.exe -c "import funasr"`，用含中文语音的视频执行 `.venv-funasr\Scripts\python.exe scripts/asr_caption.py --video <video> --out-dir <dir> --language zh --asr-backend funasr` 检查 `subtitles.srt`，并在桌面应用无字幕任务点击「FunASR 转写」验证出包；(b) 推送已完成（2027-01-01 经用户同意推送 `origin/main` `9fa08ca..6b1e287`）；开 PR/合并/发布待用户当次明确同意。

## 执行段 52

- 类型：功能（L2，便携版随包分发 FunASR 安装与转写脚本，不内置 `.venv-funasr` 与模型权重）
- 需求目录：`.viberigor/changes/archive/2027-01-01-bundle-funasr-scripts/`（已归档）
- 任务等级：L2（C2/R2）
- 起点：`772fe77`（阶段 1–3 规划产物提交）
- 进度：阶段 1–7 完成，执行段已关闭。
- 步骤：
| S52-1 | 需求与分级 | 用户选择「打包脚本，不内置模型（Recommended）」；范围、验收条件与等级确认 | vr-clarify、vr-spec-propose | 已完成 | `change.yaml`、`proposal.md`、`design.md`、两份规格变更、`tasks.md`（4 任务）、`verification.md` 提交 `772fe77` | 阶段 4 开发 |
| S52-2 | 规格与任务 | 两份 MODIFIED 规格变更与 4 个任务完整 | vr-spec-propose、vr-task-breakdown | 已完成 | 提交 `772fe77`：`specs/funasr-transcription/spec.md`、`specs/portable-package/spec.md`、`tasks.md` | 阶段 4 开发 |
| S52-3 | 开发 | 按任务顺序测试先行：主进程/客户端打包路径解析、`extraResource` 两脚本、便携包集成断言、`npm run make` 清单验证，`tasks.md` 全勾 | vr-implement、vr-verify-done | 已完成 | 提交 `78dc85c`（`feat(asr): 打包版从 resources 定位转写脚本与便携环境`）、`d9a7fca`（`feat(packaging): 便携包随包分发 FunASR 安装与转写脚本`）、`b95c7ac`（`test(packaging): 断言便携包内含 FunASR 脚本且不含本地环境`）、`fcc6923`（`docs(change): 记录便携包构建与 FunASR 脚本清单验证`） | 阶段 5 回归与审查 |
| S52-4 | 回归与审查 | 规格一致性 0C/0W/0S；审查 2 SUGGESTION（脚本帮助补便携用法、打包缺脚本脱敏用例）均已修复；typecheck/lint 退 0；全量 62 文件 987 passed/4 skipped/0 failed；`npm run make` 与便携集成 3 passed/1 skipped 通过 | vr-spec-verify、vr-code-review、vr-verify-done | 已完成 | 修复提交 `fd52b16`（`fix(asr): 补充便携版脚本用法提示与打包缺脚本测试`）；最终 zip `video2knowledge-win32-x64-0.1.2.zip` 158,865,191 字节（SHA-256 `0cc322cf13ddfce8d7f8576e0b071dc5280e91b24cfda0268b907bcb009890f3`）；`verification.md` 阶段 5 各节已填写 | 阶段 6 交付 |
| S52-5 | 交付 | 规格同步、PRD 回写、变更说明与提交 | vr-spec-sync、vr-git | 已完成 | 阶段 6 提交 `c7360cd`（`docs(change): 同步便携版 FunASR 脚本规格与文档`）：正式规格 `funasr-transcription`、`portable-package` 各 1 条 MODIFIED 需求整块合并（已一致）；`prd.md` R17/非目标/约束回写；`architecture.md`、`roadmap.md`、`rules/project.md`、`README.md` 同步；变更说明与交付状态写入 `verification.md`；未推送/未开 PR/未合并/未发布（未获用户当次明确同意） | 阶段 7 归档 |
| S52-6 | 沉淀与归档 | `knowledge.md`、需求目录归档、基线更新、执行段关闭 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md` 写好；需求目录 `git mv` 归档至 `.viberigor/changes/archive/2027-01-01-bundle-funasr-scripts/`；`baseline.md` 刷新（基于 `c7360cd`，62 文件 991 项 987 通过/4 跳过/0 失败，lint/typecheck/make 退出 0，便携集成 3 passed/1 skipped，补随包脚本说明与真实 FunASR QA 缺口）；manifest 重记 `rules/project.md`/`architecture.md` 哈希并 verify 13/13 `ok`；关闭执行段 | 收尾 |
- 待办：(a) 验收（待用户）：在便携目录解压后运行 `bash resources/setup_models.sh --with-funasr` 创建 `.venv-funasr` 与模型，再启动 `video2knowledge.exe` 点击「FunASR 转写」验证真实出包；真实 FunASR 环境安装/中文语音推理未做人工 QA；(b) 推送/开 PR/合并/发布均未做，待用户当次明确同意。

## 执行段 53

- 类型：缺陷修复（L2：复制/一键注入提示词自包含，不依赖网页 AI 读本地文件或执行脚本）
- 需求目录：`.viberigor/changes/archive/2027-01-01-self-contained-package-prompt/`（已归档）
- 任务分级：L2（C2/R2）
- 起点：`7500c25`（阶段 4 开始前确认）
- 进度：阶段 1–7 完成，执行段已关闭。
- 步骤：

| 步骤 | 名称 | 内容 | 能力 | 状态 | 产物 | 下一步 |
|---|---|---|---|---|---|---|
| S53-1 | 需求与分级 | 用户选择「注入内容自包含（推荐）」：规则、模板、清单、视频信息与全部分块字幕一次注入，package/ 保留完整 Skill 文件 | vr-clarify、vr-spec-propose | 已完成 | `change.yaml`、`proposal.md`；提交 `435bdb3` | 阶段 2 方案 |
| S53-2 | 方案与门禁 | 自包含拼装、读取来源、全片适配说明、错误分支、兼容与界面文案方案明确，用户确认 | vr-spec-propose、vr-frontend | 已完成 | `design.md`（D1–D6、兼容、回归、回滚、风险；用户确认「ok」）；提交 `b2bb193` | 阶段 3 规格与任务 |
| S53-3 | 规格与任务 | 写 `subtitle-evidence-package`、`browser-workspace` 规格变更与任务清单，检查任务粒度/依赖/覆盖 | vr-spec-propose、vr-task-breakdown | 已完成 | `specs/` 两份、`tasks.md`（用户确认「一口气开发完」）；提交 `187b559` | 阶段 4 开发 |
| S53-4 | 开发 | 按 `tasks.md` 先红后绿执行任务 1.1、1.2，记录 `verification.md` 并逐任务提交 | vr-implement | 已完成 | 1.1 `9560637`（`fix(prompt): 注入自包含规则与全部分块字幕`）；1.2 `4c6de3f`（`fix(ui): 更新任务包提示词说明为自包含`） | 阶段 5 回归审查 |
| S53-5 | 回归与审查 | 规格一致性、六类验证、提交信息检查、只读代码审查与 QA | vr-spec-verify、vr-code-review | 已完成 | 审查 0C/3W/2S，W1/W2/S1/S2 修复于 `1bbee58`，W3 文档同步在阶段 6 处理；`a3b730f` 补单 P 同标题用例；`e167b7c` 记录规格一致性/回归/审查/QA/AC/未覆盖范围；全量 `npm test` 62 文件 994 passed/4 skipped、lint/typecheck 退 0、`npm run make` 退 0、便携集成 3 passed/1 skipped | 阶段 6 交付 |
| S53-6 | 交付 | 规格同步、PRD/README/架构同步与提交 | vr-spec-sync、vr-git | 已完成 | 阶段 6 提交 `203daa7`（`docs(spec): 同步自包含提示词规格与文档`）：正式规格 `subtitle-evidence-package`、`browser-workspace` 合并需求全文（已一致）；`prd.md` R8、`README.md`、`architecture.md` 同步并重记 manifest；变更说明/同步报告/交付状态写入 `verification.md`；未推送/未开 PR/未合并/未发布（未获用户当次明确同意） | 阶段 7 归档 |
| S53-7 | 沉淀与归档 | `knowledge.md`、需求目录归档、基线更新、执行段关闭 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md` 写好；需求目录 `git mv` 归档至 `.viberigor/changes/archive/2027-01-01-self-contained-package-prompt/`；`baseline.md` 刷新（基于 `203daa7`，62 文件 994 项 994 通过/4 跳过/0 失败，lint/typecheck/make 退 0，便携集成 3 passed/1 skipped，zip `video2knowledge-win32-x64-0.1.2.zip` 158,866,517 字节）；manifest verify 13/13 `ok`；关闭执行段 | 收尾 |

- 阻塞：无。
- 待办：(a) 验收（待用户）：真实桌面窗口点击「复制指令」/「一键注入」与真实网页 AI 对自包含长提示词效果人工观察；(b) `.viberigor/rules/project.md` 旧「单条短启动指令/不内联规则」描述已经用户批准同步为自包含提示词并重记 manifest（verify 13/13 `ok`）；(c) 推送已完成（2027-01-01 经用户同意推送 `origin/main` `4f4f293..b59a210`）；开 PR/合并/发布待用户当次明确同意。
- 最后更新时间：2027-01-01 21:15:00 +08:00

## 执行段 54

| 步骤 | 名称 | 内容 | 能力 | 状态 | 产物 | 下一步 |
|---|---|---|---|---|---|---|
| S54-1 | 需求与分级 | 应用内一键安装 FunASR 环境（`.venv-funasr` 创建 → 装 `funasr` 及依赖 → 预热模型），新增 IPC `funasr.setup.start` 逐行推进度、UI 在 `ASR_ENV_MISSING` 处给「一键安装环境」按钮（可取消、成功后自动重探测点亮 FunASR 转写）；不改变现有探测逻辑、`asrPythonPath` override 与源码/便携根目录解析；定级 L2 | vr-clarify、vr-spec-propose | 完成 | `change.yaml`、`proposal.md` | 阶段 2 方案 |
| S54-2 | 方案 | `design.md`：setup_funasr.py 步骤与幂等策略、IPC 契约与取消机制、UI 状态机、无 Python 边界处理、方案取舍 | vr-design-options、vr-spec-propose | 已完成 | `design.md` | 阶段 3 规格与任务 |
| S54-3 | 规格与任务 | 写 `specs/funasr-transcription/spec.md`（MODIFIED L10 MUST NOT + 4 个新 Scenario）与 `tasks.md`（6 组任务） | vr-spec-propose、vr-task-breakdown | 已完成 | `specs/funasr-transcription/spec.md`、`tasks.md` | 阶段 4 开发 |
| S54-4 | 开发 | 按 `tasks.md` 先红后绿执行 1.1、1.2、2.1、3.1、4.1、5.1，记录 `verification.md` 并逐任务提交 | vr-implement | 已完成 | 1.1 `09e9e50`（`scripts/setup_funasr.py`）；1.2 `58118de`（幂等集成测试 6 用例 + `--python` override 权威语义）；2.1 `0b67d0c`（`asr-setup` job 契约 + worker `runAsrSetupJob` + runner 超时豁免/日志旁路/取消，新 worker 测试 7 用例）；3.1 `b12deae`（`FunAsrSetupController` + `funasr.setup.start/cancel` + `funasr.setup.log/done` + preload 四方法，集成测试 3 文件 45 通过/1 跳过）；4.1 `752685a`（`task-panel.ts` 一键安装/取消按钮、日志面板、缺 Python/失败/取消/就绪文案，renderer 131 用例通过）；5.1 `691a809`（`forge.config.mjs` extraResources 加 `scripts/setup_funasr.py`，便携断言清单，`npm run make` 退 0、zip 0.1.3 含 `resources/setup_funasr.py`） | 阶段 5 回归审查 |
| S54-5 | 回归与审查 | 全量 `npm test`/`lint`/`typecheck`/`make`、提交信息检查、规格一致性与自查 | vr-spec-verify、vr-code-review | 已完成 | 全量 65 文件 1021 passed/4 skipped/0 failed；lint/typecheck 退 0；`npm run make` 退 0（zip 158,872,453 字节含 `setup_funasr.py`）；`check-commit-msg.sh --range dd12768..HEAD` 退 0；规格一致性 0C/0W/0S；自查 0 阻断；`verification.md` 阶段 5 各节已填 | 阶段 6 交付 |
| S54-6 | 交付 | 规格同步、PRD/README/架构/规则同步与提交 | vr-spec-sync、vr-git | 已完成 | 阶段 6 提交 `b253fcc`（`docs(spec): 同步一键安装 FunASR 规格与 PRD/README/架构/规则`）：正式规格 `funasr-transcription` 合并 MODIFIED + ADDED 需求；PRD R17/约束/界面流程回写；README、`architecture.md`、`rules/project.md` 同步并重记 manifest 哈希（verify 13/13 `ok`）；未推送/未开 PR/未合并/未发布（未获用户当次明确同意） | 阶段 7 归档 |
| S54-7 | 沉淀与归档 | `knowledge.md`、需求目录归档、基线更新、执行段关闭 | vr-spec-archive、vr-test-baseline | 已完成 | `knowledge.md` 写好；需求目录 `git mv` 归档至 `.viberigor/changes/archive/2027-01-02-funasr-one-click-setup/`；`baseline.md` 刷新（基于 `b253fcc`，65 文件 1021 通过/4 跳过/0 失败，lint/typecheck/make 退 0，新增覆盖缺口）并关闭执行段 | 收尾 |

- 阻塞：无。
- 待办：(a) 验收（待用户）：在联网环境真实桌面窗口点击「一键安装环境」观察下载 torch/模型与逐行日志、取消与重试，以及成功后点击「FunASR 转写」真实转写（本机无 `.venv-funasr` 与中文语音样本，自动化仅覆盖协议与状态机）；(b) 推送/开 PR/合并/发布待用户当次明确同意（均未做）。
- 最后更新时间：2027-01-02 19:40:00 +08:00
