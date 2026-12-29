# Tasks

任务起点（阶段 4 开始前 HEAD）：阶段 2/3 设计、规格与任务清单提交。

## 1. main 工作区与 IPC/preload 安全边界（检查点 1）

- [x] 1.1 BrowserWorkspace 增加受信注入与 `clearProfile` 队列串行
  - Files: `src/main/browser-workspace.ts`, `tests/unit/browser-workspace.test.ts`
  - Steps: 先写失败测试：`FakeWebContents` 增加 `paste/selectAll/delete` 记录调用顺序；有活跃视图时 `injectPrompt(text, false, writeClipboard)` 先调用 `writeClipboard(text)`，再 `focus`→`paste` 且不调用 `selectAll/delete`；`clear=true` 时顺序为 `writeClipboard`→`focus`→`selectAll`→`delete`→`paste`；无活跃视图、视图 `isDestroyed()` 为真、缺少 `focus/paste/selectAll/delete` 任一所需方法（`clear=false` 时清理方法不要求）时返回 `BROWSER_UNAVAILABLE` 且不写剪贴板、不调用视图命令；`writeClipboard` 抛错返回 `CLIPBOARD_UNAVAILABLE` 且不 `focus/paste`；编辑命令抛错返回 `BROWSER_UNAVAILABLE`；`clearProfile` 进行中排队的 `injectPrompt` 等其完成后再取活跃视图，档案清除后当前视图关闭则返回 `BROWSER_UNAVAILABLE` 且不写剪贴板/不粘贴；既有 `clearProfile` 行为、错误码、view 创建选项/隔离/导航拒绝测试保持通过。实现 `BrowserWebContentsLike` 扩展、`BrowserWorkspace.injectPrompt`（经 `enqueue`）和 `clearProfile` 主体包入 `enqueue`。
  - Verify: `npm test -- --run tests/unit/browser-workspace.test.ts` 通过；`npm run typecheck` 通过
- [x] 1.2 受信通道 `browser:injectPrompt`、preload 方法与安全测试
  - Files: `src/main/ipc.ts`, `src/preload/index.ts`, `tests/integration/package-prompt-ipc.test.ts`, `tests/integration/ipc-security.test.ts`
  - Steps: 先写失败测试：更新 `ipc-security` 固定通道白名单、preload 精确方法表（新增 `injectPrompt` 并断言调用 `('browser:injectPrompt', text, clear)`）、允许通道集合、invoke 调用计数与远端 sender 拒绝表；`package-prompt-ipc` 夹具提供带 `focus/paste/selectAll/delete` 的 browser workspace；覆盖非受信 sender 返回 `UNTRUSTED_SENDER` 且不写剪贴板/不聚焦/不清空/不粘贴；非字符串 `CLIPBOARD_INVALID`、超 1,000,000 字节 `CLIPBOARD_TOO_LARGE`、缺 clipboard `CLIPBOARD_UNAVAILABLE`、缺 browser `BROWSER_UNAVAILABLE`、无活动视图 `BROWSER_UNAVAILABLE`；成功路径写入剪贴板并调用视图命令，`clear` 仅严格 `true` 触发清空，缺失/非布尔按 `false`；`packagePrompt:get`/`clipboard:write` 原有用例与 `external-boundary.test.ts` 保持通过。实现受信通道与 preload 方法（按 `trusted` 包装、先校验浏览器依赖、再校验 text/大小/剪贴板依赖，再调用 `browser.injectPrompt(raw, clear === true, writeClipboard)`）。
  - Verify: `npm test -- --run tests/integration/package-prompt-ipc.test.ts tests/integration/ipc-security.test.ts tests/integration/external-boundary.test.ts` 通过；`npm run typecheck` 通过
  - Depends on: 1.1

## 2. renderer 注入控件、状态机与样式（检查点 2）

- [x] 2.1 提示词栏一键注入/停止/重新注入 UI、顺序状态机、取消与样式
  - Files: `src/renderer/browser-panel.ts`, `src/renderer/styles.css`, `tests/unit/renderer-browser-panel.test.ts`, `tests/unit/renderer-task-panel.test.ts`（仅 fake API 夹具补齐 `injectPrompt` 如需）, `tests/unit/renderer-login-panel.test.ts`（仅夹具如需）
  - Steps: 先写失败测试：`BrowserPanelApi` fake 增加可控 `injectPrompt`；有分块时有 `一键注入` 按钮与聚焦提示，无任务/无分块/加载中隐藏，既有复制控件/`复制第 N 块`/`重来`/✓/占位/错误/切换任务用例保持通过；点击后按 1→N 调用 `getPackagePrompt` 与 `injectPrompt`（首块立即、后续在 fake timer 约 1000ms 后推进，未到时间不提前调用且块间不并发），首次全部 `clear=false`，进度 `注入中 k/N`、逐块 ✓、完成后 `注入完成 全部 N 块 ✓` 并变 `重新一键注入` 且提示切换为清空警告；运行中按钮禁用、复制控件禁用且 `copyPromptChunk` 不生效；点击 `停止注入` 清定时器、使在途结果失效、未完成块不标记、释放复制控件；读取/注入失败显示稳定错误码并停止、已成功块保留标记；重新注入首块 `clear=true`、后续 `false`，读取首块失败时不清空；任务切换（含切回旧任务）取消并清空 `copiedChunks`/`injectedTasks` 与瞬时状态，卸载 `__browserPanelCleanup` 取消定时器且不再发起 IPC；运行中 `browser:state` 活动视图目标（url/partitionKey）变化或 active 变 null 取消剩余分块并保留已完成标记，同一视图 loading/title 变化不取消。实现提示词栏注入/停止按钮、聚焦/清空提示、`package-prompt-inject`/`package-prompt-stop`/`package-prompt-inject-hint` 节点、会话状态机、1000ms 定时推进与取消、`applyState` 目标变化取消、任务切换重置、错误处理，并在 `styles.css` 补紧凑样式与 `[hidden]` 规则。
  - Verify: `npm test -- --run tests/unit/renderer-browser-panel.test.ts tests/unit/renderer-task-panel.test.ts tests/unit/renderer-login-panel.test.ts` 通过；`npm run lint` 通过；`npm run typecheck` 通过
  - Depends on: 1.2
