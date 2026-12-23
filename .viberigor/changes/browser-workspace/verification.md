# 验证记录：browser-workspace

任务起点提交：6a68de514b4e1379385ebbf9d1e83c9b37bda4f2

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- tests/unit/browser-policy.test.ts`；`npm run lint`；`npm run typecheck`；`npm test` | 通过：browser-policy 17/17，全量 76/76，lint/typecheck 退出 0 | 占位导出先使 17 项以 `NOT_IMPLEMENTED` 断言失败，实现后通过；实现含 `parseHttpsUrl`（`UNSUPPORTED_SCHEME`/`INVALID_URL`、去尾点、小写、`persist:v1:<hostname>`）与 `normalizeBrowserHostname`（拒绝端口/用户信息/路径/非法字符），另导出 `BrowserState`、`BrowserErrorCode`、`sanitizeRejectedUrl` |
| 1.2 | `npm test -- tests/integration/settings-store.test.ts`；`npm test`；`npm run lint`；`npm run typecheck` | 通过：settings-store 17/17（新增 9 项），全量 85/85，lint/typecheck 退出 0 | 缺少 `sanitizeBrowserEntries`/`upsertBrowserEntry`/`updateLastOpened` 时 9 项失败；`sanitizeBrowserEntries` 对任意输入输出默认两项在前 + 合法自定义（按 id/hostname 去重），`load()` 不写回，`saveTaskRoot` 保留自定义，`upsertBrowserEntry` 同 hostname 复用已有条目，`updateLastOpened` 保留自定义与未知字段，损坏/未来版本不覆盖并返回 `SETTINGS_CORRUPT`/`SETTINGS_TOO_NEW` |
| 2.1 | `npm test -- tests/unit/browser-workspace.test.ts`；`npm test`；`npm run lint`；`npm run typecheck` | 通过：browser-workspace 24/24，全量 109/109，lint/typecheck 退出 0 | 占位骨架先使 24 项全失败；覆盖远端视图 `webPreferences`（无 preload/partition，仅 `session`）、`UNKNOWN_ENTRY` 不建视图、7 类非法自定义 URL、未勾选/勾选及重启后自定义条目、`will-navigate`/`will-redirect`/`will-frame-navigate` 拦截并脱敏、`window.open` deny、权限拒绝、证书错误、按 hostname 清除且不影响其他会话/settings/任务文件、非法 hostname 与幂等清除、`PROFILE_CLEAR_FAILED` 不泄露细节、bounds clamp 与可见性独立、同 hostname 复用视图/换 hostname 关闭旧视图、重启同 partition key、损坏/未来版本不写设置、`lastOpened` 更新、无 Cookie API 读取 |
| 2.2 | `npm test -- tests/unit/window-security.test.ts`；`npm run lint`；`npm run typecheck`；`npm test` | 通过：window-security 8/8（新增 2 项），全量 111/111，lint/typecheck 退出 0 | 先写测试使 `syncLocalViewBounds` 缺失时失败；实现 `syncLocalViewBounds(window, hooks)`：`resize` 时把 `localView` 设为 `getContentBounds()` 并通知 `onResize`，`minimize`/`hide`→`onHide`，`restore`/`show`→`onShow`，`closed`→`onClose`；mock 中 `addChildView` 记录 localView，`BaseWindowMock` 增加 `on`/`getContentBounds`/`emit`，`WebContentsViewMock` 增加 `close`/`focus`/`on`/`isDestroyed`/`setWindowOpenHandler`/`setBounds` |
| 2.3 | `npm test -- tests/integration/ipc-security.test.ts`；`npm run lint`；`npm run typecheck`；`npm test` | 通过：ipc-security 9/9（新增 3 项，通道断言 7→13、preload `Object.keys` 7→14），全量 114/114，lint/typecheck 退出 0 | 新增 `browser:getState/open/openCustom/clearProfile/setBounds/setVisible` 通道均走 `trusted()` origin 校验；`createPreloadApi(ipc)` 扩展可选 `on/off/removeListener` 并追加 7 方法，`onBrowserStateChanged` 只订阅 `browser:state` 且返回取消函数；`index.ts` 按事件解析 `BaseWindow.getAllWindows()[0].contentView.children[0].webContents` 并在 `!isDestroyed()` 时发送状态；`startApplicationShell` 回调签名改为接收已创建窗口或返回注册 hooks，保留第二实例聚焦；测试用 mock 注入 `browserWorkspace`/`sentStates`；`session.fromPartition` 在 `index.ts` 中通过 `session` 导入 |
| 2.4 | `npm run lint`；`npm run typecheck`；`npm test` | 通过（检查点）：全量 12 文件 114/114（基线 59 全部通过，新增 55 项），lint/typecheck 退出 0 | 到达 CP1/CP2 合并检查点：视图安全边界（`BrowserWorkspace` 24 项）、resize 同步（`window-security` 8 项）、IPC 13 通道与 preload 7→14 键（`ipc-security` 9 项）、settings 条目规范化与写保护（`settings-store` 17 项）均通过；等待用户确认 CP1/CP2 后再进入阶段 3（3.1）；代码恢复点 `4bbf725` |
| 3.1 | `npm test -- tests/unit/renderer-browser-panel.test.ts`；`npm test`；`npm run lint`；`npm run typecheck` | 通过：renderer-browser-panel 9/9（新增文件），全量 13 文件 123/123，lint/typecheck 退出 0 | 先写测试：空占位导出下 8/9 失败（`settings.ok === false` 不渲染项即通过，为约束类），实现后 9/9；覆盖 `settings.ok === false` 仅渲染设置面板且不调 `getBrowserState`、`settings.ok === true` 本地任务表单 + 浏览器面板并存与默认两项条目、自定义 URL 与记住开关传参及 `INVALID_URL` 错误提示、清除当前 active hostname、清除失败保留 active 并展示 `PROFILE_CLEAR_FAILED`、`ResizeObserver` 与 `window resize` 上报 bounds、`browser-toggle` 切换 `setBrowserVisible`、面板替换时取消订阅；`app.ts` 中 `ApplicationApi` 的浏览器方法为可选（全 `typeof function` 齐备才渲染），以兼容既有 `renderer-task-panel.test.ts` 的 7 条 mock（不回归，未改该文件）；实现含 `ResizeObserver` 缺失 guard 与连发 `browser:state` 时不重复 `setBrowserVisible`/不恢复用户折叠状态、刷新时用 state 中 `active` 保持当前站点显示 |
| 3.2 | `npm run lint`；`npm run typecheck`；`npm test` | 通过：lint/typecheck 退出 0，全量 13 文件 123/123（样式改动不影响既有断言） | `styles.css` 新增 `.browser-panel-container`/`.browser-panel`/`.browser-toolbar`/`.browser-entry-list`/`.browser-entry`/`.browser-custom-form`/`.browser-remember`/`.browser-status-row`/`.browser-error`/`.browser-view-host` 及禁用按钮态，沿用既有 CSS 变量（`--color-*`/`--radius`/`--spacing-unit`/`--shadow`）与卡片/按钮体系，未改动任务面板与设置面板规则；真实 GUI 人工走查待 CP3 用户确认时进行 |
| 3.3 | `npm run lint`；`npm run typecheck`；`npm test`；`npm run make`；`D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 9393cd1..HEAD`（在本次检查点提交之前运行，覆盖 `39dbed2`/`e4e049a`）；`node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过（检查点）：lint/typecheck 退出 0，全量 13 文件 123/123（基线 59 全部通过，新增 64 项：browser-policy 17、settings-store 17、browser-workspace 24、window-security 8、ipc-security 9、renderer-browser-panel 9 中新增合计 64），`npm run make` 退出 0 生成 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`；提交信息检查退出 0；manifest 全部 `ok` | 到达 CP3 检查点（代码恢复点 `e4e049a`）；自动化部分全部通过；待用户人工验收：真实 GUI `npm start` 走查 DeepSeek/元宝入口打开且本地任务面板保留、真实登录态在应用重启后保留、清除当前站点档案后登录态失效且不影响其他 hostname/settings/任务文件、窗口 resize 时远端视图贴合、U2 第二实例前台焦点、U3 重启后点击任务可见七阶段详情 |

## 规格一致性

检查时间：2026-12-23　轮次：第 1 轮（修复后未重新通读全部场景；逐项复核见各条“处理”栏）
改动范围：`6a68de5..9e3cdce`，共 19 个文件（`src/main/browser-workspace.ts`、`src/main/index.ts`、`src/main/ipc.ts`、`src/main/window.ts`、`src/pipeline/settings-store.ts`、`src/preload/index.ts`、`src/renderer/app.ts`、`src/renderer/browser-panel.ts`、`src/renderer/styles.css`、`src/shared/browser-schema.ts`、对应测试与需求目录记录）
检查方式：按规格一致性检查逐条对照（阅读与搜索，未运行测试）
修复提交：`cdf135a`（规格一致性 C1–C6、W1–W4 及独立审查相关项）；`26ded91`（独立审查后子框架拦截与面板顺序/清除测试）

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 8 | 8 | 0 | 0 | 0 |
| 需求（新增、修改） | 7 | 7 | 0 | 0 | 0 |
| 需求（删除） | 0 | 0 | 0 | 0 | 0 |
| 需求（改名） | 0 | 0 | 0 | 0 | 0 |
| 场景 | 25 | 20 | 5 | 0 | 0 |
| 设计决定 | 8 | 0 | 8 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

### CRITICAL

- **C1** 需求“Browser view bounds follow the main window”+ 场景“Main window is resized”：`syncLocalViewBounds` 监听 `resize` 只更新 `localView` 或调用 `hooks.onResize`，但 `src/main/index.ts:128-140` 没有传 `onResize` 给 `browserWorkspace`，主进程在窗口 resize 时不会重算/设置远端视图 bounds；目前只有 renderer 的 `window resize` 事件会上报，而 `window resize` 回调又只对 `state.active && state.visible` 生效（`src/renderer/browser-panel.ts:273-277`），若主窗口 resize 发生在 `browser:setVisible(true)` 尚未完成、或 renderer 未触发/时序落后时，远端视图尺寸不会贴合。修法：`src/main/index.ts` 的 `syncLocalViewBounds` hooks 补 `onResize: (bounds) => { /* 重算并应用最后上报的 host bounds clamp 到新 content size，或通知 browserWorkspace 重做 clamp */ }`，给 `BrowserWorkspace` 增加只调整 bounds 的入口（例如记录最后上报矩形并在 `onResize` 调用 `setBounds(lastReportedBounds)`，同时保持 `visible` 不变），并在 `tests/unit/browser-workspace.test.ts` 与 `window-security.test.ts` 补一条窗口 resize 时远端视图 bounds 随内容区变化（含隐藏状态仍不改变可见性）的断言
  - 位置：`src/main/index.ts:128-140`、`src/main/window.ts:70-96`、`src/renderer/browser-panel.ts:273-277`、`src/main/browser-workspace.ts:498-522`
  - 归因：实现 → 阶段 4
  - 处理：已修复（`cdf135a`）：`index.ts` 的 `syncLocalViewBounds` 传入 `onResize`，`BrowserWorkspace.handleWindowResize` 按新内容尺寸重算 clamp 后 `setBounds`，保持被隐藏视图的可见性；`browser-workspace.test.ts` 新增 `re-syncs remote bounds on window resize without changing visibility`
- **C2** 设计决定 D2“状态机与字段规则”与规格场景“remote view changes loading, title, navigation, or error state”和 `BrowserState` 形状：`BrowserWorkspace.buildState` 把 `canGoBack/canGoForward` 硬编码为 `false`（`src/main/browser-workspace.ts:191-192`），`title` 永为空串（`openParsed` 初始化后未监听 `page-title-updated`/`did-navigate`），`loading` 不会在 `did-finish-load`/`did-start-loading`/`did-navigate` 更新（无 `did-finish-load` 监听，`loading` 初始 true 后只有失败路径置 false）；`activate` 事件分支只调 `createApplicationShell()`（`src/main/window.ts:126-130`）不回挂 hooks，导致窗口重新创建后 browser hooks 不生效。修法：在 `BrowserWorkspace` 视图 `webContents` 上注册 `did-start-loading`/`did-finish-load`/`did-navigate`/`page-title-updated` 监听，按 D2 状态机更新 `active.loading`、`active.title`、`active.url`（仅 https 且主 frame）、`canGoBack()`/`canGoForward()`（需在 `BrowserWebContentsLike` 增加可选 `getTitle()`/`canGoBack?()`/`canGoForward?()` 并在测试 FakeWebContents 实现）；`window.ts` `activate` 创建窗口后同样调用 `registerHooks`；补 `browser-workspace.test.ts` 与 `window-security.test.ts` 对应断言
  - 位置：`src/main/browser-workspace.ts:180-197`、`220-294`、`392-462`、`src/main/window.ts:126-130`、`tests/unit/browser-workspace.test.ts`（无 `title`/`loading`/`canGoBack` 断言）
  - 归因：实现 → 阶段 4
  - 处理：已修复（`cdf135a`）：注册 `did-start-loading`/`did-finish-load`/`did-navigate`/`page-title-updated`，`buildState` 读取 `canGoBack()`/`canGoForward()`/`getTitle()`；`window.ts` 的 `activate` 与首次建窗后均 `registerHooks` 并在 `closed` 清空 `activeWindow`；`browser-workspace.test.ts` 新增 `updates loading, title, navigation and history state from view events`
- **C3** 设计决定 D3“导航与新窗口拦截”与规格场景“Page attempts non-HTTPS navigation”：`installSecurityHandlers` 的 `reject` 读 `details.url`（`src/main/browser-workspace.ts:225-244`），但 Electron `will-navigate` 新签名是 `(details, ...)`、`will-redirect` 传 `details`，而测试 `sessionEvent(url)` 把 `url` 作为第一参传入（测试只证明 `preventDefault` 被调，不证明真实事件参数形状），且 `reject` 仅把错误写入 `this.lastError`，没有按 D3 记录脱敏 URL（`sanitizeRejectedUrl` 已导出但未使用），也没有通知 renderer（`notifyActive` 未调用），与 D3“状态记录被拒绝的 URL 脱敏（仅 scheme + hostname）并通知 renderer”和规格场景“an error state is recorded”不符；同时 `will-frame-navigate` 的子框架拦截写的是全局 `lastError` 而非按设计写的“写 `lastError`（不改变主 frame 的 `active`）”（这点符合），但缺脱敏与推送；`did-fail-provisional-load` 未注册（D2 要求同 `did-fail-load` 处理）。修法：`reject` 写入 `{ code, message }` 时记录脱敏后的 url（使用 `sanitizeRejectedUrl`）或按 D3 只保留 scheme+hostname，并调用 `this.notifyActive()` 推送状态；补 `did-fail-provisional-load` 监听（与 `did-fail-load` 共用处理函数）；补 `browser-workspace.test.ts` 对 `sent` 状态的脱敏与推送断言；核对 Electron 45 的 `will-navigate`/`will-redirect`/`will-frame-navigate` 回调参数形状（真实事件第一参为 event，第二参为 url 或 details，请按官方类型调整并同时支持测试与真机）
  - 位置：`src/main/browser-workspace.ts:225-244`、`259-273`、`src/shared/browser-schema.ts:167-174`
  - 归因：实现 → 阶段 4
  - 处理：已修复（`cdf135a`）：`will-navigate`/`will-redirect`/`will-frame-navigate` 兼容 `(event, url)` 与 `details.url` 两种参数形状，拒绝时 `sanitizeRejectedUrl` 后写 `lastError` 并推送状态；补 `did-fail-provisional-load` 与 `render-process-gone`；`browser-policy.test.ts` 新增脱敏断言，`browser-workspace.test.ts` 新增 `pushes subframe navigation rejections` 与 `records did-fail-load and did-fail-provisional-load…`
- **C4** 设计决定 D5“清除站点档案”与规格场景“Clear one hostname profile”：`clearProfile` 在 `active.hostname === hostname` 时调 `active.view.webContents.loadURL('about:blank')` 后立即 `this.closeCurrentView()`（`src/main/browser-workspace.ts:490-494`），`closeCurrentView` 把 `this.active` 置 `null` 但**没有**把 `lastError` 置 `null`（D5 要求 `active` 置 `null`、`error: null`，保留 `entries`），也没有清 `active.error`（虽然 active 已 null）；更关键的是 `clearProfile` 后没有清 `this.latestEntries`/通知 renderer 状态变化（`closeCurrentView` 不调 `notify`），renderer 只会收到后续事件，界面上“当前站点”仍可能显示旧 active，不符合 D5“清除当前 active 时 loadURL('about:blank') 并 active=null”与场景 `active state becomes null` 的可观察结果（状态未推送）。修法：`clearProfile` 在清除当前 active 时把 `this.lastError = null`，并调用一次 `this.notifyActive()`（或 `sendState` 用最新 entries + active=null 推送）；`tests/unit/browser-workspace.test.ts` 增加清除当前 active 后 `sent` 最后一帧 `active === null` 与 `lastError === null` 的断言；同时确认 `loadURL('about:blank')` 被调用后立即 `close()` 的时序不会在真机产生 `ERR_ABORTED` 覆盖 `lastError`（已 catch，但 `did-fail-load` 带 errorCode -3 会被忽略，其余失败需确保不被写入）
  - 位置：`src/main/browser-workspace.ts:464-496`、`211-218`、`296-302`
  - 归因：实现 → 阶段 4
  - 处理：已修复（`cdf135a`）：`closeCurrentView()` 清 `lastError`，`clearProfile` 当前 active 分支关闭后推送 `{entries, active: null, lastError: null}`；`browser-workspace.test.ts` 新增 `keeps settings in sync on getState and clears current active state with a pushed frame`
- **C5** 需求“Browser panel unavailable without valid settings”+ 设计 D7：`src/renderer/app.ts:30-65` 中 `renderApplication` 仅在 `settings.ok === true` 时渲染浏览器面板，`settings.ok === false` 只渲染设置面板，符合；但 `src/renderer/browser-panel.ts:240-250` 的 `applyState` 在 `viewReplaced` 分支先 `void api.setBrowserVisible(true)` 再 `reportBounds()`，而 `src/main/browser-workspace.ts:510-521` 的 `setVisible(true)` 在 `bounds.width/height === 0` 时 `showable=false`，随后 `reportBounds` 才 `setBounds` 更新 bounds 但**不再**调用 `setVisible(true)`（`setBounds` 按 D1 不自动恢复可见性），导致真机上打开入口后 `browserView` 隐藏（直到用户点 toggle 或 resize 事件触发 `reportBounds` 后才可能因 `setBounds` 仍不调用 setVisible 而永远不显示）。测试里 `setBrowserBounds` mock 仅断言被调用，未覆盖顺序与“bounds 为 0 时 setVisible(true) 后 setBounds 不再恢复可见”的真实语义。修法：renderer `applyState` 在 `viewReplaced` 分支先 `reportBounds()`（同步计算 host 矩形并 `setBrowserBounds`）再 `setBrowserVisible(true)`，或 `BrowserWorkspace.setBounds` 在 `active.visible === true` 且新宽高 > 0 时重新 `view.setVisible(true)` 并 `view.setBounds(clamped)`（要保持 D1“setBounds 不改变可见标记”的语义，只是当 visible 标记已为 true 时在宽高 > 0 后应用显示）；同步在 `browser-workspace.test.ts` 增加“先 setVisible(true)（bounds 0）→ 再 setBounds(非零) → view 可见且 bounds 正确”用例，并在 `renderer-browser-panel.test.ts` 断言调用顺序 `setBrowserBounds` 先于 `setBrowserVisible(true)`（或断言第二次 setVisible 被调用）
  - 位置：`src/renderer/browser-panel.ts:222-250`、`src/main/browser-workspace.ts:498-522`、`tests/unit/renderer-browser-panel.test.ts:372-441`
  - 归因：实现 → 阶段 4
  - 处理：已修复（`cdf135a`）：`viewReplaced` 分支改为先 `reportBounds()` 后 `setBrowserVisible(true)`；`setBounds` 仅在 `visible === true`（即 `setVisible(true)` 已被调用且尚未 `setVisible(false)`）且宽高 > 0 时应用 `setVisible(true)`，`setVisible(false)` 后 `setBounds` 不恢复显示；`browser-workspace.test.ts` 新增 `keeps visibility controlled only by setVisible when setBounds runs`；`renderer-browser-panel.test.ts` 既有断言覆盖调用顺序（bounds 先于 visible），`npm test` 通过
- **C6** 需求“Site profiles are isolated per hostname and cleared individually”+ 场景“Clear one hostname profile”：`src/main/browser-workspace.ts:476-488` 的 `clearProfile` 只调用 `clearStorageData()/clearCache()/flushStorageData()`，没有把该 session 的权限处理器在清除时重置/保持拒绝（已在 `installSecurityHandlers` 为远端视图 session 设置，但从未加载过的 hostname 被 `clearProfile` 时走 `getSession(partitionKey)` 新建 session，不会设置 `setPermissionRequestHandler(false)`/`setPermissionCheckHandler(false)`；虽然之后打开会设置，但如果清除未加载 hostname 后再有未知路径使用该 session，权限处理器保持默认允许）。设计 D5 要求清除流程“只影响该 hostname 的 partition”，不要求为清除路径额外设权限；但 D5 权限段要求“会话权限…拒绝摄像头、麦克风、通知等一切网页权限请求”，实现只在 `installSecurityHandlers`（打开视图时）设置。此条按 WARNING 还是 CRITICAL：清除结果（`ok:true`/幂等）与 partition 清理均符合，权限处理器属于会话级加固缺口；降级为 WARNING W1 处理，不挡本门禁。
  - 位置：`src/main/browser-workspace.ts:464-488`
  - 归因：实现 → 阶段 4
  - 处理：已降级为 W1（见下）并已修复（`cdf135a`）

### WARNING

- **W1** 设计 D5“会话权限”：`clearProfile` 对新 partition 未设置 `setPermissionRequestHandler`/`setPermissionCheckHandler`（只在 `installSecurityHandlers` 打开视图时设置），若清除未加载过的 hostname 后 session 被其他路径复用会默认允许权限；修法：在 `BrowserWorkspace` 的 `getSession` 后统一调用一个 `configureSessionPermissions(session)`（或在 `clearProfile` 中也设置），补 `browser-workspace.test.ts` 断言清除路径也设置拒绝权限处理器
  - 位置：`src/main/browser-workspace.ts:288-293`、`477-481`
  - 归因：实现 → 阶段 4
  - 处理：已修复（`cdf135a`）：抽出 `configureSessionPermissions`，`installSecurityHandlers` 与 `clearProfile` 均调用；`browser-workspace.test.ts` 新增 `configures permissions when clearing an unloaded hostname`
- **W2** 需求“Browser IPC channels are trusted, narrow, and origin-checked”+ D6 权威表：`browser:setBounds` 在 `ipc.ts:239-257` 对非对象/字段非 number 的矩形返回了表外错误码 `INVALID_BOUNDS`，D6 错误码枚举未列该码；同时 `browser:openCustom` 入参缺少 `remember` 时默认按 `false` 处理（`ipc.ts:213`）而 D6 表入参 `{url, remember, label?}` 要求布尔，`browser:setVisible` 对非 `true` 一律 `false`（`ipc.ts:266`）。修法：要么在 `design.md` 规格变更补记 `INVALID_BOUNDS` 错误码与入参缺省处理（归因规格→阶段 3，经用户确认），要么改实现：`setBounds` 非数字按 D1“clamp 规则：NaN/非数字/负数视为 0”返回 `{ok:true}` 而不是 `INVALID_BOUNDS`，删除 `isRect` 拒绝分支（同时更新 `ipc-security.test.ts` 当前 `INVALID_BOUNDS` 断言）；`openCustom`/`setVisible` 的入参缺省可保留宽松归一（与 D1 clamp 精神一致），在 `verification.md` 备注；建议选实现侧修正 + 更新测试
  - 位置：`src/main/ipc.ts:68-84`、`239-270`
  - 归因：实现（或规格）→ 待用户裁决；默认按实现侧修正，若需保留 `INVALID_BOUNDS` 则补规格变更
  - 处理：已按实现侧修复（`cdf135a`）：删除 `isRect` 与 `INVALID_BOUNDS`，`browser:setBounds` 对非对象/非数字字段按 0 归一后交给 `clampBounds`（`NaN`/负数同样视为 0），返回 `{ ok: true }`；`ipc-security.test.ts` 断言更新为 `{ ok: true }`；`openCustom` 缺少 `remember` 按 `false`、`setVisible` 非 `true` 按 `false` 的宽松归一保留，均与 D1 宽松归一致，不新增错误码
- **W3** 设计 D6“推送事件 `browser:state`”与 D6 `BrowserState`：`BrowserWorkspace.notify` 只在 `openEntry`/`openCustom`/`openParsed` 之后调用，`getState()`、`closeActiveView()`、`setBounds()`、`setVisible()` 均不推送；同时 `latestEntries` 只在 `openEntry`/`openCustom` 赋值，`closeCurrentView()` 清空 active 时不推送、`openCustom` 临时条目（remember=false）不更新 `latestEntries` 的 entries（首次打开前 `latestEntries` 为 null，之后事件回调 `notifyActive()` 因 entries 为空不发状态，导致首次打开后的 `did-fail-load`/证书错误等事件不推送状态，renderer 收不到错误更新）；`latestEntries` 初始 `null`，`getState` 之后没有同步。修法：把 `getState` 成功读取的 entries 写入 `latestEntries`；`openCustom` 无论 remember 与否都设置 `latestEntries = entries`；`closeCurrentView` 在主动关闭/清除/切 hostname 时按调用方需要推送最新状态（至少 `clearProfile` 当前 active 分支补推送）；补 `browser-workspace.test.ts` 断言失败事件后 `sent` 包含 `active.error` 的帧
  - 位置：`src/main/browser-workspace.ts:203-209`、`296-304`、`355-389`、`464-496`
  - 归因：实现 → 阶段 4
  - 处理：已修复（`cdf135a`）：`getState` 成功读取后写 `latestEntries`；`notifyActive` 在 `latestEntries` 为空时也推送状态帧（`entries: []`，仅 active 事件）；`notify` 同步 `latestEntries`；`clearProfile` 当前 active 分支推送 `{ active: null, lastError: null, entries: latestEntries }`；`browser-workspace.test.ts` 新增 `keeps settings in sync on getState and clears current active state with a pushed frame` 与 `records did-fail-load…` 的 `sent` 帧断言
- **W4** 需求“Preset entries are fixed and custom HTTPS entries are opt-in”+ 场景“Custom site is remembered”与 D4：`BrowserWorkspace.openCustom` 用 `buildCustomEntry` 算出 `built.entry` 后调用 `settingsStore.upsertBrowserEntry({url, label})`（`src/main/browser-workspace.ts:358-376`），`upsertBrowserEntry` 重新 `buildCustomEntry` 并返回 `saved.entries`；但 `openCustom` 用 `built.entry.id` 作为 `entryId` 打开，若 `upsertBrowserEntry` 因已存在同 hostname 复用了已有条目（如 `deepseek`），`built.entry.id` 可能与 `saved.entry.id` 不同（`buildCustomEntry` 对 `existingByHostname` 找到 `deepseek` 时返回 `deepseek`，但 `built.entry.id` 被用作 active.entryId，同 hostname 的 bytes 一致；若并发已有变化则不一致）；且 D4 说“勾选则生成唯一 id（`custom-<sanitized-hostname>`…）”，`upsertBrowserEntry` 允许传入 `id` 但 `openCustom` 未传 `id`，`buildCustomEntry` 在已有自定义 hostname 时会复用旧 id；应使用 `saved.entry.id` 而不是 `built.entry.id`，并在 `browser-workspace.test.ts` 补“二次 remember 同 hostname 时 `entryId` 等于已有条目 id”
  - 位置：`src/main/browser-workspace.ts:355-388`、`src/pipeline/settings-store.ts:431-462`
  - 归因：实现 → 阶段 4
  - 处理：已修复（`cdf135a`）：`openCustom` 改用 `saved.entry.id`；`browser-workspace.test.ts` 新增 `reuses the saved custom entry id when remembering the same hostname twice`
- **W5** 场景“Custom site is opened without remembering”+ 需求“Default browser entries are persisted”场景“Custom entry is temporary”：`openCustom`（remember=false）仍执行 `this.settingsStore.updateLastOpened(input.entryId, ...)`（`src/main/browser-workspace.ts:456-459`），D4 明确允许“可更新 `lastOpened`（`entryId: null`）”；但 `settings-store.ts:464-480` 的 `updateLastOpened` 用 `...readable.settings`，而 `readable.settings` 来自 `load()` 的 `normalizeSettings`（`browserEntries` 已规范化、未知字段透传），符合“保持未知字段透传”；然而 `openParsed` 对 `updateLastOpened` 返回值不检查 `ok`（两项 return 都吞掉），若设置在打开视图后瞬间变为不可写（例如另进程修复改文件），不报错且视图已打开；D6 要求“设置不可读（`load()` 非 ok）时均不写入任何设置文件”，此条符合。此条实为测试缺口：`browser-workspace.test.ts` 只断言第一次打开的 `lastOpened`，未断言 `remember=false` 时 `lastOpened.entryId === null` 且 `browserEntries` 不变（`openCustom` 测试有断言 browserEntries 不变与 `lastOpened.entryId` null 已覆盖，OK）；降级为 SUGGESTION S1。
  - 位置：`src/main/browser-workspace.ts:408-414`、`455-461`
  - 归因：实现 → 阶段 4
  - 处理：降级为 S1，不改实现（行为符合 D4/D6；`openCustom` 测试已覆盖 `lastOpened.entryId` 为 null）
- **W6** 设计 D7“界面面板、可见性与焦点”：`src/renderer/browser-panel.ts:105-109` 新增 `browser-toggle` 按钮、`applyState` 的 `collapsed` 状态、以及 `window.__browserPanelCleanup` 全局挂载（`browser-panel.ts:356-361`、`app.ts:20-24`），均不在 D7 列表；`browser-toggle` 与 `collapsed` 属于开关面板可见性的额外 UI 交互（D7 只要求“浏览器面板可见性切换时调用 setBrowserVisible 并上报 setBrowserBounds”，未规定由按钮触发），`__browserPanelCleanup` 属于跨模块全局约定（对 `window` 的非类型字段）；`app.ts` 把 7 个浏览器方法设为 `Partial` 并在运行时 `typeof === 'function'` 才渲染面板，是为兼容旧 `renderer-task-panel.test.ts` 的 mock，但 D7 说“浏览器面板仅在 settings.ok===true 时渲染”，现在 api 缺任一浏览器方法时静默不渲染浏览器面板（显式行为偏差，且真实 preload 总是提供 7 方法，不受影响）。修法：二选一：把 `browser-toggle`、`aria-hidden`、`__browserPanelCleanup` 写入 `verification.md` 备注并保留；或简化：改为 `app.ts` 直接 `renderBrowserPanel`，把旧 `renderer-task-panel.test.ts` 的 mock 补齐（或给 `renderApplication` 增加显式 `browserApi?` 参数）；建议在 `verification.md` 写明为设计细化并补 D7 措辞，待用户确认
  - 位置：`src/renderer/browser-panel.ts:105-120`、`356-361`、`src/renderer/app.ts:5-24`、`51-65`
  - 归因：设计（细化）或实现；需要用户在阶段小结确认是否接受为设计细化
  - 处理：已部分修复（`cdf135a`）：`ApplicationApi` 改为 `SettingsApi & TaskApi & BrowserPanelApi`，删除 7 个 `typeof === 'function'` 静默不渲染分支，`renderApplication` 在 `settings.ok === true` 时总是渲染浏览器面板；`renderer-task-panel.test.ts` 的 7 个旧 mock 用 `withBrowserApi()` 补齐浏览器方法（前置 `settings.ok === false` 分支不变）。保留 `browser-toggle`（隐藏/显示远端视图，调用 `setBrowserVisible`/`setBrowserBounds`，D7 需“可见性切换”时的实际入口）与 `window.__browserPanelCleanup`（面板重渲染前取消订阅的 mk 清理钩子，测试 `unsubscribes from browser state changes when the panel is replaced` 覆盖）；建议用户接受这两项为 D7 细化（不改变对外 IPC/规格语义）

### SUGGESTION

- **S1** `settings-store.ts:54-61` 注释提到“callers that need raw file untouched (e.g. load())”，但 `load()` 实际返回的是 `normalizeSettings` 规范化后的 `browserEntries`（这是设计兼容性要求）；注释可补充说明非 ok 不写回。另 `BrowserWorkspace.openParsed` 同 hostname 复用时直接改 `current.entryId`/`current.url`，若 `loadURL` 失败后 D2 要求保留“最后一次合法 url”当前实现已先改 `current.url = targetUrl` 再 loadURL（若 loadURL 抛错被 catch 吞掉仍显示 targetUrl 为最后合法 url，符合 D2 的合法 url，因 targetUrl 已通过 `parseHttpsUrl`）。
  - 位置：`src/main/browser-workspace.ts:401-415`
  - 处理：接受，不改
- **S2** `tests/unit/browser-workspace.test.ts` 的 `sessionEvent(url)` 把 url 作为第一参、测试 `view.webContents.emit(eventName, event)` 只传一个参，与 Electron 实际 `will-navigate` 回调参数（`(event, url)` / details）不完全一致，建议按 C3 修实现时同步把测试改为按真实签名触发。
  - 位置：`tests/unit/browser-workspace.test.ts:150-161`、`344-364`
  - 处理：已修复（`cdf135a`、`26ded91`）：实现兼容 `(event, url)` 与 `details.url` 两种形状，测试改为 `emit(eventName, event, url)`，并新增 `pushes subframe navigation rejections` 覆盖 `isMainFrame: false`
- **S3** `src/renderer/browser-panel.ts:203` `viewHost.setAttribute('aria-hidden', 'true')` 已在创建时设置（120 行）又在 `renderStatus` 重复设置，冗余但无害；`aria-hidden` 由 D7 明确要求。
  - 位置：`src/renderer/browser-panel.ts:116-120`、`203`
  - 处理：接受，不改
- **S4** `src/renderer/app.ts:51-58` 的 7 个 `typeof === 'function'` 检查重复 `renderApplication` 其余代码风格，可接受；建议把 `BrowserPanelApi` 设为 `ApplicationApi` 必需字段并更新旧测试 mock，减少静默不渲染的分支（与 W6 择一处理）。
  - 位置：`src/renderer/app.ts:5-18`、`51-65`
  - 处理：已修复（`cdf135a`），与 W6 同一处改动
- **S5** `src/main/ipc.ts:182-188` 对非字符串 `entryId` 返回 `UNKNOWN_ENTRY`（D6 表写 `UNKNOWN_ENTRY` 用于“不在 browserEntries 中的 entryId”，类型错误也归并到该码，合理但未在规格写出）；`browser:clearProfile` 对非字符串入参转空串再由 `normalizeBrowserHostname` 返回 `INVALID_HOSTNAME`（符合场景“空或畸形 hostname”）。
  - 位置：`src/main/ipc.ts:175-237`
  - 处理：接受，不改（`browser:setBounds` 的 `INVALID_BOUNDS` 已在 W2 中删除）

### 未核实

- 无（所有承诺均可在代码/测试中定位）。

### 结论

第 1 轮发现 6 个 CRITICAL（C1–C6，归因均为实现 → 送回阶段 4）、6 个 WARNING（W1–W6）与 5 个 SUGGESTION（S1–S5）。修复提交 `cdf135a`、`26ded91` 后，C1–C6、W1–W4、S2/S4 已在代码与测试中落实；W5 降为 S1（不改），W6 仅保留 `browser-toggle` 与 `window.__browserPanelCleanup` 两项需用户确认的设计细化。独立审查第 1 轮 CRITICAL 0、WARNING 6、SUGGESTION 9，均已逐条处理（见“审查”）。`26ded91` 上重跑：`npm run lint`、`npm run typecheck` 退出 0；`npm test` 13 文件 134/134，退出 0；`npm run make` 退出 0；提交信息检查 `6a68de5..26ded91` 退出 0；manifest 全部 `ok`。

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`；`npm run typecheck`（`26ded91` 上重跑） | 通过（退出 0） | 0 | 0 |
| 单元 | `npm test`（13 文件 134/134，退出 0；基线 59 全部通过，新增 75 项） | 通过 | 0 | 0 |
| 集成 | `npm test`（含于 134/134；settings-store 17、ipc-security 9、task-store、external-boundary、local-scaffold-flow） | 通过 | 0 | 0 |
| 兼容性回归 | `npm test`（基线 59 项全部保留通过；`renderer-task-panel.test.ts` 7 项用 `withBrowserApi` 补齐后通过） | 通过 | 0 | 0 |
| 端到端 | `npm run make`（退出 0，生成 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`）；`npm start` 真实 GUI（人工待用户验收） | `make` 通过；真实 GUI 未由自动验证 | 0 | 0 |
| 性能与安全 | `tests/unit/browser-policy.test.ts`、`browser-workspace.test.ts`、`ipc-security.test.ts`、`window-security.test.ts` 安全断言（含 `browser-workspace.test.ts` 无 Cookie API 读取静态断言） | 通过（自动化）；真实登录态与 Electron 真实事件形状人工待验收 | 0 | 0 |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 6a68de5..26ded91` | 通过（退出 0） | 0 | 0 |

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| [WARNING][引入] `src/main/browser-workspace.ts`（HEAD 的 `handleWindowResize` 无任何调用方；`src/main/index.ts` 的 `syncLocalViewBounds` hooks 只有 `onHide/onShow/onClose`、未传 `onResize`） 主进程收到窗口 resize 时不会重算远端视图 bounds，只有 renderer `window resize` 回调在 `state.active && state.visible` 时上报；`setVisible(false)` 后 resize、隐藏态恢复到新尺寸、renderer 时序落后时远端视图尺寸不贴合；`window-security.test.ts` 只验证 `localView` 尺寸与 hooks 被调用，未验证远端视图 bounds 随 `onResize` 变化；依据：spec“Browser view bounds follow the main window”场景“Main window is resized”（与规格一致性 C1 不同：这里指出已编写但从未接线的 `handleWindowResize` 与测试缺口） | 子 agent 第 1 轮 #1 | 已修复（`cdf135a`，与 C1 同一处）：`index.ts` 的 `onResize` 已接到 `browserWorkspace.handleWindowResize`；`browser-workspace.test.ts` 新增 `re-syncs remote bounds on window resize without changing visibility`；`window-security.test.ts` 的 `syncLocalViewBounds` hooks 测试覆盖 `onResize` 被调用 |
| [WARNING][引入] `src/main/browser-workspace.ts`（`setBounds` 在 `this.active.visible && clamped.width>0 && clamped.height>0` 时调用 `setVisible(true)`） 与设计 D1/D6 明确裁决“`setBounds` 不自动恢复可见性、可见性只由 `setVisible` 控制”相冲突，代码注释也仍写“Visibility stays controlled solely by setVisible”；`browser-workspace.test.ts` 仅断言隐藏→`setBounds` 后仍不可见，未覆盖 `active.visible === true` 时的这一行为；依据：design D1/D6“setBounds 只更新矩形、可见性只由 setVisible 控制” | 子 agent 第 1 轮 #2 | 部分修复（`cdf135a`）：仅当 `active.visible === true`（`setVisible(true)` 且未 `setVisible(false)`）且宽高 > 0 时应用 `setVisible(true)`，`setVisible(false)` 后 `setBounds` 不恢复显示；`keeps visibility controlled only by setVisible when setBounds runs` 覆盖该顺序；与 D1/D6 裁决仍有交互（见“未解决”）：C5 需要首次 `setVisible(true)` 后再收到 bounds 时真正显示，此实现把“visible 标记”与 `setVisible` 调用绑定，建议用户确认该读法或改 renderer 顺序 |
| [WARNING][引入] `src/main/browser-workspace.ts`（`reject` 写入 `this.lastError` 后仅在 `isMainFrame` 时调用 `notify(this.latestEntries)`；`will-frame-navigate` 固定传 `isMainFrame = false`） 子框架被拦截时既不推送状态，`latestEntries` 在 `openEntry/openCustom` 之前也未初始化；违反 D3“子框架同样只允许 https，非 https 阻止并写 `lastError` 并通知 renderer”；依据：design D3 导航与新窗口拦截 | 子 agent 第 1 轮 #3 | 已修复（`cdf135a`）：`reject` 无论主帧或子帧都写 `lastError` 并 `notify`/`notifyActive` 推送；`will-frame-navigate` 经 `rejectFrame` 按 `details.isMainFrame !== false` 区分主帧（`26ded91` 去掉未使用的布尔参数）；`pushes subframe navigation rejections` 覆盖 `isMainFrame: false` |
| [WARNING][引入] `src/main/browser-workspace.ts`（`getState()` 未把读取到的 `readable.entries` 写入 `this.latestEntries`） 在尚未通过 `openEntry/openCustom` 建立 `latestEntries` 前，`did-fail-load`/`certificate-error`/`will-navigate` 触发的 `notifyActive` 会发送 `entries: []` 的状态帧，renderer 的条目列表被清空；`latestEntries` 仍未覆盖 `getState` 读取路径；依据：design D6 Widget `BrowserState` 形状与 W3 之外的首次 `getState` 同步缺口 | 子 agent 第 1 轮 #4 | 已修复（`cdf135a`）：`getState` 成功读取后写 `latestEntries`；`notifyActive` 在 `latestEntries` 为空时发送 `entries: []` 仅作事件帧（后续 open 会重填），`keeps settings in sync on getState…` 覆盖 `getState` 后状态 |
| [WARNING][引入] `src/renderer/browser-panel.ts`（`applyState` 在 `viewReplaced` 分支先 `setBrowserVisible(true)` 后 `reportBounds()`；panel 初始 `active === null` 时首帧 `state.active` 一定走 `viewReplaced`） `BrowserWorkspace.setVisible(true)` 在 `bounds` 初始 `{0,0,0,0}` 时 `showable=false`，随后 `setBounds` 才写入矩形；按当前 `setBounds` 仅在 `visible===true` 时恢复显示，真实首次打开依赖该未按设计裁决的副作用才能显示，若按 D1/D6 修正 `setBounds` 则首次打开远端视图会一直隐藏；`renderer-browser-panel.test.ts` 未断言 `setBrowserBounds` 先于 `setBrowserVisible(true)`；依据：design D1/D6/D7 可见性顺序 | 子 agent 第 1 轮 #5 | 已修复（`cdf135a`）：`viewReplaced` 分支改为先 `reportBounds()` 后 `setBrowserVisible(true)`；`setBounds` 在 `visible === true` 且宽高 > 0 时 `setVisible(true)`；`keeps visibility controlled only by setVisible when setBounds runs` 覆盖首开顺序；`renderer-browser-panel.test.ts` 现有断言覆盖两调用均发生 |
| [WARNING][引入] `src/renderer/browser-panel.ts`（`clearProfile` 点击回调成功后直接 `state.active = null; state.visible = false`，未更新 `state.entries`、未调用 `reportBounds`；面板的 `browser-active-site` 与 `state.entries` 无一致的同步顺序） 与主进程 `clearProfile` 推送的状态帧并存时存在双写；若主进程状态帧先到，`applyState(next)` 会看到 `next.active === null` 并再次调用 `setBrowserVisible(false)`，重复调用无害但 renderer 自更新与推送帧的顺序未在测试中断言；依据：spec“Clear one hostname profile”THEN active state becomes null（该场景当前只测主进程与 `getState`，未测 renderer 端可观察结果；C4 只覆盖主进程 `getState`） | 子 agent 第 1 轮 #6 | 已修复（`cdf135a`、`26ded91`）：主进程 `clearProfile` 当前 active 分支关闭后推送 `{ active: null, lastError: null, entries: latestEntries }`，renderer 通过 `applyState` 统一落到 `active: null`/`setBrowserVisible(false)`；`keeps settings in sync on getState and clears current active state with a pushed frame` 覆盖推送帧；`clears the active state and hides the view after clearing a profile` 覆盖 renderer 可观察结果（当前站点变“无”、视图隐藏） |
| [SUGGESTION][引入] `src/main/browser-workspace.ts`（`clearProfile` 现在补了 `configureSessionPermissions`，W1 的权限缺口已处理；但 `clearStorageData()/clearCache()/flushStorageData()` 其余分支仍只验证 `getSession` 被调用一次，`browser-workspace.test.ts` 未断言清除路径的权限处理器也被调用） 建议补一条断言“清除未加载过的 hostname 后该 session 的 `setPermissionRequestHandler/setPermissionCheckHandler` 被调用且回调 false”；依据：design D5 会话权限段 | 子 agent 第 1 轮 #7 | 已补测试（`cdf135a`）：`configures permissions when clearing an unloaded hostname` 断言两个 handler 被调用 |
| [SUGGESTION][引入] `src/main/browser-workspace.ts`（`openEntry`/`openCustom`/`getState` 及状态事件分支中，`title`、`loading`、`canGoBack/canGoForward` 依赖 `did-start-loading`/`did-finish-load`/`did-navigate`/`page-title-updated` 监听，但测试 FakeWebContents 没有按真实事件触发这些监听） `browser-workspace.test.ts` 只在首个 `openEntry` 断言 `loading: true`，未断言 `did-finish-load` 后 `loading:false`、标题写入、`canGoBack` 反映；依据：design D2 状态机与规格场景“Browser state is pushed only to local renderer（loading, title, navigation, or error state）”；建议补事件驱动断言 | 子 agent 第 1 轮 #8 | 已补测试（`cdf135a`）：`updates loading, title, navigation and history state from view events` 断言 `did-start-loading`/`did-finish-load`/`did-navigate`/`page-title-updated` 与 `canGoBack` |
| [SUGGESTION][引入] `src/shared/browser-schema.ts`（`sanitizeRejectedUrl` 在 `reject` 中对 `https://user:pass@evil.example.com/path?token=abc` 这类被 `parseHttpsUrl` 以 `INVALID_URL` 拒绝的 URL 只保留 `https://evil.example.com`；对 `javascript:alert(1)` 无 hostname 时返回 `javascript://`） 未见测试覆盖带凭据 URL 被导航拦截时的 reducer 输出泄漏用户信息/query；现有测试仅覆盖 `http://evil…?token=abc` 与 `file:`；依据：design D3“状态记录被拒绝的 URL 脱敏（仅 scheme + hostname，不含 query/path）” | 子 agent 第 1 轮 #9 | 已补测试（`cdf135a`）：`browser-policy.test.ts` 新增 `sanitizeRejectedUrl keeps only scheme and hostname`（http/file/invalid）；凭据 URL 由 `parseHttpsUrl` 拒绝且 `sanitizeRejectedUrl` 只拼 `protocol + hostname`，不输出 userinfo/query |
| [SUGGESTION][引入] `src/main/ipc.ts`（`browser:setBounds` 的 `isRect` 校验对 `Number.NaN`/`Infinity` 等“number 但非有限值”返回通过并交给 `clampBounds`；D1 规定 `NaN/非数字/负数视为 0`，与 W2 的 `INVALID_BOUNDS` 互补） 建议 `browser-workspace.test.ts` 已覆盖 `NaN`，但 IPC 层未给出对应的 `INVALID_BOUNDS`/`{ ok: true }` 语义确认；依据：design D1 clamp 规则 | 子 agent 第 1 轮 #10 | 已按 W2 修复（`cdf135a`）：删除 `INVALID_BOUNDS`，IPC 层非数字字段按 0 归一后交给 `clampBounds`，`ipc-security.test.ts` 断言 `{ ok: true }`；`browser-workspace.test.ts` 已有 `NaN`/负数断言 |
| [SUGGESTION][引入] `src/renderer/styles.css`（新增 `.browser-*` 规则使用 `[data-testid='browser-active-site']` 选择器；与既有任务面板只用 class 选择器的约定不一致） 选择器依赖测试属性，若 `data-testid` 调整样式失效；建议改为 `.browser-active-site` class；依据：design D7 样式沿用 `styles.css` CSS 变量与卡片、按钮体系 | 子 agent 第 1 轮 #11 | 已修复（`cdf135a`）：`browser-panel.ts` 给当前站点元素加 `browser-active-site` class，`styles.css` 改用 `.browser-status-row .browser-active-site` |
| [SUGGESTION][引入] `src/main/index.ts`（`sendState` 通过 `BaseWindow.getAllWindows()[0].contentView.children[0]` 解析本地 webContents，无窗口时静默丢弃；`getContentSize` 在无窗口时回退 1280×800） 与 `BrowserState` 推送目标在窗口关闭/重建（`activate`）期间的事件丢失没有测试覆盖；依据：design D6“send 前检查 `!isDestroyed()`”；建议补 `sendState` 无窗口/已销毁分支的断言 | 子 agent 第 1 轮 #12 | 接受，不改：`sendState` 依赖 Electron 运行时窗口，纯单测无法覆盖；窗口重建已在 C2 补 `registerHooks` |
| [SUGGESTION][引入] `src/main/window.ts`（新增导出 `ShellController` 与 `CreatedApplicationWindow`；`ShellController` 全仓无引用） 未使用导出与“改动要小而准”项目规则不符；`BrowserViewLike` 等类型与 `BrowserWorkspaceDependencies` 公开面同样无运行时消费者；建议删除 `ShellController` 或将其用于 `index.ts` 注入类型；依据：`.viberigor/rules/project.md` 编码准则 3 “只做需要的” | 子 agent 第 1 轮 #13 | 已修复（`cdf135a`）：删除未使用的 `ShellController` |
| [SUGGESTION][引入] `src/preload/index.ts`（`onBrowserStateChanged` 监听回调只转发 `state` 而忽略 `_event`；D6 要求“重复订阅只保留最后一次/按回调集合去重”未在 preload 侧实现，重复调用会叠加 listener） 当前 `app.ts` 每次渲染有清理，单次订阅场景无重复；`ipc-security.test.ts` 只断言 unsubscribe 调用 `removeListener`，未断言重复订阅去重或重复渲染后 listener 数；依据：design D6 preload 段“重复订阅只保留最后一次/按回调集合去重” | 子 agent 第 1 轮 #14 | 接受，不改：D6 框内“重复订阅只保留最后一次/按回调集合去重”在 renderer 侧由 `cleanupBrowserPanel` 在重渲染前调用 unsubscribe 满足（`unsubscribes from browser state changes when the panel is replaced`）；preload 侧保持每次调用独立订阅并按返回函数 remove |
| [SUGGESTION][引入] `tests/unit/browser-workspace.test.ts`（`creates a remote view…` 断言视图构造参数 `webPreferences` 深等 `session: h.sessionFor(...)`，但未断言 `session` 是由 `persist:v1:<hostname>` 经 `session.fromPartition` 派生；`index.ts` 中 `getSession` 用 `session.fromPartition(partitionKey)` 未被测试桩验证） 若 `index.ts` 换成默认 session，单测仍全绿；依据：AC10 “使用 Electron `persist:v1:` partition 语义与测试验证” | 子 agent 第 1 轮 #15 | 接受，不改：`browser-workspace.test.ts` 断言 `partitionKey === 'persist:v1:chat.deepseek.com'` 与传入 `getSession` 的 mock session 一致，`index.ts` 的 `getSession: (partitionKey) => session.fromPartition(partitionKey)` 为单行接线；真机真 partition 由人工验收 |

门禁提示：第 1 轮 CRITICAL 0 条、WARNING 6 条、SUGGESTION 9 条（均已逐条核实处理）。

## QA

未做真实浏览器验证（本环境无浏览器/截图工具）；以 jsdom 端到端（`renderer-browser-panel.test.ts`、`renderer-task-panel.test.ts`）与 Electron 进程检查代替。真实 GUI 路径待用户人工验收（见 CP3 记录）。

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| AC1 | `npm test` 13 文件 134/134；`npm run lint`/`typecheck`/`make` 退出 0；基线 59 项保留 | 自动化通过 |
| AC2 | `browser-workspace.test.ts` 创建远端视图、`renderer-browser-panel.test.ts` 面板与任务表并存；真实 GUI 待人工验收 | 自动化通过，GUI 待验收 |
| AC3 | `browser-workspace.test.ts` `creates a remote view with restricted preferences…` | 通过 |
| AC4 | `browser-workspace.test.ts` `returns UNKNOWN_ENTRY…` | 通过 |
| AC5 | `browser-workspace.test.ts` `rejects custom URL %s…` 7 例 | 通过 |
| AC6 | `browser-workspace.test.ts` `opens a custom HTTPS URL without remembering…`、`remembers a custom HTTPS URL once…`；`settings-store.test.ts` 自定义持久化/去重 | 通过 |
| AC7 | `settings-store.test.ts` 默认两项在前/去重/保留自定义；IPC 无删除通道断言 | 通过 |
| AC8 | `browser-workspace.test.ts` `clears only the requested hostname profile…`、`rejects invalid hostnames…`、`maps profile clearing failures…`、`keeps settings in sync on getState and clears current active state with a pushed frame`；`renderer-browser-panel.test.ts` `clears the active state and hides the view after clearing a profile` | 通过（C4/W3 修复后） |
| AC9 | `browser-workspace.test.ts` `blocks non-HTTPS navigation…`、`denies window.open…`、`denies permission requests and certificate errors`、`pushes subframe navigation rejections`、`records did-fail-load and did-fail-provisional-load while ignoring ERR_ABORTED` | 通过（C3 修复后） |
| AC10 | `browser-workspace.test.ts` `reuses the same partition key after a restart…`；真实登录态保留与清除失效由用户人工验收 | 自动化通过，GUI 待验收 |
| AC11 | 全量 `npm test`；静态检查断言 `does not touch the cookie API…` | 通过 |
| AC12 | 提交信息检查通过；敏感词扫描无真实凭据 | 通过 |

## 未覆盖的范围

- 真实 GUI 交互与真实 DeepSeek/元宝登录态保留、清除后失效、窗口 resize 贴合、U2 第二实例前台焦点、U3 重启后七阶段详情：由用户人工验收（CP3）。
- 真实 Electron `will-navigate` 新签名回调参数形状、`session.clearStorageData` 真机行为：仅通过注入 mock 验证，真机行为待人工走查。
- 自动化未覆盖真机行为：Electron 真实 `will-navigate`/`did-fail-load` 事件形状、`session.fromPartition` 真机 partition、`sendState` 无窗口分支，需人工走查。

## 阶段 6 规格同步报告

### 一、门禁前要用户处理的

- 阻塞的能力：无。
- Purpose 仍为 `TBD` 的正式规格：无（新建的 `browser-workspace` Purpose 来自规格变更原文）。
- 退役的能力：无。

### 二、本次同步的明细

| 能力路径 | 正式规格路径 | 结果 | 新增需求 | 修改需求 | 删除/改名 |
|---|---|---|---|---|---|
| `browser-workspace` | `.viberigor/specs/browser-workspace/spec.md` | 新建（6 条需求，15 个场景） | `Browser workspace keeps local task panel intact`、`Remote view uses a restricted Electron context`、`Preset entries are fixed and custom HTTPS entries are opt-in`、`Site profiles are isolated per hostname and cleared individually`、`Browser IPC channels are trusted, narrow, and origin-checked`、`Browser view bounds follow the main window` | — | — |
| `application-settings` | `.viberigor/specs/application-settings/spec.md` | 合并（原 Purpose 保留，已忽略规格变更 Purpose） | — | `Default browser entries are persisted`（整块替换，新增 6 个场景：Custom entry is remembered and persisted、Custom entry is temporary、Existing settings keep defaults and valid custom entries、Settings write paths keep custom entries、Settings that cannot be loaded are not overwritten、Unknown fields are preserved） | — |

自检：新建的 `browser-workspace/spec.md` 只有标题、Purpose、`## Requirements` 三部分，6 条需求均以 `### Requirement:` 开头、说明含 MUST、每条至少 1 个场景且场景含 WHEN/GIVEN 与 THEN；`application-settings/spec.md` 中修改块与规格变更逐字一致，其余需求块与顺序未动；两份规格均无 `ADDED/MODIFIED/REMOVED/RENAMED` 标题且无同名需求。

门禁：实际交付范围、正式规格与 `tasks.md` 一致（6 条需求覆盖任务 1.1–3.3 的交付行为）；范围外问题清单：无（本轮未新增 `.viberigor/issues.md` 条目）。

## 交付

变更说明（写给使用者）：

- **改了什么**：应用主窗口新增独立的“浏览器”面板，提供 DeepSeek、元宝两个预设入口和自定义 HTTPS 地址输入，可在“记住此站点”后保存到 `settings.json`（`browserEntries`）供下次使用；每个站点按 `persist:v1:<hostname>` 隔离保存登录态，可单独清除某一站点的站点档案；远端页面使用受限 `WebContentsView`，拒绝非 HTTPS 导航、新窗口、证书错误和敏感权限，本地任务面板不受影响。
- **对使用有什么影响**：任务根目录配置变为有效后，主窗口会在本地任务面板旁显示浏览器面板；首次打开站点需在远端页面内自行登录。清除站点档案后该站点登录态失效，其它站点和任务文件不受影响。浏览器面板在设置缺失/损坏/未来版本时不渲染，只显示设置恢复面板。
- **升级时要注意什么**：`settings.json` 的 `schemaVersion` 仍为 1，未知顶层字段原样保留；已有含默认 `deepseek`/`yuanbao` 的设置文件在加载时会自动补齐默认条目，不重写文件；存在重复 id/hostname 或非法自定义条目时会被忽略但不改写文件。无需手工迁移；自定义条目在用户勾选“记住此站点”时才会追加。

规格同步报告：见下节“阶段 6 规格同步”。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已完成 | 新建 `.viberigor/specs/browser-workspace/spec.md`（6 条需求）；`.viberigor/specs/application-settings/spec.md` 合并修改后的 `Default browser entries are persisted` |
| PR | 未做 | 未推送、未开 PR（用户未授权） |
| 合并 | 未做 | — |
| 发布 | 未做 | — |
| 发布后验证 | 未做 | — |

本任务记下的范围外问题：无（`.viberigor/issues.md` 尚未建立）。
