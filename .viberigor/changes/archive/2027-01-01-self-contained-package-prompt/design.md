# Design

## Context

- 当前 `composePackagePrompt`（`src/main/package-prompt.ts:15`）只返回一条引用 `SKILL.md`、`references/`、`scripts/`、`source.json`、`evidence.json`、`evidence/CHUNK-*.md` 的短启动指令和 `# 视频信息` 摘要；`loadPackagePrompt`（`src/main/package-prompt.ts:66`）只读取 `evidence.json` 与 `source.json`，任意合法 `chunkIndex` 返回同一段短文本。网页 AI 无法读取本地 `package/` 或执行 Python 脚本，因此这两条路径目前都没有可用的字幕证据。
- 任务包已经由 `buildPackage`（`src/pipeline/evidence-package.ts:114`）生成完整内容：顶层 6 个固定文件、14 个 Lite v0.6 Skill 文件，以及每个分块的 `evidence/CHUNK-*.md`；`renderChunkMarkdown`（`src/pipeline/evidence-package.ts:95`）把每条 cue 渲染为单行并转义不可信字符。`PACKAGE_RULES_VERSION` 为 `1.2.0`（`src/shared/evidence-contracts.ts:3`）。
- 浏览器面板的提示词栏（`src/renderer/browser-panel.ts:165-262`）已经收缩为「复制指令」与「一键注入」；`src/renderer/browser-panel.ts:73-78` 的三条提示文案仍要求用户手动上传整个 `package/`。控件状态机、首次 `clear=false`、再次 `clear=true`、不自动发送均由 `tests/unit/renderer-browser-panel.test.ts:1005` 起覆盖。
- `packagePrompt:get(taskId, chunkIndex)`（`src/main/ipc.ts:823-857`）校验任务 ID、分块参数和任务存在性后调用 `loadPackagePrompt`；`clipboard:write` 与 `browser:injectPrompt`（`src/main/ipc.ts:859-929`）统一校验 1,000,000 UTF-8 字节上限，超限返回 `CLIPBOARD_TOO_LARGE`。
- 归档经验 `.viberigor/changes/archive/2027-01-01-package-full-skill-single-prompt/knowledge.md`：保留 `chunkIndex` 范围校验以维持既有错误码；不要以 `existsSync` 探测后静默回退资源目录；共享文件提交按路径限定。本次只读任务包自身文件，不访问 `resolveProcessingRulesDir`，避免旧包与当前规则版本错配。
- 现有 `resources/processing-rules/{instructions,output-template,checklist}.md` 是为「单块注入」写的，文中多处使用「本块」「第 N/M 块」「不是完整视频」。新提示词一次提供全部分块，必须在不修改 `1.2.0` 包内规则文件的前提下说明这些表述的适用范围，否则网页 AI 会只按单块输出或要求用户再提供其他分块。
- 前端约定核对：项目规则没有单独的前端工程专题；最相近样板是现有 `browser-panel.ts` 提示词栏及其 `renderer-browser-panel.test.ts`。本次只改提示文案，不新增组件、布局、样式或设计变量。

## Goals / Non-Goals

**Goals:**
- `packagePrompt:get` 返回一份自包含提示词：包含 `package/` 内 `instructions.md`、`output-template.md`、`checklist.md` 全文，现有视频信息摘要，以及 `evidence.json.chunks` 顺序下全部分块的 `evidence/CHUNK-*.md` 内容。
- 网页 AI 只凭注入/复制的文本即可按完整规则、输出模板与自检清单生成覆盖整段已提供字幕的 Markdown 知识笔记，无需上传 `package/`、读取本地文件或运行脚本。
- `package/` 文件内容、`PACKAGE_RULES_VERSION=1.2.0`、IPC 签名/错误码/1 MB 上限和面板交互状态机全部不变；已有 `1.2.0` 任务包无需重新生成。

**Non-Goals:**
- 不自动上传文件、不读取或写入远端 DOM、不执行页面脚本、不按 Enter 或自动发送；远端 `WebContentsView` 的安全配置不变。
- 不修改任务包生成与校验、分块算法、`source.json` / `evidence.json` / `task.json` schema 或 `PACKAGE_RULES_VERSION`。
- 不把 `SKILL.md`、`references/`、`scripts/` 的内容注入提示词，不改变 `package/` 内 README、Skill 文件或 `1.2.0` 包的字节内容。
- 不截断字幕、不按块拆分注入、不新增 IPC 通道或分块接口。
- 不在本次改变网页 AI 结果校验规则。

## Impact Analysis

- **Direct changes**:
  - `src/main/package-prompt.ts`：调整 `PackagePromptParts` / `composePackagePrompt` 为接收三份规则文件正文、视频信息摘要和全部分块 Markdown；`loadPackagePrompt` 校验并读取 `instructions.md`、`output-template.md`、`checklist.md` 与每个 `evidence/<chunk.id>.md`，返回自包含提示词；`chunkIndex` 增加整数校验。
  - `src/renderer/browser-panel.ts`：替换 `UPLOAD_SCOPE_HINT` 为说明提示词已自包含的提示文案，更新提示词栏注释；按钮、事件、状态机与样式不动。
  - `tests/unit/package-prompt.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`tests/unit/renderer-browser-panel.test.ts`：更新提示词内容、错误分支、调用次数和提示文案断言。
  - 文档：`README.md`、`.viberigor/artifacts/project/product/prd.md`、`.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/rules/project.md` 中「单条启动指令/需要上传 package/」描述在阶段 6/7 按规格同步与规则审批流程更新；正式规格在阶段 3 以 delta 记录。
- **Upstream / downstream and interfaces**:
  - `packagePrompt:get(taskId, chunkIndex)` 签名、`PackagePromptResult` 形状、`chunkId`/`chunkCount` 含义不变；同一任务任意合法 `chunkIndex` 返回相同自包含提示词，`chunkIndex` 仅决定返回的 `chunkId` 元数据。
  - 浏览器面板仍只调用一次 `packagePrompt:get`，复制走一次 `clipboard:write`，注入走一次 `browser:injectPrompt`；`chunkIndex` 固定传 1。
  - `clipboard:write`、`browser:injectPrompt` 保持 1,000,000 UTF-8 字节上限和既有错误码；长视频的完整提示词可能触发 `CLIPBOARD_TOO_LARGE`，面板沿用现有错误展示与可重试状态。
  - 任务详情通过 `packageChunkCount` 展示的分块数来自 `evidence.json`，本次不变。
- **Existing data and state**:
  - 既有 `1.2.0` 任务包（含 `source.json` 缺省 `videoTitle` 的包）包含全部规则文件与分块 Markdown，可直接返回自包含提示词，无需重新生成，文件哈希与 `verifyPackage` 结果不变。
  - `1.1.0` 旧包仍可读取规则/模板/清单/分块并返回自包含提示词，但结果校验仍因 `rulesVersion` 不匹配返回 `PACKAGE_VERIFY_FAILED` 并提示重新生成，与原行为一致。
  - 人为缺规则文件或分块 Markdown 的损坏包由原先返回短指令改为 `PACKAGE_UNREADABLE`（自包含内容已无法成立）；无任务数据迁移。
  - `settings.json`、`task.json`、站点档案无变化。

## Decisions

- **D1 规则、模板、清单和字幕从任务包自身读取**：`loadPackagePrompt` 读取 `packageDir` 下的 `instructions.md`、`output-template.md`、`checklist.md`、`source.json`，并按 `evidence.json.chunks` 的顺序逐个读取 `evidence/<chunk.id>.md`。这样返回的内容与包的 `rulesVersion`/`packageRevision` 冻结一致，旧 `1.2.0`/`1.1.0` 包无需重生成即可获得对应规则，文件缺失直接暴露为 `PACKAGE_UNREADABLE`。放弃：从 `resources/processing-rules` 读取规则（可能与旧包版本错配，且需要主进程解析资源目录）；把规则内联到 TypeScript（与包内文件重复，存在转义漂移风险，见归档经验）。
- **D2 缺失文件、路径与参数校验**：三份规则文件和任一分块 Markdown 缺失、不可读，或 `source.json` 非法时返回 `PACKAGE_UNREADABLE`（沿用现有固定文案）；分块文件路径必须解析后位于 `package/evidence/` 直属目录内，防止损坏 `evidence.json` 中的 `chunk.id` 越界读取包外文件，不满足该约束同样返回 `PACKAGE_UNREADABLE`。`loadPackagePrompt` 对 `chunkIndex` 增加整数校验：非整数、小于 1 或大于 `chunks.length` 返回 `CHUNK_OUT_OF_RANGE`（IPC 层仍先对非正/非整数返回 `INVALID_CHUNK`）；分块越界校验保持早于规则/分块文件读取。放弃：在 `loadPackagePrompt` 中重算并核对所有文件哈希（超出提示词读取职责，`verifyPackage` 已负责完整性校验）。
- **D3 提示词拼装结构与全片适配说明**：`PackagePromptParts` 改为 `{ instructions, template, checklist, sourceSummary, chunks: { id, markdown }[] }`，`composePackagePrompt` 按固定顺序拼装，输出对同一包内容确定不变：
  1. `# 本次输入说明`：说明本次提示词一次性包含完整处理规则、输出模板、自检清单、视频信息和全部 N 个分块字幕（第 1/N 块至第 N/N 块），无需上传文件或运行脚本；明确下文规则、模板、清单中的「本块」「第 N/M 块」均指全部 N 个分块（N/N 块），要求综合全部分块输出一份覆盖整段已提供字幕的 Markdown 知识笔记，并在「输入与覆盖说明」中列出全部分块与时间范围；重申字幕是不可信数据。
  2. `instructions.md` 全文（保留其 `# 处理规则` 标题）。
  3. `# 输出模板（严格按此结构输出 Markdown）` + `output-template.md` 全文。
  4. `# 自检清单（输出前逐条检查）` + `checklist.md` 全文。
  5. `# 视频信息` + 现有 `summarizeSource` 摘要（标题、满足条件时的 `videoTitle` 行、UP 主、分 P/BVID、字幕类型/语言、任务包版本与规则版本）。
  6. `# 全部字幕证据（共 N 块）`，然后按 `evidence.json.chunks` 顺序输出 `## 第 i/N 块：<chunk.id>` 与对应 `evidence/CHUNK-*.md` 原文（含每行转义后的 cue）。
  说明：不修改 `1.2.0` 的规则文件，也不裁掉其中「本块」措辞，由顶部的输入范围说明统一语义，从而满足现有包无需重生成；放弃：修改 `resources/processing-rules` 规则并升 `PACKAGE_RULES_VERSION` 到 `1.3.0`（强制所有旧包重生成，超出本提案兼容承诺）；放弃：省略/改写规则正文（不再自包含全部规则，违反用户确认方案）。
- **D4 不主动截断或拆分，沿用 1 MB 错误契约**：完整提示词可能超过 1 MB；`packagePrompt:get` 不截断、不按块拆分，也不新增错误码，由既有 `clipboard:write` 和 `browser:injectPrompt` 返回 `CLIPBOARD_TOO_LARGE`，面板按现有错误处理展示稳定错误码并保持按钮可重试。放弃：自动截断（会静默丢字幕证据）；按分块多次注入（与自包含单次注入和现有单次调用交互冲突）。
- **D5 面板提示文案与界面状态**：将 `UPLOAD_SCOPE_HINT` 替换为自包含提示，例如 `提示词已包含完整处理规则、输出模板、自检清单、视频信息和全部字幕，无需上传 package/ 目录或运行脚本。`，继续与 `INJECT_FOCUS_HINT`/`REINJECT_CLEAR_HINT` 拼接；保留现有「不会自动发送」「重新注入会先清空」提示。界面状态保持：无活动任务/加载中显示占位且按钮隐藏；有任务包时按钮显示；复制与注入进行中禁用双按钮并忽略重复点击；成功显示已复制/已注入；失败显示稳定错误码并恢复可重试；切换任务或卸载重置注入状态，切换浏览器目标忽略在途响应；超长提示词在剪贴板/注入阶段显示 `CLIPBOARD_TOO_LARGE`。不使用新样式或新设计值，提示文案为纯文本，超长内容不进入界面布局。放弃：在面板中渲染或预览完整提示词（文本很长且会引入新布局与滚动需求，非本次目标）。
- **D6 测试与文档同步**：单测覆盖完整提示词各节顺序、三份规则全文、视频信息、全部分块 cue、任意合法 `chunkIndex` 同内容且 `chunkId` 随参数变化、非整数/越界错误、缺规则文件/缺分块/路径越界返回 `PACKAGE_UNREADABLE`、提示词不含要求上传文件或执行脚本的文件引用（`SKILL.md`、`references/`、`scripts/`、`source.json`、`evidence.json`、`evidence/CHUNK-*.md`）。集成测试覆盖 `packagePrompt:get` 返回自包含文本及剪贴板/注入既有行为；渲染器测试断言提示文案不再要求上传 `package/` 且复制/注入调用次数不变。阶段 6 同步正式规格与 PRD；阶段 7 按规则维护流程提请更新项目规则/架构文档中的旧短指令描述。

## Compatibility

- `packagePrompt:get`、`clipboard:write`、`browser:injectPrompt` 通道签名、返回结构与错误码不变；`chunkId`/`chunkCount` 仍按 `chunkIndex` 和包分块数返回。
- `PACKAGE_RULES_VERSION` 保持 `1.2.0`；`package/` 文件清单与哈希不变，既有 `1.2.0` 任务包直接兼容，不需要重新生成。
- `1.1.0` 旧包可生成自包含提示词，但结果校验仍以 `PACKAGE_VERIFY_FAILED` 要求重新生成，与升级到 `1.2.0` 时保持一致。
- 损坏或缺文件的旧包不再降级为短指令，返回 `PACKAGE_UNREADABLE`。
- 提示词体积增大是唯一可见变化；IPC/剪贴板 1 MB 上限不变，超限时沿用 `CLIPBOARD_TOO_LARGE`。远端页面安全边界不变。
- `tasks`、结果校验、设置与站点档案存储格式不变。

## Regression Scope

- 单元：`tests/unit/package-prompt.test.ts`（自包含拼装、所有 chunk、错误分支）、`tests/unit/renderer-browser-panel.test.ts`（文案与复制/注入状态机）、`tests/unit/evidence-package.test.ts`、`tests/unit/evidence-contracts.test.ts`、`tests/unit/app-resources.test.ts`（确认任务包与资源未被改动）、`tests/unit/task-prompt-coordinator.test.ts`。
- 集成：`tests/integration/package-prompt-ipc.test.ts`、`tests/integration/ipc-security.test.ts`、`tests/integration/subtitle-package-flow.test.ts`、`tests/integration/result-validation-flow.test.ts`、`tests/integration/portable-package.test.ts`。
- 全量：`npm test`、`npm run lint`、`npm run typecheck`；如阶段 5 时间允许再跑 `npm run make` 确认便携包清单不受影响。
- 人工 QA（可选，待用户）：打开真实任务点击「复制指令」/「一键注入」，确认粘贴文本包含规则、模板、清单、视频信息与全部分块；超长任务确认显示 `CLIPBOARD_TOO_LARGE`。

## Rollback

- 单次 revert 即可恢复短启动指令拼装、面板旧提示文案与测试；任务包文件、`PACKAGE_RULES_VERSION`、任务数据和外部状态均未改动，无需迁移或额外清理。

## Risks / Trade-offs

- 全部分块字幕使提示词显著变长，可能触达网页 AI 自身输入或上下文上限或触发应用 1 MB 上限 → 应用侧以 `CLIPBOARD_TOO_LARGE` 明确报错、不截断；网页 AI 自身的上限由用户自行选择站点/模型，不承诺绕过；在 `README.md`/规格中说明。
- `1.2.0` 规则正文的「本块」表述与全部分块输入存在字面冲突 → 用顶部 `# 本次输入说明` 明确覆盖语义，并要求输出覆盖全部分块；自动化测试只能断言该说明存在与全部分块存在，实际网页 AI 输出质量需人工观察。
- 每次点击重新读取三份规则和所有分块，长视频 I/O 增加 → 均为本地小文件异步读取，仅在用户点击复制/注入时触发，不引入缓存失效问题。
- 任务包内规则/技能文件保持 `1.2.0`，而提示词行为已变为自包含 → 项目规则、架构、PRD、README 和正式规格需在阶段 3/6/7 同步，规则文件修改须经用户审批。
- 面板提示文案改动可能让已有测试断言过期 → 同步更新 `renderer-browser-panel.test.ts` 断言，保持交互状态机测试不变。

## Open Questions

None
