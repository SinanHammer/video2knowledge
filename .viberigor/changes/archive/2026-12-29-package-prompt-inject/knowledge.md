---
modules: [browser-workspace, ipc, renderer]
tags: [package-prompt, inject, browser-panel, ipc, electron]
problem_type: 架构
---

# 经验记录：任务包提示词一键注入

## 现象

浏览器面板的任务包提示词原先只能逐块复制到系统剪贴板、由用户到网页 AI 输入框逐块粘贴；需求要求新增「一键注入」，按约 1 秒间隔把 1→N 全部分块填入当前站点输入框，不自动发送、不执行页面脚本、不读写 DOM，并提供停止与「重新一键注入」（先清空输入框已有内容）。

## 根因

约束本身决定了实现边界：远端 `WebContentsView` 不暴露 preload、不执行 `executeJavaScript`、不读写 DOM，主进程无法检测网页输入框是否聚焦，只能依赖用户先在页面点击输入框，并通过 Electron 主进程编辑命令（`focus` / `selectAll` / `delete` / `paste`）完成填入选填；同时顺序注入跨约 1 秒间隔，必须处理停止、任务切换、浏览器目标变化与面板卸载时的取消，以及 `clearProfile` 异步清理与注入的并发。

## 失败的尝试

无已验证失败的实现尝试；设计阶段否决并记录在 `design.md` 的备选方案：远端页内脚本定位/聚焦输入框（违反不操作 DOM/不注入脚本边界）、单个 IPC 循环注入全部分块（主进程持有序列状态，渲染层无法响应停止与任务切换）、渲染层先 `clipboard:write` 再单独 `browser:paste`（两步之间存在并发窗口且多一条通道）。

## 有效的方案

- **主进程窄通道**：新增受信 `browser:injectPrompt(text, clear)` 与 preload 窄方法 `injectPrompt`；IPC 先校验浏览器工作区、`text` 为字符串、UTF-8 ≤ 1,000,000 字节与剪贴板依赖（沿用 `CLIPBOARD_INVALID`/`CLIPBOARD_TOO_LARGE`/`CLIPBOARD_UNAVAILABLE`），再调用 `BrowserWorkspace.injectPrompt`。
- **工作区队列与顺序**：`injectPrompt` 与既有入口打开/删除、`clearProfile` 一样经 `enqueue` 串行；队列内取当时活跃视图并检查未销毁与所需编辑方法（`clear=false` 不要求清理方法），先写剪贴板，再 `focus()`、仅 `clear === true` 时 `selectAll()`+`delete()`、最后 `paste()`；无视图/编辑失败返回 `BROWSER_UNAVAILABLE` 且不污染剪贴板。
- **渲染层会话状态机**：复用 `copiedChunks` 作为 ✓ 与进度来源，新增会话内 `injectedTasks` 决定按钮「一键注入」/「重新一键注入」与清空警告文案；单活跃会话 `{ taskId, total, completed, token, timer, outcome }`，第 1 块立即处理、后续用 1000ms `setTimeout` 串行推进；运行中禁用复制控件并显示「停止注入」。
- **取消语义**：停止、任务切换（含切回旧任务）、浏览器活动目标（`partitionKey`/`url`/`active=null`）变化、`chunkCount` 变化与 `__browserPanelCleanup` 均清定时器并递增 token，使在途 IPC 结果失效；已完成块保留 ✓，未完成块不标记；同一视图 loading/title 变化不取消。
- **重新注入清空**：只有重新注入的第 1 块传 `clear=true`，首块读取失败时尚未调用通道因此不清空；按钮变为「重新一键注入」时聚焦提示切换为先清空再注入的警告。

## 验证证据

- 规格一致性第 1 轮 0 CRITICAL / 0 WARNING；独立代码审查 0 CRITICAL / 0 WARNING / 3 SUGGESTION，3 条建议均已核实、补测并修复（`chunkCount` 变化取消与清理完成态、待执行定时器停止，提交 `11a7762`），详见 `verification.md` 的“审查”表。
- 全量回归：审查修复后 `npm test -- --maxWorkers=1 --testTimeout=30000` → 49 文件 48 通过、1 失败；737 项 733 通过、1 失败、3 跳过（128.65s），唯一失败为基线已知 `tests/unit/task-lock.test.ts` 计时敏感用例（与本变更无关）；阶段 7 于 `31cb66c` 最终复跑 → 49 文件全部通过，737 项 734 通过、3 跳过（96.65s），`task-lock` 本轮通过；新增失败 0。
- `npm run lint`、`npm run typecheck`、`npm run make` 均退出 0；提交信息检查 `tools/check-commit-msg.sh --range 2de9658..11a7762` 退出 0，后续阶段 6/7 提交由本地 hook 检查。
- 关键新增测试：`tests/unit/browser-workspace.test.ts`（写入顺序、清空、无视图/销毁/缺方法、异常映射、`clearProfile` 串行）、`tests/integration/package-prompt-ipc.test.ts` 与 `tests/integration/ipc-security.test.ts`（受信/非受信、参数与大小上限、preload 方法表、通道白名单）、`tests/unit/renderer-browser-panel.test.ts`（顺序/间隔/进度/停止/重新注入/错误/任务切换/卸载/目标变化取消、同任务分块数变化取消与完成态清理、待执行定时器停止）。

## 预防

- 顺序异步操作涉及定时器与在途 IPC 时，用 token + 集中取消函数并在停止、任务切换、目标变化和卸载路径统一调用，测试覆盖在途结果晚到。
- 新增本地 IPC 必须同步更新固定通道白名单、preload 精确方法表、远端 sender 拒绝（且无剪贴板/视图副作用）与外部边界测试，不放宽既有通道。
- 远端页面能力边界只允许主进程窄编辑命令，继续禁止页面脚本、DOM 读写与自动发送；界面只做聚焦/清空提示而不尝试 DOM 检测。
- 涉及视图生命周期（异步清除档案）的操作入同一队列串行，避免注入作用于已关闭或正在清除的视图。
