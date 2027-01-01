# 验证记录：self-contained-package-prompt

任务起点提交：187b559

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts`、`npx eslint src/main/package-prompt.ts tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts`、`npm run typecheck` | 2 文件 19 项通过；eslint 退出 0；tsc 退出 0 | 先写失败测试 8 项失败后实现；覆盖固定顺序自包含拼装、三份规则全文、全部 chunk、任意合法 `chunkIndex` 同 prompt、非整数/越界错误、缺文件/路径越界、1.2.0/1.1.0 旧包读取与 IPC 剪贴板写入 |
| 1.2 | `npx vitest run tests/unit/renderer-browser-panel.test.ts`、`npx eslint src/renderer/browser-panel.ts tests/unit/renderer-browser-panel.test.ts`、`npm run typecheck` | 36 项通过；eslint 退出 0；tsc 退出 0 | 先改提示文案断言见 2 项失败，再替换 `UPLOAD_SCOPE_HINT` 为自包含提示；复制/注入调用次数、`clear` 状态机与错误提示不变 |

## 规格一致性

检查时间：2027-01-01　轮次：第 1 轮　改动范围：187b559..1bbee58（阶段 4 代码 + 阶段 5 审查修复；另 `a3b730f` 补单 P 同标题用例）
检查方式：按规格一致性检查逐条对照 `proposal.md`、`design.md`、`tasks.md`、两份 spec delta、正式规格与源码/测试

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 2 | 2 | 0 | 0 | 0 |
| 需求（修改） | 2 | 2 | 0 | 0 | 0 |
| 需求（新增） | 0 | 0 | 0 | 不适用：本变更无新增需求 | 0 |
| 需求（删除） | 0 | 0 | 0 | 不适用：本变更无删除需求 | 0 |
| 需求（改名） | 0 | 0 | 0 | 不适用：本变更无改名需求 | 0 |
| 场景 | 19 | 19 | 0 | 0 | 0 |
| 设计决定 | 6 | 5 | 1（D6 文档同步进行中） | 0 | 0 |
| 规格外行为 | — | — | 0 | 是：补充的 `chunk.id` 字符校验与顶部范围说明仅加固既有错误码与自包含语义 | 0 |

### 场景—测试映射

`subtitle-evidence-package`（10 场景）：

| 场景 | 证据 |
|---|---|
| New multi-part package records both titles | `tests/unit/evidence-package.test.ts`（`writes optional source.videoTitle for non-empty titles without changing the fingerprint`：写入 `title` 与 `videoTitle`、`rulesVersion 1.2.0`、指纹不含 `videoTitle`） |
| Legacy package without videoTitle remains valid | `tests/unit/package-prompt.test.ts`（`adds the parent video title line only when non-empty and different from title` 覆盖缺省/空白/等于 `title`；`tests/unit/evidence-package.test.ts` 旧包无 `videoTitle` 可验证、`tests/integration/task-orchestration.test.ts:2826` 缺省与字符串通过） |
| Prompt shows the parent title only when different | `tests/unit/package-prompt.test.ts` `adds the parent video title line...`（不同时输出 `- 视频标题：`，缺省/空白/等于/带空白等于均不输出且标题行恰好 1 条） |
| Single-page new task does not duplicate the title | `tests/unit/evidence-package.test.ts`（`sameTitle` 写入 `source.json.videoTitle`）、`tests/unit/package-prompt.test.ts`（`示例`/`  示例  ` 仅 1 条 `- 标题：示例` 且无视频标题行）、`tests/unit/bili-link-client.test.ts:207`（单 P 链接 `title=videoTitle=data.title`） |
| Non-string videoTitle fails verification | `tests/integration/task-orchestration.test.ts:2826`（`verifyPackageIntegrity accepts missing or string source.videoTitle and rejects non-string`，`videoTitle: 123` 返回 `PACKAGE_VERIFY_FAILED`；该校验位于 `src/main/task-orchestration.ts:3129-3138`，是结果校验前调用的任务包完整性校验入口） |
| Self-contained prompt includes full rules and every chunk | `tests/unit/package-prompt.test.ts` `composes full rules...` 与 `composes a package with the shipped rules without upload or script references`（真实 `resources/processing-rules` 三份文件全文、两份分块、固定顺序、顶部说明、无禁用引用）、`tests/integration/package-prompt-ipc.test.ts` `returns the self-contained prompt and writes it to the clipboard for a valid chunk` |
| Any valid chunk index returns the same prompt | `tests/unit/package-prompt.test.ts` `returns the same prompt for any valid chunk index`（prompt 相同、`chunkId` 分别为 CHUNK-001/002、`chunkCount 2`） |
| Invalid chunk index is rejected | `tests/unit/package-prompt.test.ts` `rejects a chunk index outside the package or not an integer`；`tests/integration/package-prompt-ipc.test.ts` `validates arguments and package state`（IPC 非正/非整数 `INVALID_CHUNK`） |
| Missing or corrupt prompt inputs are unreadable | `tests/unit/package-prompt.test.ts` 的 `evidence.json`/`source.json` 缺失非法、三份规则或分块缺失、`../escape` 越界、空/嵌套/控制字符 chunk id 各用例（返回 `PACKAGE_UNREADABLE`） |
| Legacy 1.1.0 package stays readable but fails validation | `tests/unit/package-prompt.test.ts` `reads a 1.1.0 package and returns a self-contained prompt`；`tests/integration/result-validation-flow.test.ts:664`（旧 `1.1.0` 包校验失败并提示重新生成，重生成 `1.2.0` 后通过） |

`browser-workspace`（9 场景）：

| 场景 | 证据 |
|---|---|
| Compact bar renders for the active task | `tests/unit/renderer-browser-panel.test.ts` `renders a compact bar with copy and inject buttons for a multi-chunk task`（按钮、聚焦提示、`SELF_CONTAINED_PROMPT_HINT` 说明无需上传/脚本）、`shows a placeholder without an active task and no legacy chunk controls` |
| Copy button writes the self-contained prompt | `tests/unit/renderer-browser-panel.test.ts` `copies the self-contained prompt once without changing inject state`；`tests/integration/package-prompt-ipc.test.ts` 剪贴板写入内容为自包含提示词；`tests/unit/package-prompt.test.ts` 全覆盖与禁用引用断言 |
| One-click injection pastes the prompt once without sending | `tests/unit/renderer-browser-panel.test.ts` `injects the instruction once with clear=false and never on a timer`；`tests/integration/package-prompt-ipc.test.ts` `validates and injects prompt text through the trusted browser channel`（只调用 focus/paste 编辑命令） |
| Re-injection clears the focused input first | `tests/unit/renderer-browser-panel.test.ts` `re-injects with clear=true once and warns before and during the round`；`tests/integration/package-prompt-ipc.test.ts`（`clear=true` 时 selectAll/delete 后 paste） |
| Main-process injection uses only edit commands and stays validated | `tests/integration/package-prompt-ipc.test.ts` `validates and injects prompt text...`、`writes trusted clipboard text`、`rejects invalid, oversized clipboard payloads and missing clipboard`、`returns CLIPBOARD_UNAVAILABLE...` |
| Oversized complete prompt fails without truncation | `tests/integration/package-prompt-ipc.test.ts` `rejects oversized self-contained prompts without truncating or pasting`（由真实 `packagePrompt:get` 拼出 >1,000,000 字节完整提示词，剪贴板与注入均返回 `CLIPBOARD_TOO_LARGE`，无写入/粘贴）；`tests/unit/renderer-browser-panel.test.ts` `shows CLIPBOARD_TOO_LARGE for an oversized self-contained prompt and keeps controls ready` |
| Package, browser, or clipboard errors surface stable codes | `tests/unit/renderer-browser-panel.test.ts` `shows the stable error code when reading the package fails and allows retry`、`shows the error when the clipboard write fails and keeps controls ready`、`shows CLIPBOARD_TOO_LARGE...`、`surfaces browser inject failures and leaves the button ready for retry` |
| Task switch and unmount reset injection state | `tests/unit/renderer-browser-panel.test.ts` `resets injection state when switching tasks, including back to an injected task`、`ignores an in-flight read after switching tasks and never injects the old response`、`keeps injecting when the same view reports loading or title updates`（浏览器目标切换） |
| Untrusted senders cannot read prompts or write the clipboard | `tests/integration/package-prompt-ipc.test.ts` `rejects untrusted senders on both channels`、`rejects untrusted senders for browser:injectPrompt without clipboard or view actions`；`tests/integration/ipc-security.test.ts` |

### CRITICAL

无。阶段 5 规格一致性曾怀疑 `verifyPackage` 未校验非字符串 `source.json.videoTitle`；核对后确认规格所指的任务包完整性校验入口是 `TaskOrchestration.verifyPackageIntegrity`（`src/main/task-orchestration.ts:3084-3144`，在结果校验前调用，3129–3130 行对 `videoTitle !== undefined && typeof !== 'string'` 返回 `PACKAGE_VERIFY_FAILED`），已有 `tests/integration/task-orchestration.test.ts:2826` 覆盖 `videoTitle: 123` 失败，非缺陷。

### WARNING

- **W1** 顶部输入说明未显式覆盖规则正文中的直接禁令，且三项关键语义缺少断言
  - 位置：`src/main/package-prompt.ts` `inputScopeNote`、`tests/unit/package-prompt.test.ts`、`tests/integration/package-prompt-ipc.test.ts`
  - 归因：实现/测试
  - 修法：在 `inputScopeNote` 明确「不是完整视频」「不要假装读过其他分块」「本块不是全片覆盖」「未提供的分块」仅指已提供全部分块之外无其他分块；补断言覆盖无需上传/运行脚本、全片语义、综合全部分块输出，并用真实 `resources/processing-rules` 三份规则做拼装断言
  - 处理：已修复（`1bbee58`）
- **W2** 自我审查发现的防御性加固与测试缺口
  - 位置：`src/main/package-prompt.ts` `isEvidenceChunk`、`tests/unit/package-prompt.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`tests/unit/renderer-browser-panel.test.ts`、`tests/unit/evidence-package.test.ts`
  - 归因：实现/测试
  - 修法：`chunk.id` 拒绝空串、`.`/`..`、路径分隔符与控制字符，返回 `PACKAGE_UNREADABLE`；新增真实超 1 MB 完整提示词用例与面板 `CLIPBOARD_TOO_LARGE` 用例；补单 P 同标题写入断言
  - 处理：已修复（`1bbee58`、`a3b730f`）
- **W3** 项目规则、README、PRD、架构文档仍描述旧的短启动指令与手动上传 `package/`
  - 位置：`.viberigor/rules/project.md:55-56`、`README.md:65,74-75,99-100`、`.viberigor/artifacts/project/product/prd.md:61`、`.viberigor/artifacts/project/architecture/architecture.md:308,392`
  - 归因：规格/文档
  - 修法：阶段 6 同步正式规格与 PRD/README/架构；`.viberigor/rules/project.md` 按规则维护要求提请用户审核后更新
  - 处理：阶段 6 处理（见交付节）

### SUGGESTION

无（代码审查 S1/S2 已并入 W2 修复）。

### 未核实

无。真实桌面窗口与真实网页 AI 人工 QA 见 QA 节未执行说明。

### 结论

没有 CRITICAL；WARNING 2 条已修复（`1bbee58`/`a3b730f`），W3 文档同步进入阶段 6 处理；无 SUGGESTION。本轮检查验收证据见后续各节。

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`、`npm run typecheck` | 均退出 0 | 0 | 0 |
| 单元与集成 | `npm test` | 62 文件 994 通过 / 4 跳过（56.91s） | 0 | 0 |
| 定向核心与兼容测试 | `npx vitest run tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts tests/unit/renderer-browser-panel.test.ts` | 3 文件 59 通过 | 0 | 0 |
| 真实打包清单 | `VIDEO2KNOWLEDGE_PACKAGING=1 npx vitest run tests/integration/portable-package.test.ts` | 3 通过 / 1 跳过（113.58s） | 0 | 1 跳过（按设计跳过） |
| 端到端打包 | `npm run make` | 退出 0，产出 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.2.zip` | 0 | 0 |
| 兼容回归 | `npm test` 中 `tests/integration/result-validation-flow.test.ts`、`tests/integration/task-orchestration.test.ts`、`tests/unit/evidence-package.test.ts`、`tests/integration/subtitle-package-flow.test.ts` | 旧 `1.1.0` 包读取自包含提示词但结果校验失败并提示重新生成，重生成后 `1.2.0` 通过；非字符串 `videoTitle` 返回 `PACKAGE_VERIFY_FAILED`；既有 `1.2.0` 包 21 文件/SHA-256 校验不变 | 0 | 0 |
| 性能与安全边界 | `npm test` 中 `tests/unit/evidence-package.test.ts` 40 分钟/5000 cue 性能用例、`tests/integration/ipc-security.test.ts`、`browser:injectPrompt` 与超 1 MB 完整提示词用例 | 性能预算通过；IPC 白名单/origin 校验/剪贴板与注入 1 MB 上限、不截断、不执行 DOM/脚本、不自动发送保持通过 | 0 | 0 |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 187b559..HEAD` | 退出 0（阶段 5 记录提交后复查见交付节） | 0 | 0 |

## 审查

独立只读审查子 agent 审查范围 `187b559..4c6de3f`（阶段 4 两项任务），结论 0 CRITICAL / 3 WARNING / 2 SUGGESTION：

| 意见 | 来源 | 处理 |
|---|---|---|
| [WARNING][引入] 顶部输入说明未覆盖规则正文直接禁令（「不是完整视频」「不要假装读过其他分块」「未提供的分块」） | 子 agent W1 | 已修复：扩展 `inputScopeNote` 明确这些表述仅指已提供全部分块之外无其他分块，并补测试；`1bbee58` |
| [WARNING][引入] 顶部说明三项语义缺少断言且测试使用合成规则而非真实规则 | 子 agent W2 | 已修复：补断言与真实 `resources/processing-rules` 拼装测试；`1bbee58` |
| [WARNING][引入] 项目规则/README/PRD/架构仍写旧短指令与手动上传 | 子 agent W3 | 阶段 6 同步正式规格与 PRD/README/架构；规则文件待用户审批后更新，见交付节 |
| [SUGGESTION][引入] `chunk.id` 仅检查路径归属，空串/分隔符/控制字符仍可进入提示词标题 | 子 agent S1 | 已修复：`isValidChunkId` 拒绝空串、`.`/`..`、路径分隔符与控制字符并补用例；`1bbee58` |
| [SUGGESTION][引入] 超长提示词与面板 `CLIPBOARD_TOO_LARGE` 缺少端到端断言 | 子 agent S2 | 已修复：真实超 1 MB 提示词经 IPC 返回 `CLIPBOARD_TOO_LARGE` 且无剪贴板/粘贴，面板展示错误码并可重试；`1bbee58` |

审查核查无问题项：固定拼装顺序与 `.trim()`/`.trimEnd()` 行为；全部分块按 `evidence.json` 顺序；任意合法 `chunkIndex` 同 prompt 且 `chunkId` 随参数变化；错误码与校验顺序；`src/main/ipc.ts`、preload、共享契约与面板状态机未改变；`resources/processing-rules` 未改动；`PACKAGE_RULES_VERSION` 仍 `1.2.0`。

## QA

- 自动化路径：`tests/unit/package-prompt.test.ts` 覆盖真实 `resources/processing-rules` 三份规则与全部分块拼装、禁用引用扫描、错误分支；`tests/integration/package-prompt-ipc.test.ts` 覆盖 `packagePrompt:get` → `clipboard:write`/`browser:injectPrompt` 通道、超 1 MB 完整提示词不截断、不可信发送者；`tests/unit/renderer-browser-panel.test.ts` 覆盖复制/注入调用次数、`clear` 切换、错误码展示、重试与任务/视图切换重置。
- 打包产物核对：`npm run make` 退出 0，产出 zip；`portable-package` 集成 3 通过/1 跳过确认便携 zip 清单未受本次改动影响。
- 未执行：真实桌面窗口人工点击「复制指令」/「一键注入」与真实网页 AI（如 DeepSeek）注入效果验证；原因：本环境无交互式桌面/真实网页 AI 站点，且旧任务包实例目录 `C:\Users\ThinkPad\Desktop\20270101T120339-BV1dDCVzoEPp-p1\package` 已不存在，无法作为实测材料；由用户按需手工验收。
- 未发现阻塞问题。

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| 1. 对含多个分块的 `package/`，`loadPackagePrompt(packageDir, 1)` 返回同时包含三份规则全文、视频信息与每个分块全部 cue 行的自包含提示词，不含「已上传」「SKILL.md」「references/」「scripts/」等要求，顺序稳定、标题可区分 | `tests/unit/package-prompt.test.ts`（`composes full rules...`、`composes a package with the shipped rules...`、`returns the self-contained prompt...`）、`tests/integration/package-prompt-ipc.test.ts` | 通过 |
| 2. 任意合法 `chunkIndex` 返回相同自包含提示词；0/越界/非整数返回 `CHUNK_OUT_OF_RANGE`（IPC 层 `INVALID_CHUNK`），缺失/损坏返回 `PACKAGE_UNREADABLE` | `tests/unit/package-prompt.test.ts`、`tests/integration/package-prompt-ipc.test.ts`（定向 59 项通过） | 通过 |
| 3. 面板显示更新提示文案，「复制指令」一次 `packagePrompt:get` 写入完整提示词；「一键注入」一次 `packagePrompt:get` + 一次 `browser:injectPrompt`，首次 `clear=false`、再次 `clear=true`，不执行页面脚本、不按 Enter、不循环、不自动发送 | `tests/unit/renderer-browser-panel.test.ts`（18 项提示词相关通过，全文件 37 项）、`tests/integration/package-prompt-ipc.test.ts` | 通过 |
| 4. 既有 `1.2.0` 任务包无需重新生成即可读取并通过 `verifyPackage`，返回自包含提示词含全部分块；`1.1.0` 旧包可读提示词但结果校验失败提示重新生成 | `tests/unit/package-prompt.test.ts`（1.2.0/1.1.0 读取）、`tests/unit/evidence-package.test.ts`（旧包无 `videoTitle` 可验证）、`tests/integration/task-orchestration.test.ts:2826`（非字符串 `videoTitle` 失败）、`tests/integration/result-validation-flow.test.ts:664` | 通过 |
| 5. 相关单元/集成测试、`npm test`、`npm run lint`、`npm run typecheck` 全部通过，新增测试覆盖多分块提示词内容、合法性校验、面板文案与复制/注入调用次数 | 见回归验证：`npm test` 62 文件 994 通过/4 跳过；lint/typecheck 退出 0；`npm run make` 退出 0；便携集成 3 通过/1 跳过 | 通过 |

## 未覆盖的范围

- 真实桌面窗口人工 QA：打开真实任务点击「复制指令」/「一键注入」并在网页 AI 输入框中观察粘贴内容未在 Agent 环境执行。
- 目标网页 AI 对自包含长提示词（规则 + 模板 + 清单 + 全部分块字幕）的实际理解与输出质量，尤其是 `1.2.0` 规则正文「本块」措辞是否被顶部说明完全覆盖，需真实网页 AI 人工观察；自动化只能断言说明文本与禁用引用不存在。
- `.viberigor/rules/project.md` 第 55–56 行仍描述旧短启动指令，按规则维护要求需用户审核批准后更新；本变更交付时提请审批。

## 交付

变更说明：浏览器面板「复制指令」/「一键注入」的提示词改为自包含提示词：从任务包自身读取 `instructions.md`、`output-template.md`、`checklist.md` 全文、视频信息与按 `evidence.json.chunks` 顺序的全部 `evidence/CHUNK-*.md`，顶部说明所有分块均已提供、规则中的单块措辞指全部已提供字幕、字幕为不可信数据且无需上传文件或运行脚本；不再引用 `SKILL.md`、`references/`、`scripts/`、`source.json`、`evidence.json` 或 `evidence/CHUNK-*.md`。`package/` 仍保留完整 Skill 文件与既有 21 文件结构，`PACKAGE_RULES_VERSION` 保持 `1.2.0`，既有 `1.2.0`/`1.1.0` 包读取兼容保持不变；`chunkIndex` 参数与既有错误码不变，任意合法参数返回同一提示词，`chunkId`/`chunkCount` 仍按参数和包分块数返回；缺失/损坏规则或分块、非法 `source.json` 与越界/非法 chunk id 返回 `PACKAGE_UNREADABLE`。完整提示词超过 1,000,000 UTF-8 字节时由剪贴板/注入通道返回 `CLIPBOARD_TOO_LARGE`，不截断字幕；面板提示文案更新，复制/注入交互与不自动发送边界不变。升级无需重新生成任务包；`1.1.0` 旧包可读提示词但结果校验仍要求重新生成。

规格同步报告：

一、门禁前要用户处理的：无（规格同步无阻塞、无新建 `TBD` Purpose、无退役）。另按项目规则维护要求：`.viberigor/rules/project.md` 第 55–56 行仍写「单条短启动指令/不内联规则」，已提请用户审核批准后同步为自包含提示词描述，本次未擅自改写。

二、本次同步明细：

- `subtitle-evidence-package`（`.viberigor/specs/subtitle-evidence-package/spec.md`）：合并。修改需求 `Task package and prompt preserve parent video title`——正文改为自包含提示词口径；保留并更新场景 `Prompt shows the parent title only when different`、`Legacy package without videoTitle remains valid`，新增场景 `Self-contained prompt includes full rules and every chunk`、`Any valid chunk index returns the same prompt`、`Invalid chunk index is rejected`、`Missing or corrupt prompt inputs are unreadable`、`Legacy 1.1.0 package stays readable but fails validation`；`New multi-part package records both titles`、`Single-page new task does not duplicate the title`、`Non-string videoTitle fails verification` 保持不变。自检通过（无 `ADDED/MODIFIED/REMOVED/RENAMED` 标题、需求正文含 SHALL/MUST、9 条需求无重名）。
- `browser-workspace`（`.viberigor/specs/browser-workspace/spec.md`）：合并。修改需求 `Package prompts are composed locally and copied to the clipboard`——正文改为自包含提示词与面板提示口径；更新场景 `Compact bar renders for the active task`、`Copy button writes the self-contained prompt`、`One-click injection pastes the prompt once without sending`，新增场景 `Oversized complete prompt fails without truncation`；其余场景保留。自检通过（8 条需求无重名，其余内容未改动）。

`prd.md` 已回写 R8 并补来源 `self-contained-package-prompt`；`README.md` 与 `.viberigor/artifacts/project/architecture/architecture.md` 已同步自包含提示词描述并重记 architecture manifest；`.viberigor/rules/project.md` 待用户批准后单独更新。本变更未记录待提交的范围外问题。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已同步 | `.viberigor/specs/subtitle-evidence-package/spec.md`、`.viberigor/specs/browser-workspace/spec.md`；PRD R8、README、架构与 manifest 同阶段提交；项目规则变更待用户审批 |
| PR | 未开始 | 需用户当次明确同意后创建 |
| 合并 | 未开始 | 需用户当次明确同意 |
| 发布 | 未开始 | 需用户当次明确同意 |
| 发布后验证 | 未开始 | — |
