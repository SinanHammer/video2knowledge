# Design: task-package-skill-prompt

## Context

- 当前规则由 `src/shared/evidence-contracts.ts` 的 `PACKAGE_RULES_MIRROR` 定义，并镜像到 `resources/processing-rules/{README,instructions,output-template,checklist}.md`；`tests/unit/evidence-contracts.test.ts` 逐文件比对两者，`tests/unit/app-resources.test.ts` 要求启动资源目录四个文件非空，`tests/unit/portable-package-config.test.ts` 与集成测试要求打包只带这四个文件。
- `buildPackage`（`src/pipeline/evidence-package.ts`）把四个规则文件写入 `package/`；`verifyPackage` 按固定文件清单校验哈希。
- 提示词由 `src/main/package-prompt.ts` 的 `loadPackagePrompt` 现读 `package/` 后 `composePackagePrompt` 拼接，当前只含处理规则、输出模板、视频信息、本块字幕证据，`checklist.md` 没有进入提示词。
- `PACKAGE_RULES_VERSION` 参与 `evidenceSha256` 指纹（`computeEvidenceFingerprint`），并被 `task-orchestration.ts` 的结果校验用于拒绝版本不一致的任务包；重新生成任务包时指纹变化走已有的版本回退分支（归档旧 `notes/final.md`、`revision` 递增、结果回到待处理）。
- 归档经验（`task-package-prompt-copy/knowledge.md`）：提示词从盘上任务包现读现拼，不读常量；剪贴板走主进程且 1 MB 上限；`npm run make` 前需关闭运行中的应用。

## Goals / Non-Goals

**Goals:**
- 让网页 AI 在每一块提示词中拿到适配网页的 v0.6.2 完整 Skill 规范（知识加工、内容类型 × 阅读目标路由、双层编译与写作规则、交付前语义复核）、v0.6 输出模板和自检清单。
- 去掉网页 AI 无法执行的 Python 脚本、本地文件路径与未提供的文件引用。
- 规则版本升级到 `1.1.0`，旧任务通过「重新生成任务包」平滑获得新提示词。
- 保持提示词栏交互、IPC、任务包结构、结果校验和浏览器安全边界不变。

**Non-Goals:**
- 不改分块算法（仍 600 秒时间桶）、不新增全局汇总步骤或界面模式选择。
- 不接入 Python/ASR/弹幕/画面分析，不改变只基于字幕证据的范围。
- 不自动操作远端页面或自动发送，不做旧任务包自动迁移。

## Impact Analysis

- **Direct changes**:
  - `src/shared/evidence-contracts.ts`：`PACKAGE_RULES_VERSION` 改为 `1.1.0`；`PACKAGE_RULES_MIRROR` 四个规则文件内容升级为网页适配完整版。
  - `resources/processing-rules/{README,instructions,output-template,checklist}.md`：与常量镜像同步。
  - `src/main/package-prompt.ts`：`PackagePromptParts` 增加 `checklist`；`composePackagePrompt` 在输出模板后增加 `# 自检清单` 段；`loadPackagePrompt` 同时读取 `checklist.md`（缺失/不可读仍返回 `PACKAGE_UNREADABLE`）。
- **Upstream / downstream and interfaces**:
  - `packagePrompt:get`、`clipboard:write` 通道签名与错误码不变；渲染层无需改动。
  - 任务包固定文件清单与 `source.json`/`evidence.json` 字段不变；`source.json.rulesVersion` 值随新任务包变为 `1.1.0`。
  - `result-validation` 校验契约不变，但旧任务包（`rulesVersion 1.0.0`）在结果校验时因 `source.rulesVersion !== PACKAGE_RULES_VERSION` 返回 `PACKAGE_VERIFY_FAILED`（重试指引已提示重新生成任务包）。
- **Existing data and state**:
  - 已生成任务包的 `rulesVersion 1.0.0`；用户点击「重新生成任务包」后因 `evidenceSha256` 指纹包含 `rulesVersion` 而变化，走已有版本分支：归档旧最终笔记、`revision` 递增、结果回到待处理。
  - 未重新生成前，旧任务包复制出的仍是旧提示词（`loadPackagePrompt` 现读盘上文件），不影响浏览与复制，但校验结果会失败。

## Decisions

- **D1 规范文本全部内嵌 `instructions.md`，不新增任务包文件**：保持固定七文件与启动资源四文件不变，避免改 `packageFileList`、打包白名单、`verifyPackage` 与规格。放弃：新增 `knowledge-compilation.md`/`report-profiles.md` 作为任务包文件（需改文件清单、哈希与打包校验，影响面大且收益仅是文件拆分）。
- **D2 `instructions.md` 采用网页适配的完整版结构**：
  1. 任务、证据范围与不可信数据边界（明确只有本块字幕证据，无音视频/弹幕/脚本执行）；
  2. 工作方式与默认路由（默认「系统学习」，按内容自动识别类型；用户可在对话中追加目标）；
  3. 知识加工规范（主题目录、知识单元要素、跨主题聚类去重、不编造）；
  4. 双维度报告路由（`report-profiles` 的内容类型表、阅读目标表与路由规则完整纳入）；
  5. 双层内容编译与表达规则（通用内容总结必备、专业知识分析按需、写作规则、来源标记 `[来源]/[推导]/[推测]/[实测]`、cue ID 引用与时间锚点）；
  6. 输出格式要求（严格按 `output-template.md`，删除模板提示）；
  7. 交付前语义复核（覆盖、忠实、逻辑、去重、可读性、可追溯，对应 `checklist.md`）。
  不可执行步骤（`env_check.py`、`multisource.py`、`render_evidence.py`、`check_delivery.py`、ASR/抽帧/`.work/`/`source.json`/`evidence.json`）改写为说明或删除；时间锚点要求 AI 按字幕时间写成 `HH:MM:SS–HH:MM:SS`，引用写 `[T01-000123]`。放弃：原样拼接 zip 中 SKILL.md 与 references（含脚本命令和本地路径，网页 AI 无法执行且容易困惑）。
- **D3 输出模板采用 v0.6 结构并适配分块**：`# 视频标题｜知识总结`、引用块说明、`## 通用内容总结`（内容概述/核心观点与内容脉络/代表性案例与关键结论）、`## 专业知识分析`、`## 输入与覆盖说明`；保留“删除模板提示”提示，去掉 `render_evidence.py`/`check_delivery.py` 命令，明确覆盖说明写本块范围与缺口。放弃：保留旧「视频知识笔记」模板（与完整 Skill 双层结构不一致）。
- **D4 提示词拼装顺序**：`# 处理规则` → `# 输出模板（严格按此结构输出 Markdown）` → `# 自检清单（输出前逐条检查）` → `# 视频信息` → `# 本块字幕证据（第 N/M 块：chunkId）`。每块自包含，网页 AI 单独粘贴任意块都能看到完整规范。放弃：只在首块附规则（用户可能单块复制或分次会话粘贴，会缺规范）。
- **D5 规则版本升级为 `1.1.0` 且不写迁移**：`source.json.rulesVersion` 变化触发已有指纹与版本分支；旧任务由用户点击「重新生成任务包」。放弃：保持 `1.0.0`（无法区分新旧指纹，旧任务结果不会失效，旧笔记可能对应旧规则）与自动批量迁移（需要新 IPC/批量编排，超出本任务）。
- **D6 自检清单进入提示词**：`loadPackagePrompt` 读取 `checklist.md` 并拼为独立段；保留 `checklist.md` 作为任务包文件。放弃：把自检内容只写进 `instructions.md`（会与 `checklist.md` 重复维护两份权威正文）。

## Compatibility

- `task.json`、`source.json`、`evidence.json`、设置、IPC 通道、preload API、渲染层均不变；无 schema 迁移。
- 任务包固定文件清单与哈希校验方式不变；新任务包 `rulesVersion` 为 `1.1.0`。
- 旧任务包（`1.0.0`）需「重新生成任务包」后才能通过结果校验；重新生成会按已有版本回退分支归档旧最终笔记并递增 `packageRevision`。

## Regression Scope

- 单测：`evidence-contracts`（版本与镜像一致性）、`evidence-package`（任务包内容/哈希）、`package-prompt`（拼装顺序、自检段、缺文件错误）、`app-resources`、`portable-package-config`、`renderer-browser-panel`（复制流程不受影响）、`task-orchestration`（规则版本校验）。
- 集成：`package-prompt-ipc`（新提示词内容与剪贴板）、`subtitle-package-flow`（任务包生成）、`result-validation-flow`（重新生成后校验）、`portable-package`（打包资源四文件）。
- 全量 `npm test`、`npm run lint`、`npm run typecheck`、`npm run make`；用样例任务重新生成任务包后检查复制出的提示词包含完整规范、模板与自检清单且无脚本引用。

## Rollback

- 单次 revert 即可恢复旧规则文本与 `1.0.0` 版本；已用 `1.1.0` 生成的任务包在回退后需再次点击「重新生成任务包」，走已有版本分支恢复可校验状态；不涉及外部数据或不可逆迁移。

## Risks / Trade-offs

- 提示词体积明显增大（规范文本约 2 万字符，加模板/清单/单块字幕可能超过 2 万字符）→ 编写时去除重复表述、不重复表格；阶段 4 用样例任务测量实际字符数，确认在网页 AI 输入与剪贴板 1 MB 上限内。
- 网页 AI 对长规范遵循度不稳定或输出被截断 → 保留清晰章节标题、自检清单与模板；用户可在网页对话中要求继续或指定模式，不改应用逻辑。
- 旧任务结果校验报 `PACKAGE_VERIFY_FAILED` 可能让用户困惑 → 现有重试指引已提示重新生成任务包；阶段 7 记入 knowledge。
- `PACKAGE_RULES_MIRROR` 模板字符串含反引号/中文标点 → 测试逐文件比对 `resources/processing-rules` 防止转义或同步出错。
