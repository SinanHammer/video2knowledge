# Design

## Context

- 现状（`src/renderer/app.ts`、`src/renderer/styles.css`、`src/renderer/login-panel.ts`）：`.workspace` 是两列网格，第一行是整行登录条 `.login-panel-container`，第二行左为任务侧栏（内含 `.task-panel` 与 `.sidebar-toggle`）、右为浏览器面板 `.browser-panel`；登录面板始终展开并占满顶部整行。执行段 26 只替换了中性 token，未改结构，主按钮与选中态用中性黑。
- 已存档经验 `.viberigor/changes/archive/2026-12-27-browser-panel-compact-fullscreen/knowledge.md`：全屏由 `.workspace[data-browser-fullscreen]`、`#root[data-browser-fullscreen]`、`.browser-panel[data-fullscreen]` 三处 data 属性驱动 CSS，切换后需同步 `reportBounds()`；`task-lock.test.ts` 等计时用例在全量并发下偶发失败属已知 flaky。本次保持三处全屏属性机制不变，只在全屏样式中隐藏新增的 `.app-nav`。
- 既有正式规格：`bili23-login-ui` 要求登录面板提供二维码、状态、取消/刷新/检查与日志；`browser-workspace` 要求浏览器面板与任务面板并排、紧凑头部与全屏隐藏登录条/侧栏/头部工具栏；`local-task-workspace` 要求任务列表、详情、筛选与元数据卡；`application-settings` 要求设置故障恢复面板。本次不改这些已有行为，仅新增「顶部导航栏登录入口展开/收起登录面板」一条需求。

## Goals / Non-Goals

**Goals:**

- 把工作台外壳调整为 B 站网页式结构：顶部白色导航栏（应用标题 + 登录入口/状态）、浅灰底上的白色圆角卡片（任务区、浏览器区）、扁平无阴影。
- 在不改变登录功能的前提下把原整行登录面板收进导航栏入口，点击展开/收起。
- 引入 B 站品牌粉 `#fb7299` 与品牌蓝 `#00aeec` 做有节制的强调，其余仍用文档中性色。
- 保留全部现有 `data-testid`、交互路径、侧栏折叠与全屏行为。

**Non-Goals:**

- 不引入 B 站首页式视频卡片封面流、侧边竖向导航、全局搜索、推荐流或其它新功能入口。
- 不修改 IPC、preload、主进程、`settings.json`/`task.json`、浏览器会话档案。
- 不新增任务封面图、图标资源或数据字段。
- 不改变登录面板内部控件、文案、登录流程与 testid。
- 不调整设置故障恢复面板的内部流程（仅沿用同一套卡片样式）。

## Impact Analysis

- **Direct changes**：
  - `src/renderer/app.ts`：新增 `.app-nav` 头部（品牌区 + 登录容器），调整 `.workspace` 子节点顺序与登录容器挂载位置；侧栏、浏览器容器位置不变。
  - `src/renderer/login-panel.ts`：在登录容器内新增登录入口按钮（`login-entry`）与状态点，包住原 `.login-panel` 并支持 `hidden` 展开/收起；原 section 及内部 DOM/testid 不变。
  - `src/renderer/styles.css`：token 增加品牌粉/蓝及派生色；新增导航栏、登录入口/浮层、任务卡片样式；调整按钮、输入、聚焦、运行中状态、选中态与全屏隐藏规则。
  - `tests/unit/renderer-login-panel.test.ts`、`tests/unit/renderer-task-panel.test.ts`（或 browser-panel 测试）：新增导航栏标题、登录入口展开/收起、testid 保留断言；既有测试不重写。
- **Upstream / downstream and interfaces**：renderer 内部 DOM 结构变化；Renderer 单测依赖的 testid 与 `login-panel-container` 隐藏约定保持不变。preload 类型、`SettingsApi`/`LoginApi`/`BrowserPanelApi` 接口不变。
- **Existing data and state**：不读写新的持久状态；登录展开状态仅 DOM `hidden`/`aria-expanded` 会话态；不触碰任务目录、设置文件与站点档案。

## Decisions

1. **顶部导航栏放在 `.workspace` 第一行，跨两列**：保持 `workspace` 作为根容器的既有结构，新增 `.app-nav { grid-column: 1 / -1; grid-row: 1 }`，侧栏/浏览器仍在第二行左右并排。放弃把导航栏放到 `#root` 外层的做法（会改变测试与全屏根属性挂钩），也放弃把登录入口单独做成浮层而不进导航（不符合用户确认的形态）。
2. **登录入口由 `login-panel.ts` 内聚渲染**：容器命名与 testid `login-panel-container` 不变，API 缺失时 `app.ts` 仍把容器 `hidden = true`，入口随之隐藏；`renderLoginPanel` 内部创建 `login-entry` 按钮和原 `.login-panel`，默认 `panel.hidden = true`，点击切换 `hidden` 与 `aria-expanded`。放弃在 `app.ts` 另建按钮再跨模块通信的做法，避免两个模块共享状态与清理责任。
3. **登录面板用绝对定位下拉卡片而非再次占满整行**：`.login-panel-container { position: relative }`，`.login-panel[hidden] { display: none }`，展开时 `position: absolute; right: 0; top: calc(100% + 8px); width: min(420px, ...); max-height: calc(100vh - 88px); overflow: auto; z-index: 40`。这样收起时不给浏览器区和任务区让出高度；窄窗口下降级为可滚动面板。由于浏览器站点是 Electron 原生 `WebContentsView`，层级高于 renderer DOM，展开登录面板时通过浏览器面板控制器调用 `setBrowserVisible(false)` 临时隐藏原生视图、收起时恢复，避免二维码和日志被站点视图遮挡；用户折叠浏览器的偏好与全屏标记不变。放弃内联展开占一行（会回退到原布局），也放弃模态遮罩（会阻塞任务面板操作）。
4. **品牌色映射到现有 CSS 变量**：新增 `--color-brand-pink: #fb7299`、`--color-brand-blue: #00aeec` 及浅色底/悬停派生色；`--color-primary` 指向品牌粉（原 `button.primary` 自动变粉），`--color-accent` 指向品牌蓝。主按钮 `button.primary`、选中任务行（`.task-item-row:has(.task-item[data-active='true'])` 的边框/浅粉底与小标题加粗）用粉；链接/次级文字按钮（`.task-filter-clear`、`.metadata-refresh`、`.metadata-description-toggle`、`.package-prompt-reset`、`.stage-retry`）、输入/下拉聚焦描边、运行中状态胶囊与 `.stage-item[data-status='running']` 用蓝；通用 `progress` 也用蓝。语义色（危险/警告/成功）保留原值，不视为品牌色。放弃把粉/蓝铺到大面积背景（会压过内容并降低文本对比度）。
5. **任务卡片用 CSS 选择器实现，不改任务列表 DOM**：任务项已有 `.task-item-row` 包裹 `.task-item` 与 `.task-item-meta`，只需把 `.task-item-row` 变成白底圆角卡片、内部按钮透明化，用 `:has(.task-item[data-active='true'])` 给选中卡片加粉色边框/浅粉底，不改 `task-panel.ts` 的结构与事件。放弃重写任务列表 DOM（会扩大回归面且无功能收益）。
6. **CSS 视觉改动不写 JS 断言**：样式无独立逻辑，任务 1.1 用 jsdom 测试导航与登录展开/收起、既有 renderer 测试守护全部功能；任务 1.2 标注 `No test needed`，以 lint/typecheck、既有 renderer 单测与 Electron 离屏截图核对可见结果。放弃为 CSS 规则写字符串断言（易碎且不验证真实渲染）。
7. **全屏继续隐藏登录条/导航栏**：`.workspace[data-browser-fullscreen='true'] .app-nav` 与 `.login-panel-container` 隐藏，保留现有 `.workspace-sidebar` 隐藏与 `.browser-panel-container` 占第 1 格规则；现有 `browser-workspace` 场景不变。放弃全屏时保留导航栏（会挤压远程视图高度，违反已确认的紧凑全屏行为）。

## Compatibility

- 全部现有 `data-testid` 保留；`login-panel-container` 仍在且 API 缺失时 `hidden = true`；`.login-panel`、`login-entry` 内部及新增 testid 不影响旧断言。
- 全部 API/IPC、持久化 schema、任务/设置数据不变，无需迁移；旧任务与旧设置直接兼容。
- 浏览器全屏标记与 `reportBounds()` 逻辑不变；新增 `.app-nav` 隐藏不影响现有全屏测试。
- 登录面板 DOM 由 `container.append(section)` 改为 `container.append(entryButton, section)`，面板内节点与顺序不变。

## Regression Scope

- `tests/unit/renderer-login-panel.test.ts`：全部登录流程（二维码、倒计时、刷新、取消、日志、凭据检查）与新增入口展开/收起。
- `tests/unit/renderer-task-panel.test.ts`：任务列表、筛选分组、重命名删除、元数据卡、阶段操作、结果校验、登录面板挂载/缺失隐藏。
- `tests/unit/renderer-browser-panel.test.ts`：两列工作区、侧栏折叠、浏览器入口、提示词栏、全屏切换与复位。
- 全量 `npm test`、`npm run lint`、`npm run typecheck`；必要时 `npm run make` 与 Electron 离屏截图核对导航栏/卡片/品牌色/浮层。

## Rollback

- 本变更仅涉及 renderer 源码与单测，无数据迁移。回退方式：`git revert` 阶段 4 提交（或结阶段回退到起点 `a46c3b8` 之后的阶段 1 提交）即可完全恢复原布局；回退后 `npm test`、`npm run lint`、`npm run typecheck` 复跑通过即验证恢复。

## Risks / Trade-offs

- 登录面板默认收起可能让习惯原顶部常驻面板的用户多点一次 → 导航栏入口显示状态点与状态文字（`aria-live="polite"`），并保留全部原按钮与文案；验收明确要求点击展开。展开时隐藏原生浏览器视图，收起后恢复原显隐状态。
- 浮层在窄窗口可能遮挡浏览器内容 → 设置 `max-width`/`max-height` 与内部滚动；收起后无高度占用。
- 品牌粉在按钮上对比度有限（白字 on `#fb7299` 约 2.5:1）→ 文本仍以标题/正文深色为主，粉色仅用于按钮底色与边框强调；可加 `font-weight: 600`，并在验收中说明未做 WCAG 专项；主要操作仍可由按钮形状/位置识别。
- `:has()` 需要 Chromium 105+；项目 Electron 45 内置 Chromium 满足，jsdom 不影响样式测试。
- 仅靠样式调整可能遗漏某个旧选择器残留 → 全局检索旧蓝色/阴影并复跑 renderer 测试与截图核对。
