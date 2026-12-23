---
modules: [main, renderer, preload, shared, pipeline]
tags: [electron, webcontentsview, browser, persist-partition, ipc, security, view-bounds, settings]
problem_type: 架构
---

# 经验记录：browser-workspace

## 现象

1. 阶段 5 规格一致性检查发现视图可见性/尺寸控制存在矛盾：`setVisible(true)` 在 bounds 仍为 `{0,0,0,0}` 时不会显示视图，之后 `setBounds` 按 D1/D6“不改变可见性”设计又不能恢复显示，导致首次打开站点可能一直不可见；`setBounds` 曾在可见标记为真时调用 `setVisible(true)`，与“可见性只由 `setVisible` 控制”的裁决字面冲突。
2. 主进程窗口 resize 时远端视图 bounds 不会跟随，因为 `handleWindowResize` 存在但 `syncLocalViewBounds` hooks 未传 `onResize`；renderer 的 `window resize` 回调只在 `active && visible` 时上报。
3. `will-navigate`/`will-redirect`/`will-frame-navigate` 的 Electron 回调签名不一致（`(event, url)` 与 `details.url`），原实现按 `details.url` 读取导致拒绝逻辑在真实事件下失效或只处理主帧；子框架拦截也未推送状态。
4. 规格一致性初稿写了表外错误码 `INVALID_BOUNDS`，与 D1“非法 bounds 按 0 归一”冲突。

## 根因

1. 视图几何与可见性被拆成两个异步调用（`setVisible` 与 `setBounds`）却跨 renderer→main 两层分别调用，顺序无保证；设计裁决“bounds 渲染不改变可见性标记”与“首次打开必须先有尺寸再显示”之间有隐含依赖，未在 renderer 侧明确成“先上报 bounds 再显示”。
2. 视图生命周期 hooks 只在首次建窗接线，`activate` 重建窗口时漏掉；主进程 resize 监听没有接到工作区。
3. 单元测试用自定义 FakeWebContents 的事件形状与 Electron 真实事件声明不同，测试通过掩盖了真实签名问题。
4. 规格与设计不一致之处在实现时按错误路径补了错误码，而不是回到已确认的 D1 宽松归一说。

## 失败的尝试

- 在 `setBounds` 里仅按 `active.visible` 标记调用 `setVisible(true)`：隐藏态（`setVisible(false)` 后）保持不可见能过测试，但字面上仍让 `setBounds` 影响可见性，且没有消除 renderer 与 main 的调用顺序依赖。
- 让 `reject` 只在主帧推送状态：子框架拦截写入了 `lastError` 却不让本地 renderer 看到，违反 D3。

## 有效的方案

1. renderer 在 `viewReplaced` 分支先 `reportBounds()` 再 `setBrowserVisible(true)`；主进程 `setVisible(true)` 在已有正尺寸 bounds 时直接 `setVisible(true)` + `setBounds`，`setBounds` 只在 `visible` 为真且宽高 > 0 时应用显示（对应 `setVisible(false)` 后不恢复显示），并用测试固定两种顺序。
2. `syncLocalViewBounds` hooks 增加 `onResize` 调 `browserWorkspace.handleWindowResize({width, height})` 重算 clamp 后 `setBounds`；`window.ts` 在 `activate` 分支重建窗口后同样调用 `registerHooks`；`closed` 清空 `activeWindow`。
3. 导航监听统一 `rejectFrame` 兼容 `(event, url)` 与 `details.url`；`reject` 对主帧与子帧都写脱敏 `lastError`（`sanitizeRejectedUrl` 仅 scheme + hostname）并推送 `browser:state`；`latestEntries` 在 `getState`/`notify` 同步缓存，`notifyActive` 无缓存时仍发帧。
4. `browser:setBounds` 删除 `isRect`/`INVALID_BOUNDS`，非对象/非数字/NaN/负数按 0 归一后交给 `clampBounds` 并返回 `{ok:true}`；`ipc-security.test.ts` 据此断言。
5. 清除路径 `clearProfile` 成功后在返回前 `configureSessionPermissions(session)`，关闭当前 active 时 `loadURL('about:blank')`、置 `active=null`/`lastError=null` 并推送状态帧；测试覆盖清除未加载 hostname 时权限处理器也被设置。

## 验证证据

- `tests/unit/browser-workspace.test.ts`：`keeps visibility controlled only by setVisible when setBounds runs`、`re-syncs remote bounds on window resize without changing visibility`、`pushes subframe navigation rejections`、`updates loading, title, navigation and history state from view events`、`records did-fail-load and did-fail-provisional-load while ignoring ERR_ABORTED`、`keeps settings in sync on getState and clears current active state with a pushed frame`、`configures permissions when clearing an unloaded hostname`。
- `tests/unit/renderer-browser-panel.test.ts`：`reports bounds before showing the view when replacing the active view`、`clears the active state and hides the view after clearing a profile`。
- `tests/unit/browser-policy.test.ts`：`sanitizeRejectedUrl keeps only scheme and hostname`；`tests/integration/ipc-security.test.ts`：`browser:setBounds` 非法入参返回 `{ok:true}`。
- 全量 `npm test` 13 文件 134/134，`npm run lint`、`npm run typecheck`、`npm run make` 退出 0；提交信息检查 `6a68de5..1a11e18` 通过；`manifest.mjs verify` 受管文件全部 `ok`。
- 真实 GUI（真实登录态保留/清除后失效、真机事件形状、窗口缩放贴合）尚待用户人工验收，未做自动化真实浏览器验证。

## 预防

- 涉及“先设尺寸再显示”的 Electron 视图：renderer 侧固定调用顺序（先 `setBounds` 后 `setVisible(true)`）并在单测断言调用序列，main 侧同时覆盖“先隐藏再 setBounds 不恢复可见”的反向用例。
- 窗口生命周期 hooks（resize/minimize/restore/activate/closed）在首次建窗与重建分支都要接线，并写断言验证所有 hooks 都被挂上。
- Electron 回调参数签名不确定时，同时支持 `(event, url)` 与 `details` 对象两种形状，测试按真实签名触发。
- 规格/设计有歧义时先回到已确认的 D1–D8 裁决；表外错误码（如 `INVALID_BOUNDS`）不应绕过规格直接加入。
- 独立代码审查或规格一致性发现的问题要逐条写进 `verification.md` 的“审查”表并注明提交号，修复后重跑全量验证再更新结论。
