# Design

## Context

- 当前 `package/` 由 `buildPackage`（`src/pipeline/evidence-package.ts:89`）生成 6 个固定文件与 `evidence/CHUNK-*.md`；规则正文以 `PACKAGE_RULES_MIRROR`（`src/shared/evidence-contracts.ts:5`）镜像到 `resources/processing-rules/` 四个文件。`composePackagePrompt`（`src/main/package-prompt.ts:20`）把规则/模板/清单/视频信息逐块拼成完整提示词。
- `src/renderer/browser-panel.ts` 的 `promptSection` 按分块数 N 渲染 N 个 chip，一键注入按 1000ms 间隔循环调用 `browser:injectPrompt`。
- 用户已确认新版使用方式：把完整 Lite v0.6 Skill（含脚本）与视频信息/证据文件手动上传到有文件/代码能力的 AI，注入一次启动指令；不再按块重复注入规则。
- 归档经验（`.viberigor/changes/archive/2026-12-27-task-package-skill-prompt/knowledge.md`）：`PACKAGE_RULES_MIRROR` 与资源目录的同步靠测试逐文件比对，脚本和模板里的中文标点、反引号容易在转义时出错；`npm run make` 前需关闭运行中的应用；`tests/unit/task-lock.test.ts` 的 R2 计时偶发失败是已知抖动。
- `video2knowledge-lite-v0.6.zip` 中 14 个新增文件均为 UTF-8 无 BOM、LF 换行，总计 100,549 字节；`PACKAGE_RULES_MIRROR` 现有 4 个文件为 LF 换行、与磁盘一致，适合把 14 个文件按原始字节镜像进仓库，而不是塞进 TypeScript 模板字符串。

## Goals / Non-Goals

**Goals:**
- 任务包携带与 Lite v0.6 zip 逐字节一致的 `SKILL.md`、4 篇 `references/`、9 个 `scripts/`，供用户手动上传。
- 注入提示词为单条短启动指令，不重复规则正文，不随分块数膨胀。
- 面板交互收缩为单条指令的复制与「一键注入」。

**Non-Goals:**
- 不自动上传文件、不自动发送、不读远端 DOM、不执行脚本（PRD 第 42 行、`.viberigor/rules/project.md:56`）。
- 不修改分块算法与 `source.json`/`evidence.json`/`task.json` schema，不做旧任务包自动迁移。
- 不修改现有 4 个网页适配规则文件的内容（保留其作为纯网页模式参考）。

## Impact Analysis

- **Direct changes**:
  - `resources/processing-rules/`：新增 `SKILL.md`、`references/*.md`（4）、`scripts/*.py`（9），逐字节取自 Lite v0.6 zip。
  - `src/shared/evidence-contracts.ts`：`PACKAGE_RULES_VERSION` 改 `1.2.0`；新增 `PACKAGE_SKILL_FILES`（14 个相对路径常量）与 `packageFileList` 对子目录的支持；`PACKAGE_RULES_MIRROR` 继续只映射 4 个网页规则文件。
  - `src/pipeline/evidence-package.ts`、`src/worker/stage-worker.ts`、`src/main/index.ts`：`buildPackage` 从资源目录读取 14 个新增文件写入 staging（主进程经 `PROCESSING_RULES_DIR_ENV` 传入 `resolveProcessingRulesDir` 结果，worker 传给 `skillResourcesDir`）；`verifyPackage` 对 `evidence/` 与 `references/`、`scripts/` 三个子目录都做「无多余文件」校验，并校验所有文件哈希。
  - `src/main/app-resources.ts`：`PROCESSING_RULES_FILES` 覆盖 4 个既有规则文件 + 14 个新增 Skill 文件，`verifyProcessingRulesDir` 支持子目录相对路径并检查非空，缺失时只报相对文件名。
  - `src/main/package-prompt.ts`：`composePackagePrompt` 改为返回单条启动指令；`loadPackagePrompt` 保留 `chunkIndex` 范围校验（保证 `CHUNK_OUT_OF_RANGE` 契约）与 `evidence.json`/`source.json` 读取，但提示词不再读规则/模板/清单及具体分块文件。
  - `src/renderer/browser-panel.ts`：删掉逐块 chip 状态机与 1 秒循环注入，改为单条指令的复制与「一键注入」。
  - `forge.config.mjs`：`extraResource` 已指向整个 `resources/processing-rules` 目录，无需改配置。
  - 对应单测与集成测试与配置：`evidence-contracts`、`app-resources`、`evidence-package`、`package-prompt`、`renderer-browser-panel`、`package-prompt-ipc`、`subtitle-package-flow`、`result-validation-flow`、`stage-worker-pipeline`、`portable-package`；`.gitattributes` 固定 14 个 Skill 文件的 LF 换行。
- **Upstream / downstream and interfaces**:
  - `packagePrompt:get(taskId, chunkIndex)` 通道签名与 `PackagePromptResult` 不变；`chunkIndex` 仍要求 1..N 的整数，但同一任务任意合法 `chunkIndex` 返回同一条指令。
  - `browser:injectPrompt(text, clear)` 与 `clipboard:write` 通道不变；重新注入仍先清空输入框再粘贴一次。
  - `task-panel.ts` 通过 `packageChunkCount` 展示分块数，该数值来自 `evidence.json`，保持不变。
- **Existing data and state**:
  - 旧 `1.1.0` 任务包保持原样可读（提示词仍返回单条启动指令），但结果校验因 `rulesVersion` 不一致失败并提示「重新生成任务包」；重新生成走已有指纹变化/版本回退分支归档旧最终笔记并递增 `packageRevision`，不自动迁移。
  - `settings.json`、`task.json`、`source.json`/`evidence.json` schema 不变。

## Decisions

- **D1 新增 Skill 文件以原始字节落盘，不进 `PACKAGE_RULES_MIRROR`**：14 个文件含大量 Python 代码、中文与反引号，塞进 TS 模板字符串易引入转义错误且增大 bundle；现有 4 个网页规则文件继续由 `PACKAGE_RULES_MIRROR` 维护。放弃：把 14 个文件内容内联进 `evidence-contracts.ts`。
  - 资源路径选择：沿用 `resources/processing-rules/` 目录，新增 `SKILL.md`、`references/`、`scripts/`；`resolveProcessingRulesDir` 与 `forge.config.mjs` 的 `extraResource` 无需改，启动校验和构建白名单都已指向该目录。放弃：另建 `resources/skill/` 目录（需要新增 `extraResource`、新路径解析与打包配置）。
  - 运行时读取：主进程用既有 `resolveProcessingRulesDir` 解析目录（打包态 `process.resourcesPath/processing-rules`，开发态 `<appPath>/resources/processing-rules`），fork stage worker 时经 `PROCESSING_RULES_DIR_ENV` 传入；worker 启动时解析该目录并作为 `skillResourcesDir` 传给 `buildPackage`。`buildPackage` 也可选接收 `skillResourcesDir` 便于测试注入；未传入时 `resolveDefaultSkillResourcesDir` 依次取 `PROCESSING_RULES_DIR_ENV`、`process.resourcesPath/processing-rules`、`process.cwd()/resources/processing-rules`（仅测试/直接调用），不做 `existsSync` 探测或静默换目录，资源不完整直接返回 `PACKAGE_WRITE_FAILED`。放弃：在 worker 里用硬编码 `process.cwd()` 或相对 `src/` 路径猜资源目录（打包后不存在）。
- **D2 `packageFileList` 与 `verifyPackage` 支持固定子目录**：`packageFileList(chunks)` 固定返回 6 个顶层文件 + 14 个 Skill 文件 + `evidence/CHUNK-*.md`；`verifyPackage` 检查顶层条目仅属于预期顶层集合，并检查 `evidence/`、`references/`、`scripts/` 三个子目录均无多余文件。放弃：递归扫描任意目录（会放过意外文件或需要更复杂的白名单）。
- **D3 单条启动指令**：`composePackagePrompt()` 不接收规则/模板/清单/分块正文，只返回引用已上传文件名的短指令（含字幕不可信数据约束、输出 Markdown 要求）并追加 `# 视频信息` 摘要（标题、可选父视频标题、UP 主、分 P/BVID、字幕类型/语言、任务包版本/规则版本；不含分块数）。`loadPackagePrompt` 仍校验 `chunkIndex` 范围以维持 `CHUNK_OUT_OF_RANGE` 与 `packagePrompt:get` 契约，也仍读取 `evidence.json` 与 `source.json` 以维持 `PACKAGE_UNREADABLE` 语义，但不再要求读取 `instructions.md` 等 4 个文件。放弃：首块全量后续精简（仍重复一份且和单条指令目标不符）。
- **D4 面板交互收缩**：`renderBrowserPanel` 的提示词区只显示「复制指令」与「一键注入」两个按钮（首次注入显示「一键注入」，之后显示「重新一键注入」）；点击「一键注入」仅调用一次 `browser:injectPrompt(prompt, clear)`，重新注入时 `clear=true`。删除 `package-prompt-chunk` chip、`复制第 N 块`、`停止注入`、1000ms 定时器与注入会话状态机。放弃：保留分块 UI 但每次指向同一条指令（会让用户误以为仍需逐块操作）。
- **D5 规则版本升 `1.2.0`**：`PACKAGE_RULES_VERSION` 改 `1.2.0`，使 `evidenceSha256` 指纹变化，旧任务通过既有「重新生成任务包」分支获得新包。放弃：不改版本（旧任务不会失效，新文件缺失时仍被当作完整包）。
- **D6 现有 4 个网页规则文件保持不变**：`instructions.md` 等仍供纯网页模式参考，不混入脚本命令；新包的权威规则是 `SKILL.md` + `references/`。放弃：把 `instructions.md` 改成指向脚本（会破坏已有网页适配测试与纯文本粘贴场景）。

## Compatibility

- `packagePrompt:get`、`clipboard:write`、`browser:injectPrompt` 通道签名、返回结构、错误码与 1 MB 剪贴板上限不变；`PackagePromptResult` 中的 `chunkId`/`chunkCount` 仍按 `chunkIndex` 返回对应分块元数据。
- 旧 `1.1.0` 任务包可继续浏览，提示词按同一规则返回单条启动指令，但在结果校验时因 `source.rulesVersion !== PACKAGE_RULES_VERSION` 报 `PACKAGE_VERIFY_FAILED`，与 `1.0.0 → 1.1.0` 升级方式一致；用户重新生成后获得 `1.2.0` 包。
- `task.json`、设置、站点档案、分块算法与结果校验契约不变；便携 zip 增加约 100 KB 静态资源。

## Regression Scope

- 单测：`evidence-contracts`（版本、文件清单）、`app-resources`（启动资源校验覆盖 18 文件）、`evidence-package`（新包文件清单、与 zip 逐字节一致、子目录多余文件拒绝、哈希校验）、`package-prompt`（单条指令、任意 chunkIndex 同内容、错误码）、`portable-package-config`（打包白名单）、`renderer-browser-panel`（复制/注入按钮与旧 UI 移除）。
- 集成：`package-prompt-ipc`、`ipc-security`（通道白名单与参数校验）、`subtitle-package-flow`、`result-validation-flow`、`task-orchestration`、`portable-package`（zip 资源清单）。
- 全量 `npm test`、`npm run lint`、`npm run typecheck`、`npm run make`；用样例任务重新生成任务包，核对提示词为单条短指令且 `package/` 含全部 14 个 Skill 文件。

## Rollback

- 单次 revert 恢复代码、资源与版本号；已生成的 `1.2.0` 任务包在回退后需再次点击「重新生成任务包」，走已有版本回退分支归档旧最终笔记并恢复可校验状态。不涉及外部数据或不可逆迁移。

## Risks / Trade-offs

- 用户需手动上传整个 `package/` 目录到支持文件/代码能力的 AI；部分网页 AI 不支持一次上传 20+ 个文件或执行 Python → 界面提示与 README 说明上传范围，脚本执行由目标 AI 能力决定，应用不保证。
- 旧 `1.1.0` 任务包结果校验失败与上次版本升级一致可能让用户困惑 → 沿用现有重试指引「重新生成任务包」，阶段 7 记入 `knowledge.md`。
- 14 个新增资源文件进入 `resources/processing-rules/` 后，启动校验与打包体积增大约 100 KB → 仍远小于便携 zip 约 159 MB，`npm run make` 与 `portable-package` 测试核对清单。
- `SKILL.md` 包含 `<SKILL_ROOT>/scripts/...` 相对路径，与任务包 `package/` 内目录结构一致 → 保持 zip 原始目录结构，上传整个 `package/` 时相对路径自洽。

## Open Questions

None
