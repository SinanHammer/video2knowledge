# Proposal

## Why

当前 `package/` 只有 4 个网页适配规则文件加字幕证据，缺少 Lite v0.6 的 `SKILL.md`、4 篇 `references/` 与 9 个 `scripts/*.py`；注入提示词把相同规则/模板/清单按分块数重复拼接，N 块就重复 N 份全量规范。用户实际使用方式是把整个 Skill 与视频相关文件上传到支持文件/代码执行能力的 AI，一次性注入启动指令即可，不必把上下文拆成多段逐块灌入。

## Classification

- **Type**: feature
- **Level**: L2 — 复杂度 C3（任务包文件清单、资源镜像、提示词拼装、面板交互、打包白名单均改），风险 R2（版本升级与旧包结果校验有既有分支兜底，无数据迁移与远程写操作）

## What Changes

1. **BREAKING** 任务包 `package/` 扩展为完整 v0.6 Skill 包：保留现有 6 个固定文件与 `evidence/CHUNK-*.md`，新增 `SKILL.md`、`references/{knowledge-compilation,legacy-video,output-template,report-profiles}.md`、`scripts/{adaptive_scan,audit_scan,check_delivery,env_check,multisource,prepare,render_evidence,replay_benchmark,subtitle_scan}.py`，与 `video2knowledge-lite-v0.6.zip` 逐字节一致，供用户手动上传。
2. **BREAKING** 注入提示词由「按块拼完整规则/模板/清单/视频信息」改为**单条启动指令**：引用已上传的 Skill 文件与视频信息/证据文件，不含规则正文，不随分块数重复；`packagePrompt:get` 与 `loadPackagePrompt` 仍接受 `chunkIndex` 以保持 IPC 契约兼容，但 `chunkIndex` 不再改变提示词内容。
3. 浏览器面板「任务包提示词」栏改为单条指令的复制与「一键注入」：一次 `browser:injectPrompt`，不再按 1 秒间隔循环注入各块，移除停止注入与逐块状态。
4. `PACKAGE_RULES_VERSION` 升 `1.2.0`；旧 `1.1.0` 包按现有版本分支提示「重新生成任务包」，不自动迁移旧数据。
5. 启动资源目录与便携打包白名单同步包含新增 Skill 文件，启动校验覆盖全部资源文件。

## Existing Behavior To Preserve

- 不自动上传文件、不读远端 DOM、不执行页面脚本、不自动发送（PRD 第 42 行、`.viberigor/rules/project.md:56`）。
- 600 秒时间桶分块与 `evidence/CHUNK-*.md` 保留，用于证据文件与结果校验，不再决定注入次数（`src/pipeline/subtitle-processor.ts:206`）。
- `source.json`/`evidence.json` schema、`task.json` 字段、`packagePrompt:get`/`browser:injectPrompt` 通道签名、1 MB 剪贴板上限与错误码不变（`src/main/ipc.ts:804`、`src/shared/package-prompt-contracts.ts`）。
- 任务包暂存目录交换、SHA-256 校验、指纹变化归档旧最终笔记与版本回退分支不变（`src/pipeline/evidence-package.ts`、`src/main/task-orchestration.ts`）。

## Acceptance Criteria

1. 新生成 `package/` 含 `SKILL.md` + 4 篇 `references/` + 9 个 `scripts/` 与现有 6 个固定文件、全部 `evidence/CHUNK-*.md`，新增文件与 Lite v0.6 zip 逐字节一致，`verifyPackage` 通过。
2. `packagePrompt:get` 返回单条启动指令（小于 1000 字符），不含规则/模板/清单全文；对同一任务任意 `chunkIndex` 返回同一提示词，内容不随分块数 N 膨胀。
3. 浏览器面板显示单条指令的复制与「一键注入」；点击「一键注入」仅调用一次 `browser:injectPrompt`，不自动发送、无 1 秒循环与停止注入按钮。
4. 新包 `source.json.rulesVersion` 为 `1.2.0`；旧 `1.1.0` 包结果校验失败并提示重新生成，重新生成后通过。
5. `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 通过，便携 zip 含新增 Skill 资源文件。

## Capabilities

### New Capabilities
None

### Modified Capabilities
- `subtitle-evidence-package`: 修改「Evidence package contains seven fixed files with escaped cue lines」、「Evidence fingerprint and version rollback invalidate stale final notes」、「Task package and prompt preserve parent video title」——任务包文件清单与 `rulesVersion` 升级、单条启动指令取代逐块全量提示词。
- `browser-workspace`: 修改「Package prompts are composed locally and copied to the clipboard」——由逐块复制/注入改为单条指令复制/注入。
- `portable-package`: 修改「Portable Windows zip contains only runtime files and static resources」与「Processing rules directory is verified at startup」——`extraResource` 与启动校验覆盖新增 Skill 文件。

## Impact

- 直接改动：`src/shared/evidence-contracts.ts`、`src/pipeline/evidence-package.ts`、`src/main/package-prompt.ts`、`src/main/app-resources.ts`、`src/main/index.ts`、`src/worker/stage-worker.ts`、`src/renderer/browser-panel.ts`、`src/renderer/styles.css`、`resources/processing-rules/`、`README.md`、`.gitattributes` 及对应单测/集成测试；`forge.config.mjs` 的 `extraResource` 与 `src/main/ipc.ts` 通道保持不变。
- 牵动：`.viberigor/specs/` 下三份正式规格、任务详情中的包版本展示、便携包体积增加约 100 KB；旧任务包在重新生成前仍可读取并返回单条启动指令，但结果校验会因版本不一致失败。
