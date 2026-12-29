# 验证记录：任务包提示词一键注入

任务起点提交：2de9658

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/browser-workspace.test.ts --testTimeout=30000`；`npm run typecheck`；`npm run lint` | 37 passed（37）；typecheck exit 0；lint exit 0 | 实现前新增 4 个用例全部失败（`h.workspace.injectPrompt is not a function`）；实现后通过：`injectPrompt` 顺序（写剪贴板→focus→可选 selectAll/delete→paste）、无活动/已销毁/缺方法/异常错误码、`clearProfile` 入 `enqueue` 串行；既有 33 项保持通过 |
| 1.2 | `npx vitest run tests/integration/package-prompt-ipc.test.ts tests/integration/ipc-security.test.ts tests/integration/external-boundary.test.ts --testTimeout=30000`；`npm run typecheck`；`npm run lint` | 41 passed（41，3 文件）；typecheck exit 0；lint exit 0 | 实现前 9 项失败（通道未注册、preload 缺 `injectPrompt`、通道白名单/方法表不匹配）；实现后通过：固定通道白名单（31 通道）、preload 精确方法表（含 `injectPrompt`，`allowed` 31 通道 invoke 31 次）、远端 sender `UNTRUSTED_SENDER` 且不写剪贴板/不 focus/selectAll/delete/paste、参数与 1 MB 上限、缺 browser/clipboard/无活动视图错误码、成功路径与 `clear` 仅严格 `true`；`external-boundary` 保持通过；检查点 1 完成 |
| 2.1 | `npx vitest run tests/unit/renderer-browser-panel.test.ts tests/unit/renderer-task-panel.test.ts tests/unit/renderer-login-panel.test.ts --testTimeout=30000`；`npm run lint`；`npm run typecheck` | 124 passed（124，3 文件）；lint exit 0；typecheck exit 0 | 实现前新增 17 个用例失败（缺注入/停止按钮与状态机）；实现后通过：按钮/聚焦提示显隐、1→N 顺序与 1000ms 间隔、进度/✓/完成态与「重新一键注入」、重新注入仅首块 `clear=true`、首块读取失败不发送清空、运行中复制控件禁用与复制忽略、停止/在途结果忽略/保留已完成标记、读取/注入失败与抛错错误码、任务切换（含切回旧任务与 null）重置、面板卸载清理定时器与在途结果、同一视图 loading/title 更新不取消、url/partitionKey/active=null 目标变化取消后续分块、复制/重来清除瞬时完成提示且重来保留重新注入状态；既有 26 项保持通过；检查点 2 完成 |

## 规格一致性

检查时间：2026-12-29　轮次：第 1 轮
改动范围：2de9658..6e7c970，共 12 个文件（`src/main/browser-workspace.ts`、`src/main/ipc.ts`、`src/preload/index.ts`、`src/renderer/browser-panel.ts`、`src/renderer/styles.css`、`tests/unit/browser-workspace.test.ts`、`tests/unit/renderer-browser-panel.test.ts`、`tests/unit/renderer-task-panel.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`tests/integration/ipc-security.test.ts`、`tasks.md`、`verification.md`）
检查方式：按规格一致性检查逐条对照任务、规格变更需求与场景、设计决定及改动范围；不运行测试。

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 3 | 3 | 0 | — | 0 |
| 需求（新增、修改） | 1 | 1 | 0 | — | 0 |
| 需求（删除） | 0 | — | — | 无删除需求 | — |
| 需求（改名） | 0 | — | — | 无改名需求 | — |
| 场景 | 14 | 14 | 0 | — | 0 |
| 设计决定 | 5 | 5 | 0 | — | 0 |
| 规格外行为 | — | — | 0 | — | — |

### CRITICAL

无

### WARNING

无

### SUGGESTION

无

### 未核实

无

### 结论

3 个任务均已在 `tasks.md` 打勾并在“任务验证”有通过记录；修改后的“Package prompts are composed locally and copied to the clipboard”需求与 14 个场景在实现和测试中均有对应分支与断言；D1–D5 的实现位置逐项吻合（工作区队列与错误映射、受信通道严格 `clear`、重新注入首块清空、渲染层会话状态机与取消、安全边界与测试）；未发现改动引入规格外的新对外分支或新增持久化状态。本轮 0 CRITICAL / 0 WARNING，可进入回归验证与独立代码审查。

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`；`npm run typecheck` | lint 退出 0；typecheck 退出 0 | 0 | 无 |
| 单元测试 | `npm test -- --maxWorkers=1 --testTimeout=30000`；`npx vitest run tests/unit/task-lock.test.ts --testTimeout=30000` | 审查修复后全量：49 文件中 48 通过、1 失败；737 项中 733 通过、1 失败、3 跳过（128.65s）。单文件复跑：14 项中 13 通过、1 失败。阶段 7 于 `31cb66c` 最终复跑：49 文件全部通过，737 项中 734 通过、3 跳过、0 失败（96.65s），`task-lock` 本轮通过 | 0（新增/修改 28 项用例全部通过；含任务验证 1.1/1.2/2.1 及审查修复补充的 3 项；审查修复前全量 734 项 730 通过/1 失败/3 跳过） | 1 次偶发：`tests/unit/task-lock.test.ts` · `re-reads a corrupt lock once so a lock completed by a concurrent writer is not deleted (R2)`，断言 `expected 'corrupt' to be 'occupied'`，与 `baseline.md` 已知计时敏感条目一致，本任务未改动该测试与 `src/main/task-lock.ts`；最终复跑通过 |
| 集成测试 | `npm test -- --maxWorkers=1 --testTimeout=30000` | `package-prompt-ipc`、`ipc-security`、`external-boundary`、`task-management-flow` 等集成文件全部通过（含于全量 48 个通过文件） | 0 | 无 |
| 兼容性回归 | 全量测试中既有复制/提示词/浏览器面板/任务面板用例；`git diff 2de9658..HEAD --name-status` | 既有 `renderer-browser-panel`（46 项，含保留的复制/重来/错误/占位/切换任务用例）、`BrowserWorkspace`（37 项）及 `renderer-task-panel`/`renderer-login-panel` 全量通过；改动文件仅 12 个源码/测试/流程文件，无任务包/设置/任务持久化格式或既有 IPC 通道签名改动 | 0 | 无 |
| 端到端 | `npm run make`；`tests/integration/task-management-flow.test.ts` 等含于全量回归 | 审查修复后 `npm run make` 退出 0，Vite main/preload/renderer 构建与 win32/x64 zip 打包成功，产物位于 `out/make`；无真实桌面窗口自动化工具，真实站点人工 QA 见“QA”与“未覆盖的范围” | 0 | 无 |
| 性能与安全 | 全量回归中的 `ipc-security`、`browser-workspace`、`renderer-browser-panel`、`package-prompt-ipc`、`external-boundary`；`rg -n "executeJavaScript\|insertCSS\|executeInMainWorld\|preload" src/main/browser-workspace.ts src/main/ipc.ts src/preload/index.ts src/renderer/browser-panel.ts` | 31 通道固定白名单、preload 精确方法表（31 次 invoke）、远端 sender `UNTRUSTED_SENDER` 且不写剪贴板/不操作视图、1 MB 上限、无活动/销毁视图 `BROWSER_UNAVAILABLE`、`clear` 仅严格 `true`、远端视图仍 `contextIsolation/sandbox/nodeIntegration` 且无 preload；改动源码无 `executeJavaScript`/`insertCSS`/`executeInMainWorld`/`preload` 匹配（`rg` 无输出，退出 1）；序列固定 1000ms 间隔无新增高开销操作 | 0 | 无 |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 2de9658..11a7762`；`--range 2de9658..31cb66c` | 均退出 0（检查 `f8c3309`/`9feb5a8`/`6e7c970`/`11a7762`/`31cb66c`） | 0 | 无 |

## 审查

审查方式：独立只读代码审查（全新上下文子 agent `ses_d3fdc521effeflFCrsLSRPu0ep`，范围 `2de9658..6e7c970`，不创建 worktree、不修改文件、不运行测试）。结果：0 CRITICAL / 0 WARNING / 3 SUGGESTION；无违反验收条件或安全边界的代码问题；同时核对 D1–D5、Compatibility、Risks、Rollback、Checkpoints、tasks Files 与测试断言质量均无问题。

| 意见 | 来源 | 处理 |
|---|---|---|
| S1（SUGGESTION）：同任务运行中 `chunkCount` 变化取消注入分支缺测试 | 独立代码审查 #1 | 已核实成立并修复：先新增 `cancels a running injection when the same task chunk count changes`（2→3 块时停止后续调度、保留已完成 ✓、按钮变「重新一键注入」），补测通过；修复提交随阶段 5 修复提交 |
| S2（SUGGESTION）：完成态会话在同任务分块数变化后仍显示陈旧「注入完成 全部 2 块 ✓」且隐藏复制主按钮 | 独立代码审查 #2 | 已核实成立并修复：先新增 `drops a stale completion state when the same task chunk count changes`（修复前失败：仍显示旧完成提示），在 `handlePromptCoordinatorChange` 的 `chunkCount` 变化分支运行中先取消、非运行态也清理 `activeInjection`；修复后回退普通进度（`已复制 2/3`、显示 `复制第 3 块`、按钮仍「重新一键注入」），三组测试 127 项通过 |
| S3（SUGGESTION）：「停止注入」测试未直接覆盖清除待执行 `setTimeout` 的路径 | 独立代码审查 #3 | 已核实成立并修复：新增 `clears the pending timer when stopping before the next chunk is scheduled`（第 1 块完成、1000ms 定时器未触发时停止，推进 2000ms 无后续读取/注入、第 2 块保持未标记、复制控件恢复可用），补测通过 |

审查修复后执行 `npm run lint` 退出 0、`npm run typecheck` 退出 0、全量测试 49 文件 733 通过/1 已知 `task-lock` 失败/3 跳过、`npm run make` 退出 0。审查意见修复未改变对外规格行为，无需改 `tasks.md` 或规格变更。

## QA

- 自动化可复现部分：`npm run make` 构建出 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.1.zip`（退出 0）；`external-boundary` 确认未新增网络/脚本能力；`ipc-security` 确认通道白名单/preload/远端拒绝。
- 真实桌面应用人工 QA（AC8）：**未执行**。当前会话没有可操作带界面 Electron 桌面窗口及真实站点登录输入框的 GUI 自动化工具，也无法完成 DeepSeek/元宝/自定义 HTTPS 站点的登录与人工聚焦；本环境未提供可验证的桌面交互通道。替代证据为 jsdom 渲染层测试（按钮/提示/顺序/间隔/停止/重新注入/取消）、真实 `BrowserWorkspace` 单测（fake `webContents` 记录 `focus/selectAll/delete/paste` 顺序与剪贴板写入时机）以及 IPC 集成测试（受信/非受信、参数与错误码）；待有界面环境按以下步骤人工复核：在构建版打开站点并登录 → 在网页输入框点击聚焦 → 点击「一键注入」观察分块按约 1 秒顺序进入输入框且未发送 → 点击「重新一键注入」观察旧内容先清空再填入。

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| AC1 有已生成任务包且有分块时显示「一键注入」，无任务/无分块不显示 | `show the inject button and focus hint only when chunks exist`、`shows a placeholder without an active task`、`shows a loading hint while the package chunk count is unknown` | 通过（自动化） |
| AC2 点击一键注入按 1→N 写剪贴板、聚焦、粘贴，间隔约 1 秒，不发送/Enter | `injects all chunks in order with 1000ms gaps and finishes`；`injects into the active view writing the clipboard first and clearing only when requested`；`validates and injects prompt text through the trusted browser channel`；改动源码无 `executeJavaScript`/Enter 发送逻辑 | 通过（自动化） |
| AC3 每块成功显示 ✓ 与进度，完成显示完成态并变「重新一键注入」 | `injects all chunks in order with 1000ms gaps and finishes`（断言 `注入中 1/5`…`注入完成 全部 5 块 ✓`、`重新一键注入`） | 通过（自动化） |
| AC4 重新一键注入首块先全选+删除再粘贴，后续不清空 | `re-injects with clear only on the first chunk`、`does not clear when re-injection fails to read the first chunk`、`injects into the active view writing the clipboard first and clearing only when requested`（`writeClipboard`→`focus`→`selectAll`→`delete`→`paste`） | 通过（自动化） |
| AC5 注入期间显示进度与「停止注入」，停止后不再处理后续，未完成块不标记 | `stops injection, ignores an in-flight result, and keeps completed marks`、`disables copy controls and ignores copy actions while injecting` | 通过（自动化） |
| AC6 无活动浏览器/视图关闭/读取失败/剪贴板失败时停止并展示稳定错误码与消息 | `stops on a browser inject failure and shows the stable error`、`stops on a chunk read failure after marking earlier chunks`、`stops and reports a thrown inject call`、`returns BROWSER_UNAVAILABLE without clipboard or edit calls when no view is injectable`、`maps clipboard and edit command failures without touching later commands`、`returns CLIPBOARD_UNAVAILABLE without view actions when clipboard is missing`、`rejects invalid, oversized clipboard payloads and missing clipboard` | 通过（自动化） |
| AC7 新 IPC 仅受信本地 origin，非受信 `UNTRUSTED_SENDER` 且无副作用，远端无 preload、无脚本/DOM 操作 | `rejects untrusted senders for browser:injectPrompt without clipboard or view actions`、`ipc-security.test.ts` 固定通道白名单 31 项/preload 精确方法表/远端 sender 拒绝、`external-boundary.test.ts` 通过；`rg` 检查改动源码无 `executeJavaScript`/`insertCSS`/`executeInMainWorld`/`preload` | 通过（自动化） |
| AC8 既有功能保持通过，新增测试与 lint/typecheck/test/make 通过；真实应用人工验证并记录 | 审查修复后全量回归 733 passed/1 已知 `task-lock` 历史失败（新增失败 0），阶段 7 于 `31cb66c` 最终复跑 49 文件全部通过、734 通过/3 跳过；`npm run lint`/`npm run typecheck`/`npm run make` 退出 0；提交信息检查 `2de9658..11a7762` 退出 0（阶段 6/7 提交由本地 hook 检查）；真实应用人工站点注入验证未执行（见“QA”与“未覆盖的范围”） | 自动化部分通过；人工 QA 未执行，待有界面环境补验 |

## 未覆盖的范围

- 真实桌面应用中对真实站点（DeepSeek/元宝或自定义 HTTPS 站点）的输入框注入、站点长度限制与粘贴拦截、重新注入清空的实际页面表现未做人工验证；原因见“QA”。
- 无真实网页焦点检测（主进程不操作 DOM，按设计无法检测用户是否先聚焦输入框/站点是否接受粘贴）。
- 全部分块顺序追加到单一输入框的站点长度上限、输入法/站点快捷键影响不在自动化覆盖范围内。

## 交付

变更说明：浏览器面板「任务包提示词」栏在保留原有分块小块、「复制第 N 块」、「重来」与 ✓ 进度等复制流程的基础上，新增「一键注入」按钮：先在网页输入框点一下聚焦，点击后按约 1 秒间隔依次把 1→N 分块写入系统剪贴板、聚焦当前远端视图并调用 Electron 粘贴编辑命令填入输入框，不执行页面脚本、不读写 DOM、不自动发送；注入期间显示「注入中 k/N」进度并可「停止注入」，全部完成后按钮变为「重新一键注入」，再次运行会先用全选+删除清空当前聚焦输入框内容再从第 1 块填入（首块 `clear=true`，后续 `clear=false`；首块读取失败时不清空）。仅主进程窄通道 `browser:injectPrompt(text, clear)` 可用（本地受信 origin、沿用 1 MB 上限与 `CLIPBOARD_*` 错误码，无活动/销毁视图返回 `BROWSER_UNAVAILABLE`），远端页面仍无 preload API 且保持 `contextIsolation`/`sandbox`/`nodeIntegration:false`。对使用的影响与升级注意：无需迁移任何任务、任务包或设置数据；原有复制流程、提示词内容与旧任务包兼容性不变；重新注入会删除输入框中已有文字（含手工输入），每块注入都会覆盖系统剪贴板（最终保留最后一块提示词），且需用户先点击网页输入框聚焦（界面只提示、不检测焦点）；站点可能限制粘贴或总长度。

规格同步报告（阶段 6）：
一、门禁前需用户处理：无。
二、同步明细：`.viberigor/specs/browser-workspace/spec.md` — 合并。修改需求 `Package prompts are composed locally and copied to the clipboard`（重写需求正文，允许受信本地通道 `browser:injectPrompt(text, clear)` 通过主进程编辑命令注入，仍禁止页面脚本/DOM 操作/自动发送；新增 7 个场景：`One-click injection renders alongside copy controls`、`One-click injection pastes chunks in order without sending`、`Stopping injection leaves remaining chunks unmarked`、`Re-injection clears the focused input first`、`Main-process injection uses only edit commands and stays validated`、`Injection stops on package, browser, or clipboard errors`、`Task switch, browser target change, and unmount cancel injection`；修改场景 `Untrusted senders cannot read prompts or write the clipboard` 增加 `browser:injectPrompt` 与聚焦/清空/粘贴拒绝；既有 6 个场景保留）。同步后自检通过，正式规格与规格变更逐字一致（14 个场景）。文档回写：PRD R8、`architecture.md` IPC 契约、`.viberigor/rules/project.md`（manifest 重记并 verify 13/13 `ok`）、`README.md`、`docs/方案-视频知识速览.md`。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已完成 | `.viberigor/specs/browser-workspace/spec.md`（修改需求 1 条、新增场景 7 个、修改场景 1 个），随文档回写提交 `31cb66c` |
| PR | 未做 | 用户未明确同意推送/开 PR；本任务提交保留在本地 `main` 分支 |
| 合并 | 未做 | 未推送/未开 PR |
| 发布 | 未做 | 用户未明确同意发布；未打包发版（仅本地 `npm run make` 验证构建） |
| 发布后验证 | 未做 | 未发布 |

本任务记下的范围外问题：无（既有待用户决定项 `I-003` 不属于本任务新增范围外问题）。
