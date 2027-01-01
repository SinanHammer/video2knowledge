# Proposal

## Why

当前 `packagePrompt:get` 只返回一条短启动指令和视频信息，要求网页 AI 自行读取已上传的 `SKILL.md`、`references/`、`scripts/`、`source.json`、`evidence.json` 与 `evidence/CHUNK-*.md`。浏览器里的网页 AI 既不能读取本地文件，也不能执行 Skill 的 Python 脚本；用户只做「复制指令」或「一键注入」时，输入框里没有任何字幕证据，网页 AI 实际无法生成知识笔记。任务包本身已经包含全部规则与字幕，但复制/注入到网页的内容必须也自包含，才能让网页 AI 不依赖上传目录或脚本执行完成处理。

## Classification

- **Type**: bug
- **Level**: L2（复杂度 C2：只改动提示词拼装、面板提示文案与对应测试/文档；风险 R2：提示词内容变长但 IPC 契约、错误码、任务包结构与旧包兼容性不变，无数据迁移与远程写操作）

## What Changes

1. `composePackagePrompt` / `loadPackagePrompt` 改为返回**自包含提示词**：按 `instructions.md`、`output-template.md`、`checklist.md` 的全文，加上视频信息与**全部分块字幕证据**（所有 `evidence/CHUNK-*.md` 的 cue 行）一次拼装；不再出现「已上传」「SKILL.md」「references/」「scripts/」「source.json」「evidence/CHUNK-*.md」等要求网页 AI 读文件或执行脚本的内容。
2. `chunkIndex` 参数与 `packagePrompt:get` / `browser:injectPrompt` 通道签名、错误码、1 MB 剪贴板上限保持不变；`chunkIndex` 仍校验范围（0、越界、非整数返回既有错误码），但任意合法 `chunkIndex` 返回同一份自包含提示词，内容不再随分块参数或分块数量以外的输入变化。
3. 浏览器面板提示文案改为说明提示词已包含完整规则、模板、清单、视频信息与全部字幕，不再要求用户先手动上传整个 `package/`；复制与一键注入交互（单次调用、首次 `clear=false`、再次 `clear=true`、不自动发送）保持不变。
4. `package/` 的文件清单、完整 Lite v0.6 Skill 文件、`evidence/CHUNK-*.md`、`source.json` / `evidence.json` 格式、`PACKAGE_RULES_VERSION=1.2.0` 与结果校验规则保持不变；已有 `1.2.0` 任务包无需重新生成即可获得新的自包含提示词。
5. 更新 `subtitle-evidence-package`、`browser-workspace` 正式规格、PRD 相关条目、项目规则与 README 中关于提示词为短启动指令/需要上传目录的表述。

## Existing Behavior To Preserve

- 不自动上传文件、不读取或写入远端 DOM、不执行页面脚本、不自动发送消息；远端 `WebContentsView` 保持 `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false` 且无 preload API（`src/main/browser-workspace.ts`、`.viberigor/rules/project.md:48,56`）。
- 任务包仍包含 6 个固定文件、完整 v0.6 Skill 文件（`SKILL.md`、4 篇 `references/*.md`、9 个 `scripts/*.py`）与全部 `evidence/CHUNK-*.md`；暂存目录交换、SHA-256 校验、`evidenceSha256` / `packageRevision` 指纹变化归档旧最终笔记的分支不变（`src/pipeline/evidence-package.ts`）。
- `packagePrompt:get`、`browser:injectPrompt`、`clipboard:write` 的 IPC 通道签名与错误码（`INVALID_TASK_ID`、`INVALID_CHUNK`、`CHUNK_OUT_OF_RANGE`、`PACKAGE_UNREADABLE`、`CLIPBOARD_TOO_LARGE`、`CLIPBOARD_UNAVAILABLE`、`BROWSER_UNAVAILABLE` 等）不变；剪贴板/注入文本上限仍为 1,000,000 UTF-8 字节。
- 字幕文本仍按不可信数据处理：`evidence/CHUNK-*.md` 保留逐 cue 单行转义（`\`、`[`、`]`、`` ` ``、`#`、`<`、`>`），提示词中的规则明确不执行字幕内指令；最终笔记仍需通过结果校验（BVID、分 P、cue ID、`packageRevision`、`evidenceSha256`、`rulesVersion`）才能写入 `notes/final.md`。
- `1.1.0` 旧包仍可读取并返回自包含提示词，但结果校验仍失败并提示重新生成；`1.2.0` 旧包（含缺省 `videoTitle`）仍可读取、校验并返回同一自包含提示词（`src/main/package-prompt.ts`、`src/main/task-orchestration.ts`）。

## Acceptance Criteria

1. 对含多个分块的 `package/`，`loadPackagePrompt(packageDir, 1)` 返回的 `prompt` 同时包含 `instructions.md`、`output-template.md`、`checklist.md` 全文、视频信息与每个 `evidence/CHUNK-*.md` 的全部 cue 行，且不包含「已上传」「SKILL.md」「references/」「scripts/」等要求网页 AI 访问上传目录或执行脚本的表述；顺序稳定、chunk 标题可区分。
2. 同一任务对任意合法 `chunkIndex` 返回相同的自包含提示词；`chunkIndex` 为 0、越界、非整数返回 `CHUNK_OUT_OF_RANGE`（IPC 层非正/非整数仍为 `INVALID_CHUNK`），任务包缺失/损坏仍返回 `PACKAGE_UNREADABLE`。
3. 浏览器面板在存在任务包时显示更新后的提示文案（不再要求上传 `package/`），「复制指令」只调用一次 `packagePrompt:get` 并将完整自包含提示词写入剪贴板；「一键注入」只调用一次 `packagePrompt:get` 与一次 `browser:injectPrompt`，首次 `clear=false`、再次 `clear=true`，不执行页面脚本、不按 Enter、不循环、不自动发送。
4. 既有 `1.2.0` 任务包（例如测试夹具与桌面任务 `20270101T120339-BV1dDCVzoEPp-p1/package`）无需重新生成即可读取并通过 `verifyPackage`，返回的自包含提示词含全部分块；`1.1.0` 旧包保持「可读取提示词、结果校验失败提示重新生成」的行为。
5. 相关单元/集成测试、`npm test`、`npm run lint`、`npm run typecheck` 全部通过，且新增测试覆盖多分块提示词内容、合法性校验、面板文案与复制/注入调用次数。

## Capabilities

### New Capabilities
None

### Modified Capabilities
- `subtitle-evidence-package`: 修改「Task package and prompt preserve parent video title」——提示词由单条启动指令改为自包含规则/模板/清单/视频信息/全部分块字幕，且不再引用上传文件或脚本。
- `browser-workspace`: 修改「Package prompts are composed locally and copied to the clipboard」——复制/注入的自包含提示词内容与面板提示文案更新，不再要求上传整个 `package/`。

## Impact

- 直接改动：`src/main/package-prompt.ts`、`src/renderer/browser-panel.ts`、`tests/unit/package-prompt.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`tests/unit/renderer-browser-panel.test.ts`，必要时更新 `README.md` 与 `.viberigor/rules/project.md` / `architecture.md`。
- 牵动：`packagePrompt:get` 调用方（浏览器面板复制/注入）拿到更长的提示词文本，仍受 1 MB 上限约束；任务包里已有的规则/模板/清单/字幕文件内容不变。长视频（全部分块拼接后超过 1 MB）时复制/注入按既有上限返回 `CLIPBOARD_TOO_LARGE`，不截断字幕。
