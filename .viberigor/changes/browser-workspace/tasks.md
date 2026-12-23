# Tasks

## 1. 契约与策略基础

- [x] 1.1 新增浏览器共享契约与纯策略函数
  - Files: `src/shared/browser-schema.ts`
  - Steps: 定义 `BrowserState`、`BrowserEntry` 复用、错误码常量与 `parseHttpsUrl`/`normalizeBrowserHostname` 纯函数；先写失败测试 → 实现
  - Verify: `npm test -- tests/unit/browser-policy.test.ts`（`parseHttpsUrl` 拒绝 `http:`/`file:`/`javascript:`/`data:`/空串/带凭据 URL，`normalizeBrowserHostname` 小写去尾点、拒绝端口与非法字符）
- [x] 1.2 扩展 settings 存储的浏览器条目规范化与写入
  - Files: `src/shared/settings-schema.ts`、`src/pipeline/settings-store.ts`、`tests/integration/settings-store.test.ts`
  - Steps: 将 `cloneBrowserEntries` 改为 `sanitizeBrowserEntries`（默认两项在前 + 合法自定义按 id/hostname 去重）；新增 `upsertBrowserEntry` 与 `updateLastOpened`（non-ok 不写文件）；`saveTaskRoot` 改用新入口；先写失败测试
  - Verify: `npm test -- tests/integration/settings-store.test.ts`（1 条默认+1 合法自定义、3 条、重复 id/hostname、非法自定义、`saveTaskRoot` 保留自定义、损坏/未来版本不覆盖）
  - Depends on: 1.1

## 2. 浏览器工作区与主进程安全边界

- [ ] 2.1 实现 BrowserWorkspace 视图生命周期与安全边界
  - Files: `src/main/browser-workspace.ts`、`tests/unit/browser-workspace.test.ts`
  - Steps: 注入 `createWebContentsView`/`getSession`/`sendState`；构造远端视图固定 `nodeIntegration:false/contextIsolation:true/sandbox:true` 无 preload、`session.fromPartition('persist:v1:<hostname>')`；实现 `openEntry`/`openCustom`/`clearProfile`/`closeActiveView`/`getState`/`setBounds`/`setVisible`；注册 `will-navigate`/`will-redirect`/`will-frame-navigate`/`setWindowOpenHandler`/`will-attach-webview`/`certificate-error`/权限拒绝；单队列串行写 settings；先写失败测试
  - Verify: `npm test -- tests/unit/browser-workspace.test.ts`（安全参数断言、未知 entry 不建视图、5 类非法 URL、`will-*` 拦截、window.open deny、权限拒绝、证书错误、清除仅目标 partition、清除后 active null、bounds clamp 与 setVisible 独立、重启后同 partition key）
  - Depends on: 1.1、1.2
- [ ] 2.2 主窗口 resize 同步与 localView bounds（覆盖 S6/N3 视图尺寸部分）
  - Files: `src/main/window.ts`、`tests/unit/window-security.test.ts`
  - Steps: 导出 `syncLocalViewBounds(window)` 监听 `resize`/`minimize`/`restore`/`hide`/`show`/`closed`，把 `localView` 设为 `getContentBounds()` 并通知工作区；先写失败测试
  - Verify: `npm test -- tests/unit/window-security.test.ts`（resize 后 localView bounds 等于窗口内容 bounds；minimize/hide 隐藏远端视图；closed 销毁）
  - Depends on: 2.1
- [ ] 2.3 注册浏览器 IPC 通道与 preload 白名单
  - Files: `src/main/ipc.ts`、`src/preload/index.ts`、`src/main/index.ts`、`tests/integration/ipc-security.test.ts`
  - Steps: 新增 `browser:getState/open/openCustom/clearProfile/setBounds/setVisible` 通道并经 `trusted()` origin 校验；`createPreloadApi(ipc)` 扩展 `on/off` 并追加 7 个方法与 `onBrowserStateChanged`（仅 `browser:state`）；`index.ts` 构造 `BrowserWorkspace` 并注入 `localView.webContents.send`；同步更新 7→13 通道断言与 preload `Object.keys` 断言；先写失败测试
  - Verify: `npm test -- tests/integration/ipc-security.test.ts`（13 通道精确断言、preload 方法精确断言、远端 sender 返回 `UNTRUSTED_SENDER` 且不收到 `browser:state`）
  - Depends on: 2.1、2.2
- [ ] 2.4 阶段 5 前置检查点 CP1/CP2
  - Files: 无（验证记录）
  - Steps: 运行安全边界、IPC、settings 兼容三组测试并停下确认
  - Verify: `npm test`（浏览器相关与基线 59 项全部通过）、`npm run typecheck`
  - Depends on: 2.1、2.2、2.3

## 3. 浏览器界面与样式

- [ ] 3.1 新增浏览器面板渲染与交互
  - Files: `src/renderer/browser-panel.ts`、`src/renderer/app.ts`、`tests/unit/renderer-browser-panel.test.ts`
  - Steps: 仅 `settings.ok === true` 时渲染浏览器面板；条目按钮（DeepSeek/元宝/自定义）、当前站点、自定义地址输入+“记住此站点”+打开、清除当前站点档案、错误提示、`#browser-view-host`（`aria-hidden`）；面板可见性切换调用 `setBrowserVisible`、`ResizeObserver`/`resize` 上报 `setBrowserBounds`；先写失败测试
  - Verify: `npm test -- tests/unit/renderer-browser-panel.test.ts`（jsdom：条目渲染、记住开关状态、清除按钮 hostname、错误提示、bounds 上报）
  - Depends on: 2.3
- [ ] 3.2 浏览器面板样式
  - Files: `src/renderer/styles.css`
  - Steps: 沿用 CSS 变量与卡片/按钮体系新增 `.browser-panel`/`.browser-toolbar`/`.browser-entry`/`.browser-view-host` 等类；保持现有任务面板与设置面板样式不回归
  - Verify: `npm run lint`、`npm run typecheck`；真实 GUI 人工走查
  - Depends on: 3.1
- [ ] 3.3 阶段 5 前置检查点 CP3 与全量回归
  - Files: 无（验证记录）
  - Steps: 运行 `npm run lint`、`npm run typecheck`、`npm test`、`npm run make`，记录人工验收项（DeepSeek/元宝真实登录态保留与清除后失效）
  - Verify: 四命令退出 0；`npm test` 含新增与 59 项基线全部通过
  - Depends on: 3.1、3.2
