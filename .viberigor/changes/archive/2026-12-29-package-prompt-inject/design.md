# Design

## Context

当前实现与约束：

- 浏览器面板提示词栏位于 `src/renderer/browser-panel.ts`（`promptSection`、`renderPromptSection`、`copyPromptChunk`、`copiedChunks`/`nextPromptIndex`）：当前任务有任务包分块时渲染分块小块、`复制第 N 块` 主按钮、全部复制后的 `重来`；复制流程是渲染层调用 `api.getPackagePrompt(taskId, chunkIndex)`（主进程 `packagePrompt:get` 只读 `package/` 目录现读现拼，`src/main/ipc.ts:532-567`）后调用 `api.copyToClipboard(prompt)`（主进程 `clipboard:write`，校验 string、1,000,000 字节上限与 `IpcDependencies.clipboard`，错误码 `CLIPBOARD_INVALID`/`CLIPBOARD_TOO_LARGE`/`CLIPBOARD_UNAVAILABLE`，`src/main/ipc.ts:50,569-599`）。
- 浏览器远端视图由主进程 `BrowserWorkspace`（`src/main/browser-workspace.ts`）创建和管理，`ActiveView` 持有 `BrowserViewLike`/`BrowserWebContentsLike`；`BrowserWebContentsLike` 目前只声明 `focus?()`，Electron 45.8.2 `webContents` 还提供 `paste()`、`selectAll()`、`delete()`（`node_modules/electron/electron.d.ts`）。`BrowserWorkspace.setVisible` 隐藏时调用本地视图 `focusLocalView`（`src/main/browser-workspace.ts:638-655`）；`openEntry`/`openCustom`/`removeEntry` 经 `enqueue` 串行（`src/main/browser-workspace.ts:166-173`），但 `clearProfile` 含异步 `clearStorageData()/clearCache()` 当前未包在 `enqueue` 内（`src/main/browser-workspace.ts:583-621`），`closeActiveView` 直接同步调用 `closeCurrentView()`（`src/main/browser-workspace.ts:672-674`）。
- 远端视图安全边界：`openParsed` 固定 `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`，无 preload（`src/main/browser-workspace.ts:523-530`）；不调用 `executeJavaScript`，不注入脚本、不读写 DOM；测试 `tests/unit/browser-workspace.test.ts` 断言创建选项与窗口打开处理器，`tests/integration/ipc-security.test.ts` 断言通道白名单、preload 精确方法表和远端 sender 拒绝。
- 本地 IPC 集中在 `src/main/ipc.ts`：`trusted(event, handler, ...args)` 只允许 `allowedOrigins` 内的 `senderFrame.origin`，非受信直接返回 `{ ok: false, code: 'UNTRUSTED_SENDER' }`；浏览器通道在 `browser` 依赖缺失时返回 `BROWSER_UNAVAILABLE`（`src/main/ipc.ts:86-103,601-724`）。preload `src/preload/index.ts` 只暴露固定方法，无通用 invoke/send/on。
- 正式规格 `.viberigor/specs/browser-workspace/spec.md:129-168` 的任务包提示词需求当前明确禁止应用向远端页面注入文本、操作 DOM 或自动发送，只允许复制到剪贴板；本设计按提案修改这条边界。
- 测试基线（`.viberigor/artifacts/project/context/baseline.md`）：49 个测试文件、706 通过/3 跳过；`tests/unit/task-lock.test.ts` 是基线已知计时敏感用例；`npm run make` 前需关闭正在运行的 `out\video2knowledge-win32-x64\video2knowledge.exe`。

归档经验与本次规避：

- `2026-12-27-task-package-prompt-copy/knowledge.md`：提示词由主进程从任务目录 `package/` 现读现拼；剪贴板经 `IpcDependencies.clipboard` 注入（不要用 `navigator.clipboard`），1 MB 上限；jsdom 点击后区块重渲染要用新的 `querySelector` 引用。本次继续复用 `packagePrompt:get` 读取与 `clipboard` 注入，`injectPrompt` 只使用主进程 Electron 编辑命令；测试避免复用重渲染前的节点。
- `2026-12-27-browser-panel-compact-fullscreen/knowledge.md`：提示词栏单行为 `hint + chunk + next + reset`，`hidden` 属性加 `[hidden]{display:none}`；全屏时保留提示词栏。本次新增独立注入按钮、停止按钮和一行聚焦提示，沿用同一行/紧凑样式与 `hidden` 切换，不破坏全屏可见性。
- `2026-12-23-browser-workspace/knowledge.md`：`browser:setBounds` 非法入参按 0 归一返回 `{ok:true}`；状态事件只推本地渲染 webContents；窗口/视图生命周期串行。本次注入也经 `BrowserWorkspace.enqueue` 串行，避免与打开/关闭/清除档案并发；不改变既有通道参数归一与状态事件路径。
- `2026-12-23-project-skeleton/knowledge.md`：IPC 只暴露共享摘要/契约，跨层形状变化同步两侧测试。本次不改持久化结构；新增通道、preload 与 renderer `BrowserPanelApi` 类型同步更新，并更新通道白名单/preload 方法表测试。

## Goals / Non-Goals

**Goals:**

- 在浏览器面板「任务包提示词」栏新增独立「一键注入」：按 1→N 顺序读取每块提示词、写入系统剪贴板、聚焦当前远端视图并执行粘贴，相邻分块间隔约 1000ms；不发送、不执行脚本、不读写 DOM。
- 每块成功后复用现有分块 ✓ 标记与进度；全部完成显示完成态并把按钮变为「重新一键注入」；注入期间显示进度并可「停止注入」。
- 重新注入在第一次粘贴请求时由主进程先 `selectAll()` + `delete()` 清空当前聚焦编辑区，再粘贴第 1 块，之后按顺序粘贴其余块，避免新旧内容叠加。
- 主进程新增受信窄通道 `browser:injectPrompt(text, clear)`，复用 1 MB 上限、剪贴板错误码与 `UNTRUSTED_SENDER` 校验；无活动视图/视图关闭/剪贴板失败/提示词读取失败时停止序列并显示稳定错误。

**Non-Goals:**

- 不自动发送消息、不按 Enter、不点击网页发送按钮，不读取网页响应或生成结果。
- 不注入脚本、不调用 `executeJavaScript`、不查询/定位/聚焦网页 DOM 输入框、不暴露远端 preload 或放宽远端视图 `webPreferences`。
- 不改变现有复制流程（分块小块、`复制第 N 块`、`重来`、✓ 标记与错误码）和浏览器面板其他功能；不改变 `packagePrompt:get`、`clipboard:write` 契约与持久化格式。
- 不检测网页输入框是否聚焦（主进程在不操作 DOM 的前提下无法检测），不保证站点接受粘贴或长文本不被站点长度限制截断；不做自适应间隔或站点专用适配。

## Impact Analysis

- **Direct changes**:
  - `src/main/browser-workspace.ts`：`BrowserWebContentsLike` 增加可选 `paste?()`、`selectAll?()`、`delete?()`；`BrowserWorkspace` 新增 `injectPrompt(text: string, clear: boolean, writeClipboard: (text: string) => void): Promise<BrowserResult<{}>>`，经 `enqueue` 检查活跃视图未销毁、所需编辑命令存在，调用 `writeClipboard` 后依次 `focus()`、可选 `selectAll()`+`delete()`、`paste()`；失败映射 `BROWSER_UNAVAILABLE` / `CLIPBOARD_UNAVAILABLE`。同时把 `clearProfile` 的现有主体包入 `enqueue`（行为与返回不变），使异步清除站点档案与打开/删除入口/注入严格串行；`closeActiveView` 保持同步关闭（注入命令序列在队列内无 await，关闭后队列中的注入看到 `active=null` 直接返回 `BROWSER_UNAVAILABLE`，不会向已关闭视图粘贴）。
  - `src/main/ipc.ts`：新增受信通道 `browser:injectPrompt(text, clear)`——先检查浏览器依赖（缺失返回 `BROWSER_UNAVAILABLE`），再校验 `text` 为字符串（`CLIPBOARD_INVALID`）、UTF-8 字节数 ≤ `MAX_CLIPBOARD_BYTES`（`CLIPBOARD_TOO_LARGE`）、`clipboard` 依赖存在（`CLIPBOARD_UNAVAILABLE`），然后调用 `browser.injectPrompt(raw, clear === true, (value) => clipboard.writeText(value))`。
  - `src/preload/index.ts`：暴露窄方法 `injectPrompt(text: string, clear: boolean) => ipc.invoke('browser:injectPrompt', text, clear)`。
  - `src/renderer/browser-panel.ts`：`BrowserPanelApi` 增加 `injectPrompt(text, clear)` 返回 `{ ok: true } | { ok: false; code; message? }`；提示词栏新增 `一键注入`/`重新一键注入` 按钮、`停止注入` 按钮与聚焦提示文本；渲染层维护注入会话状态、1000ms 定时推进、停止/取消与错误展示；复用 `copiedChunks` 标记。
  - `src/renderer/styles.css`：为注入按钮、停止按钮与聚焦提示补充紧凑样式，沿用 `.package-prompt*` 与 `[hidden]`。
  - 测试：`tests/unit/browser-workspace.test.ts`（`FakeWebContents` 增 `paste/selectAll/delete`，覆盖注入顺序、清空、无视图、已销毁、方法缺失、写剪贴板抛错）、`tests/unit/renderer-browser-panel.test.ts`（注入顺序/间隔/标记/完成态/停止/重新注入 clear/错误停止/禁用复制/切换任务与卸载取消）、`tests/integration/ipc-security.test.ts`（通道白名单、preload 方法表与调用参数、远端 sender 拒绝且不写剪贴板/不触碰视图）、`tests/integration/package-prompt-ipc.test.ts`（`browser:injectPrompt` 成功与参数/剪贴板上限/无视图/无剪贴板错误，夹具提供带 `paste/selectAll/delete/focus` 的浏览器 workspace）。`tests/unit/renderer-task-panel.test.ts` 的 fake API 若因 `BrowserPanelApi` 类型/对象补齐需要增加 `injectPrompt`，仅补夹具。
  - 文档与规格（阶段 6）：`.viberigor/specs/browser-workspace/spec.md`（任务包提示词需求正文与场景）、PRD R8、`architecture.md` IPC 契约、`rules/project.md`、`README.md`、`docs/方案-视频知识速览.md`。
- **Upstream / downstream and interfaces**:
  - 新 IPC `browser:injectPrompt(text: string, clear: boolean) -> { ok: true } | { ok: false; code; message? }`；错误码沿用 `UNTRUSTED_SENDER`、`BROWSER_UNAVAILABLE`、`CLIPBOARD_INVALID`、`CLIPBOARD_TOO_LARGE`、`CLIPBOARD_UNAVAILABLE`（后三者消息沿用 `clipboard:write` 文案）。`clear` 仅 `=== true` 视为清空，其他缺失/非布尔值按 `false` 处理（不因类型错误单独拒绝，避免旧/异常调用意外清空）。
  - 渲染层仍以 `packagePrompt:get(taskId, chunkIndex)` 读取每块提示词，再以 `browser:injectPrompt(prompt, clear)` 完成写剪贴板+聚焦+可选清空+粘贴；`clipboard:write` 保持不变供手动复制使用。
  - 现有 `packagePrompt:get`、`clipboard:write`、`browser:*` 与 `tasks:*` 通道签名/返回形状/错误码不变；preload 方法表增加 `injectPrompt`，`ipc-security` 精确方法表与通道白名单同步更新。
  - `BrowserWorkspace.injectPrompt` 第三参 `writeClipboard` 由 IPC 注入（不把 Electron `clipboard` 耦合进工作区构造函数），工作区保持可单测。
- **Existing data and state**:
  - 不改 `task.json`、`package/`、`settings.json` 或任务包内容/规则版本；不改会话分块副本、站点档案；仅主进程向系统剪贴板写入每块提示词（与手动复制相同，完成后剪贴板为最后一块提示词）并调用远端视图编辑命令改变网页输入框内容（重新注入先清空）。
  - 旧任务包与旧提示词读取/复制行为不变；切换任务时清空会话内 `copiedChunks` 与 `injectedTasks`（见 D4 任务切换重置）；浏览器关闭或切换站点时取消运行中的注入并保留已完成 ✓ 标记；均不落盘。

## Decisions

### D1 渲染层按分块串行编排，主进程一次通道完成「写剪贴板 + 聚焦 + 可选清空 + 粘贴」

- 选择：渲染层仍逐块调用 `packagePrompt:get` 读取提示词，成功后调用新通道 `browser:injectPrompt(prompt, clear)`；该通道在主进程一次完成剪贴板写入、远端视图聚焦、可选清空与粘贴，并返回结果。相邻块之间由渲染层用 `setTimeout` 等待 1000ms（第 1 块立即执行，之后每块间隔约 1 秒）。放弃「一个 IPC 循环注入全部分块」：主进程需读多个提示词、持有序列状态与取消令牌，且渲染层无法响应停止/任务切换；放弃「渲染层先 `clipboard:write` 再单独 `browser:paste`」：两步之间可能被并发操作打断，并多一条新通道。
- 放弃「改用远端页内脚本定位/聚焦输入框」：违反不操作 DOM/不注入脚本的安全边界；放弃「用 `webContents.sendInputEvent` 逐字模拟键盘」：慢、易受输入法/站点快捷键影响且无必要。
- `BrowserWorkspace.injectPrompt` 经 `enqueue` 执行；同时把 `clearProfile` 包入 `enqueue`（`openEntry`/`openCustom`/`removeEntry` 已在队列内），使粘贴与打开、删除入口、清除站点档案等视图写操作串行。队列内取当时活跃视图，检查 `isDestroyed()` 与所需方法存在后再调用 `writeClipboard`，因此无活动视图或视图已销毁时不会先污染剪贴板。`focus/selectAll/delete/paste` 为同步调用，中间没有 `await`；`closeActiveView` 是窗口关闭时的同步 close，若在注入排队前后发生，等待队列的注入只会看到 `active=null` 返回 `BROWSER_UNAVAILABLE`，不会在关闭中途交错执行或向已销毁视图粘贴。剪贴板写入抛错映射 `CLIPBOARD_UNAVAILABLE`；编辑命令抛错映射 `BROWSER_UNAVAILABLE`。

### D2 复用现有错误码与 1 MB 上限，不新增持久化或共享错误联合

- 选择：`browser:injectPrompt` 在进入工作区前做与 `clipboard:write` 相同的 string/1 MB/剪贴板依赖校验，错误码与消息沿用 `CLIPBOARD_INVALID`、`CLIPBOARD_TOO_LARGE`、`CLIPBOARD_UNAVAILABLE`；无工作区、无活动视图、视图已销毁、缺少编辑命令或命令抛错统一 `BROWSER_UNAVAILABLE`（无工作区用现有文案「浏览器工作区不可用。」，工作区内部用「当前没有可注入的浏览器页面。」/「浏览器视图不支持注入。」/「注入到网页输入框失败。」）。`trusted` 包装保证非受信 sender 在任何参数校验/剪贴板/视图操作前返回 `UNTRUSTED_SENDER`。
- 放弃新增 `INJECT_*` 错误码：需求明确沿用现有剪贴板错误码；也不新增 `NOT_FOCUSED`，因为主进程无法在不操作 DOM 的前提下检测输入框聚焦，粘贴无目标时 Electron 的 `paste()` 静默无效果，界面只能提前提示用户先点击输入框。

### D3 重新注入的清空语义与焦点提示

- 选择：`clear` 只在重新注入的第一次分块粘贴调用上传 `true`；工作区执行顺序为 `focus()` → `selectAll()` → `delete()` → `paste()`。首次「一键注入」所有块 `clear=false`（追加到输入框现有内容后）；任何任务一旦开始过注入（含成功、停止、失败），按钮文本变为「重新一键注入」，下一次运行的第一次粘贴自动带 `clear=true`。如果重新注入在读取第 1 块提示词时失败、尚未发出 `browser:injectPrompt`，则不清空输入框。
- 选择：点击注入按钮后，主进程每次 `focus()` 把焦点交还远端视图并恢复其先前聚焦的编辑元素，然后执行编辑命令；在提示词栏下方显示聚焦提示：未注入过时为「注入前请先在网页输入框中点一下聚焦；注入只填入内容，不会自动发送。」；任务已开始过注入（按钮为「重新一键注入」）时改为「重新注入会先清空网页输入框当前内容，再从第 1 块开始填入；请先点一下输入框聚焦，不会自动发送。」，明确告知清空行为。不使用 `executeJavaScript` 或 DOM 查询定位输入框。
- 风险已知仍采用：`selectAll()`/`delete()` 作用于当前聚焦的可编辑元素；若用户未先点击目标输入框而焦点落在其他可编辑区域，可能选中/删除该区域内容，在非可编辑页面通常无效果。该行为由用户明确选择「先清空再注入全部块」，界面提示先聚焦输入框，不额外检测/规避。

### D4 渲染层注入会话状态机、进度与停止

- 状态：沿用 `copiedChunks: Map<taskId, Set<number>>` 作为 ✓ 标记与进度来源；新增会话内 `injectedTasks: Set<taskId>`（记录当前任务会话中已开始过注入的任务，决定按钮文案）和单个活跃注入状态 `{ taskId, total, completed, token, timer, outcome }`（`running | completed | stopped | failed`）。开始任何一轮注入时清空该任务的 `copiedChunks` 标记，使进度从 `注入中 0/N` 随成功逐块增长。
- 任务切换重置：渲染层记录 `lastActiveTaskId`；当协调器通知的当前任务 `taskId` 变化（含变为 `null`）时，先取消运行中的注入（清定时器、递增 token、不再发后续 IPC），再清空 `copiedChunks` 与 `injectedTasks` 并清除瞬时注入结果与错误提示；切回旧任务时按钮回到「一键注入」、无旧 ✓ 标记，符合正式规格与提案中「切换任务重置」的会话状态口径。
- 点击「一键注入」/「重新一键注入」：
  - 仅当当前任务存在且 `chunkCount >= 1`、且无运行中的注入时响应；`clearFirst = injectedTasks.has(taskId)`，随后把 `taskId` 加入 `injectedTasks`。
  - 立即清空 `promptError`，进入 `running`；注入按钮禁用且文案为 `注入中…`，显示可用「停止注入」按钮；分块小块、`复制第 N 块`、`重来` 全部禁用，`copyPromptChunk` 运行中直接返回，防止并发写剪贴板打乱注入。
  - 顺序处理 `index = 1..N`：`getPackagePrompt(taskId, index)` → 成功则 `injectPrompt(prompt, clearFirst && index === 1)`；成功后在 `copiedChunks` 加 `index`、`completed = index`、重渲染进度；若 `index < N` 则用 `setTimeout(1000ms)` 调度下一块。第 1 块不等待 1 秒；块间不并发。
  - 提示文案：运行中 `任务包提示词：注入中 ${completed}/${total}`；全部完成 `任务包提示词：注入完成 全部 ${total} 块 ✓`（并因全部标记 ✓ 显示 `重来`、隐藏 `复制第 N 块`，注入按钮变为「重新一键注入」）。
- 停止、失败与取消：
  - 点击「停止注入」：清除待执行的 `setTimeout`、递增 `token` 使在途结果失效、`outcome = 'stopped'`、`running = false`；之后不再处理任何后续分块，在途响应返回后因 token 不一致被忽略（不更新标记/不调度），已完成块的 ✓ 保留、未完成块保持未标记；重渲染后释放复制控件并显示「重新一键注入」。
  - 提示词读取结果 `{ ok:false }` 或调用抛错：立即停止，在既有 `package-prompt-error` 显示 `${code}: ${message ?? '读取任务包提示词失败'}`（读取失败沿用现有文案；注入失败显示 `${code}: ${message ?? '注入到网页输入框失败'}`）；`injectPrompt` 抛错显示 `注入到网页输入框失败: ${message}`。已成功块保留标记，未成功块不标记，不再调度后续块。
  - 运行中当前任务切换（`taskId` 变化或 `chunkCount` 变化）或面板卸载（`__browserPanelCleanup`）：清除定时器、递增 token 取消，不发起后续 IPC；`taskId` 变化按上述任务切换重置清空会话标记并渲染新任务，卸载后不再触碰 DOM/IPC。瞬时注入结果仅在对应任务仍活动时展示。
  - 运行中浏览器目标变化：`applyState` 比较前后活动视图的目标标识（`partitionKey` 与 `url`；活动视图变为 `null`、切换站点或切换页面均视为目标变化，同一页面的 loading/title/导航事件不算），若注入正在运行则立即清除定时器、递增 token 取消后续分块并标记 `stopped`，保留已完成 ✓ 标记，重渲染释放复制控件并显示「重新一键注入」；这样 1 秒间隔内切换站点/关闭浏览器不会把后续分块注入到新站点。在途 IPC 响应因 token 失效被忽略。
  - 非运行状态下用户点击复制分块或 `重来`：分别执行既有复制流程/清空复制标记，并清除瞬时注入提示状态；`重来` 不清除 `injectedTasks`，因此按钮保持「重新一键注入」、下次运行仍先清空输入框。
- 兼容既有复制行为：`renderPromptSection` 在无活动任务/无分块时保持原占位与加载文案，不显示注入按钮与聚焦提示；有分块时在保留原按钮/小块/`重来` 基础上增加 `package-prompt-inject`（`一键注入`/`注入中…`/`重新一键注入`）、`package-prompt-stop`（仅运行中显示，文本「停止注入」）与 `package-prompt-inject-hint`（聚焦提示）。全部可见控件用 `hidden` 与 CSS `[hidden]{display:none}` 控制。

### D5 安全边界与测试可验证性

- 仍不向远端视图注入 preload、不调用 `executeJavaScript`、不改变 `contextIsolation/sandbox/nodeIntegration` 与窗口打开/权限/证书拒绝规则；仅主进程 `webContents.focus()/selectAll()/delete()/paste()` 四个编辑命令作用于已由用户打开的当前远端视图。`browser:injectPrompt` 仅注册在本地 IPC，远端 sender 无法调用、远端页面也没有 `injectPrompt` 桥接。
- 工作区单测可用 fake `webContents` 记录调用顺序（`focus` → `selectAll` → `delete` → `paste`，`clear=false` 时不出现 `selectAll/delete`）与 `writeClipboard` 调用时机；IPC 集成测试断言通道白名单、preload 方法表、远端 sender 不触发任何剪贴板/视图操作、参数与大小错误；renderer 测试用 fake `injectPrompt` 与 fake timers（或可控 `setTimeout`）断言顺序、约 1000ms 间隔、标记/完成态、停止与重新注入 `clear` 标志、错误停止、任务切换取消与卸载清理。

## Compatibility

- 现有 `packagePrompt:get`、`clipboard:write` 与全部 `browser:*` 通道签名/返回/错误码不变；既有复制流程与测试保持通过（注入只在有分块时增加新控件，不改复制按钮行为与文案）。新通道是增量固定通道，通道白名单和 preload 精确方法表测试同步更新。
- `BrowserPanelApi` 增量为 `injectPrompt`；`ApplicationApi` 为交叉类型，preload 暴露新方法，同包一起发布，不对跨版本组合做兼容。
- 远端视图 `webPreferences`、无 preload、导航/权限/证书/窗口策略不变；不执行页面脚本或 DOM 操作，安全边界仅放开主进程编辑命令对已聚焦编辑区的粘贴/清空（重新注入）。
- 任务数据、任务包、提示词内容、设置与测试基线结构不变；旧任务包可直接使用注入。
- 用户可见预期变化：重新一键注入会清空当前聚焦输入框中的原有内容（含手工输入）；注入会多次改写系统剪贴板（最终保留最后一块提示词）；未先点击输入框时粘贴可能无效果而界面无法检测；站点可能拦截粘贴或限制总长度。

## Regression Scope

- 新增/更新测试按层覆盖全部验收条件：
  1. **workspace 单测**（AC2/AC4/AC6/AC7）：`injectPrompt` 有活跃视图 `clear=false` 时只 `focus/paste` 并先写剪贴板、`clear=true` 时顺序为 `focus/selectAll/delete/paste`；无活跃视图、`isDestroyed()` 为真、缺 `paste/selectAll/delete/focus` 时返回 `BROWSER_UNAVAILABLE` 且不写剪贴板/不调用命令；`writeClipboard` 抛错返回 `CLIPBOARD_UNAVAILABLE` 且不粘贴；编辑命令抛错返回 `BROWSER_UNAVAILABLE`；`clearProfile` 经队列与注入串行（清除进行中排队的注入等待其结束、当前视图已关闭后返回 `BROWSER_UNAVAILABLE` 且不写剪贴板/不粘贴）；排队/关闭视图后注入不作用于已关闭视图；所有现有 view 创建选项/隔离/导航拒绝/`clearProfile` 行为测试保持通过。
  2. **IPC/preload/安全集成**（AC1/AC6/AC7）：`browser:injectPrompt` 注册在固定通道白名单；preload 精确方法表含 `injectPrompt` 且调用 `('browser:injectPrompt', text, clear)`；远端 sender 返回 `UNTRUSTED_SENDER` 且不写剪贴板/不聚焦/不清空/不粘贴；非字符串 `CLIPBOARD_INVALID`、超 1,000,000 字节 `CLIPBOARD_TOO_LARGE` 且不写剪贴板/不粘贴；缺 clipboard `CLIPBOARD_UNAVAILABLE`、缺 browser `BROWSER_UNAVAILABLE`、无活动视图 `BROWSER_UNAVAILABLE`；成功路径写入剪贴板并调用视图命令，`clear` 仅 `true` 触发清空；`packagePrompt:get`/`clipboard:write` 原有用例保持通过；外部边界（无新网络/脚本能力）回归。
  3. **renderer 单测**（AC1/AC2/AC3/AC4/AC5/AC6）：有分块时显示 `一键注入` 按钮与聚焦提示、无任务/无分块/加载中隐藏；点击后按 1→N 调用 `getPackagePrompt` 与 `injectPrompt`（首块立即、后续间隔约 1000ms，续块等待未到时不提前调用），进度 `注入中 k/N`、每块 ✓ 标记、全部完成显示完成态并变「重新一键注入」且聚焦提示切换为清空警告；重新注入首块传 `clear=true`、后续 false，首次全 false；停止按钮清除定时器/忽略在途结果、未成功块不标记、释放复制控件；读取/注入失败展示稳定错误码并停止；运行中复制控件禁用；任务切换（含切回旧任务）取消并重置 ✓/注入标记，卸载取消定时器和后续 IPC；运行中活动浏览器目标变化/关闭（`browser:state` 活动视图 url/partitionKey 变化或 active 变 null）取消后续分块并释放控件，同一视图 loading/title 状态更新不取消；原有复制/重来/错误/占位/切换任务用例全部保持通过；`renderer-task-panel.test.ts` 与 `renderer-login-panel.test.ts` 仅夹具同步。
  4. **真实应用人工 QA**（AC8）：阶段 5 在构建后的应用中打开至少一个真实站点（DeepSeek 或自定义 HTTPS 站点），在网页输入框点击聚焦后执行一次「一键注入」（至少 2 块夹具或真实任务包），观察按约 1 秒顺序进入输入框且未自动发送；执行「重新一键注入」观察旧内容被清空后重新填入；记录观察结果（未做则证据栏注明未做与原因）。
  5. **规格与文档同步核对**（AC8）：阶段 3 修改 `browser-workspace` 规格变更的任务包提示词需求；阶段 6 同步正式规格、回写 PRD R8、`architecture.md` IPC 契约、`rules/project.md` 与 README/docs，扫描过时「不注入远端、只复制」描述并更新。
- 发布前检查：`npm run lint`、`npm run typecheck`、全量 `npm test -- --maxWorkers=1 --testTimeout=30000`（基线已知 `task-lock` 计时敏感失败单独复跑说明）、`npm run make`；提交信息用 `tools/check-commit-msg.sh --range 任务起点..HEAD` 核对；既有基线失败与新增失败分开记录。

## Rollback

- 无数据库、无数据迁移、无任务文件/任务包/设置写入；回退方式为整体回退本次代码与文档提交（或 revert 相应提交）。注入只影响运行时剪贴板与远端网页输入框当前内容，关闭/切换页面或用户手动清空即可恢复，不留下持久化状态。
- 若只回退渲染层保留新 IPC/通道：旧渲染层不会调用 `browser:injectPrompt`，通道白名单仍有效但不影响安全边界；若只回退主进程/IPC 而保留渲染层，点击注入会因通道不存在/未实现而报错，因此按成对提交整体回退。回退后可运行 `tests/integration/ipc-security.test.ts` 与 `tests/unit/renderer-browser-panel.test.ts` 回归既有复制流程与安全边界。

## Checkpoints

阶段 4 按以下检查点分段实施，每个检查点完成并把验证证据记入 `verification.md` 后进入下一段；已获用户授权按推荐默认连续推进，不逐检查点停下询问（L3 检查点证据仍完整保留，每段结束时更新执行记录与可恢复提交）：

1. **检查点 1（main 工作区 + IPC/preload 安全边界）**：完成 `BrowserWorkspace.injectPrompt`/`BrowserWebContentsLike` 扩展、`browser:injectPrompt` 受信通道、preload `injectPrompt` 与安全边界测试/夹具同步；验证方式：`tests/unit/browser-workspace.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`tests/integration/ipc-security.test.ts` 定向通过且 `npm run typecheck` 通过。
2. **检查点 2（renderer 注入控件、会话状态机与样式）**：完成提示词栏注入/停止按钮、聚焦提示、顺序调度/间隔/停止/重新注入清空标志/错误与取消处理、样式和 renderer 测试；验证方式：`tests/unit/renderer-browser-panel.test.ts` 及相关 renderer 测试通过、`npm run lint`/`npm run typecheck` 通过，随后进入阶段 5 完整回归、规格一致性、独立代码审查与真实应用 QA。

## Risks / Trade-offs

- 网页输入框未由用户先点击聚焦时，`paste()`/清空可能无效果或作用于其他可编辑区域；主进程无法检测焦点 → 界面显示聚焦提示；错误清空风险由用户已确认的「先清空再注入全部块」取舍承担，不引入页面脚本。
- 全部分块顺序追加进一个输入框，总量可能超出站点长度限制或被站点拦截粘贴，固定 1000ms 也不感知站点处理耗时 → 与手动逐条粘贴的站点限制一致，失败/截断只能由用户观察后重新注入或回退复制流程；界面无法可靠检测每块是否真正进入 DOM。
- 点击「停止注入」、任务切换或浏览器目标变化时若某块 IPC 已在途，主进程可能仍完成该块粘贴，但渲染层按取消语义忽略其结果/不标记；取消后立即停止调度后续块，属于已接受的微小竞态，不会继续注入后续分块。站点切换事件若恰好与下一次定时器同轮到达，最坏可能多发一块到新站点，随后立即取消；renderer 在 `applyState` 同步取消已把窗口压到最小。
- 注入会覆盖系统剪贴板为最后一块提示词 → 与现有复制流程一致；不尝试恢复用户原剪贴板，避免额外系统依赖与权限。
- `selectAll()` + `delete()` 在非可编辑页面或错误焦点下可能选中页面文本但删除无效，或在其他可编辑控件中删除内容 → 在聚焦提示中明确要求先点目标输入框；按钮变为「重新一键注入」时提示文案同步改为「重新注入会先清空网页输入框当前内容，再从第 1 块开始填入……」，在点击前告知清空影响。
- 新增定时器/异步序列若在任务切换或面板卸载时未清理可能在卸载后调用 IPC 或触碰已移除 DOM → 设计明确 `cancelInjection` 清除 timeout/递增 token，清理钩子调用，测试覆盖任务切换与卸载。
- `ipc-security` 等测试硬编码精确通道白名单/preload 方法表 → 阶段 4 同步更新断言与夹具，阶段 5 全量回归区分新增与基线已知失败。

## Open Questions

- 无阻塞性开放问题。按钮文案（`一键注入`/`注入中…`/`重新一键注入`/`停止注入`）与聚焦提示措辞属于界面细节，已按现有风格在本设计确定，可在阶段 2 门禁微调；不改变 IPC 契约、任务清单或测试验收口径。
