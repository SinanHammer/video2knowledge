---
modules: [renderer, browser]
tags: [bilibili-style, layout, branding, login-panel, webcontentsview, overlay, z-index, settings-panel, css, electron]
problem_type: 架构
---

# 经验记录：bilibili-style-layout

## 现象

- 执行段 26 仅替换中性色 token 后页面仍像黑白后台，主按钮是中性黑、结构仍是原工作台；本轮改为顶部白色导航栏 + 登录入口下拉 + 浅灰底白色圆角卡片 + 品牌粉/蓝。
- 独立审查指出：登录下拉面板在导航栏下方右侧浮出，会与 Electron 原生 `WebContentsView` 重叠；原生视图层级高于 renderer DOM，CSS `z-index: 40` 无法覆盖，浏览器站点激活时二维码和日志会被遮住。
- `#root` 为让顶部导航栏全宽把 padding 改为 0 后，直接挂在 `#root` 下的设置故障面板（`.settings-panel`）失去原有 16px 边距而贴住窗口边缘。

## 根因

- Electron 中 `WebContentsView` 是独立原生子视图，叠加在 renderer 页面之上；renderer 内普通 DOM 浮层无论 z-index 多高都不能盖住它。需要从浏览器面板控制层主动调用 `api.setBrowserVisible(false)` 临时隐藏原生视图。
- `#root` 的内边距原本同时给 `.workspace` 和偶尔直接渲染的 `.settings-panel` 提供边距；去掉 padding 后后者没有自己的 margin。
- renderer 单测（jsdom）无法验证 CSS 视觉效果与 `:has()` 卡片样式；只靠 DOM 断言无法确认“B 站风格”。

## 失败的尝试

- 仅把面板绝对定位在导航栏下方并提高 `z-index`：DOM 内看似正常，但无法越过原生浏览器视图，是审查发现的核心缺陷。
- 仅用 `jsdom` 单测打算验证样式：不能渲染布局/颜色，也无法发现 `#root` 去 padding 后的设置面板边距回归。

## 有效的方案

- `renderBrowserPanel` 返回 `BrowserPanelController.setViewSuppressed(suppressed)`；内部统一用 `syncViewVisibility()` 按 `active && visible && !suppressed` 调用 `setBrowserVisible`，保留用户折叠偏好 `state.collapsed` 与全屏标记不变。`app.ts` 把登录面板的 `onOpenChange` 回调接到控制器：展开登录面板时隐藏原生视图，收起时先 `reportBounds()` 再恢复显示。
- 登录面板容器内聚渲染 `login-entry`（`aria-expanded`/`aria-controls`、状态点与 `aria-live="polite"` 状态文字）和默认 `hidden` 的原 `.login-panel`，只切换 `hidden`，原内部节点/testid 不变；面板 id 用模块序号生成唯一值。
- 卡片化尽量只改 CSS 选择器：`.task-item-row` 为白色圆角卡片，`.task-item-row:has(.task-item[data-active='true'])` 做粉色边框/浅粉底，不改 `task-panel.ts` DOM 与事件；品牌粉/蓝集中为 `--color-brand-pink`/`--color-brand-blue` 及派生 token，`--color-primary` 指向粉、`--color-accent` 指向蓝，并清理旧色与阴影。
- 设置故障面板补 `#root > .settings-panel { margin: 16px; }`。
- 视觉核对用 Electron 45 离屏 `BrowserWindow` 加载复用真实 `styles.css` 的静态页面并 `capturePage()` 输出 PNG，分别核对收起/展开登录浮层、导航栏、卡片、品牌色与无投影。

## 验证证据

- `npm test -- --maxWorkers=1 --testTimeout=30000`：48 文件 569 通过、3 跳过、0 失败；`npm run lint`、`npm run typecheck`、`npm run make` 退出 0。
- 新增测试：`renderer-task-panel.test.ts` 顶部导航栏 + 登录入口切换 + 登录 API 缺失隐藏；`renderer-login-panel.test.ts` 默认收起/切换/展开回调/凭据检查失败入口“无法检查”/`aria-live`；`renderer-browser-panel.test.ts` 登录面板展开时 `setBrowserVisible(false)`、收起后恢复 `true`。
- Electron 离屏截图 `collapsed.png`/`expanded.png`（1440×900）核对通过，记录在归档后的 `verification.md` QA 节。

## 预防

- 以后任何覆盖浏览器区域右侧的 renderer 浮层/下拉/对话框，必须考虑原生 `WebContentsView` 遮挡：要么避开视图区域，要么通过浏览器面板控制器抑制 `setBrowserVisible`，并补 `setBrowserVisible` 调用断言。
- 改动 `#root` 全局 padding 时检查直接挂在根下的面板（设置故障面板）是否仍有间距；可给根级面板独立 margin 规则。
- 品牌色约束下新增强调色位置前先对照约定清单；可在验收中同时做 CSS token 检索和离屏截图核对。
- 项目 commit 类型只允许 `feat|fix|refactor|test|docs|chore`（无 `style:`）。
