# Tasks

## 1. 顶部导航与登录入口

- [x] 1.1 顶部导航栏与登录入口展开/收起
  - Files: `src/renderer/app.ts`、`src/renderer/login-panel.ts`、`src/renderer/styles.css`、`tests/unit/renderer-login-panel.test.ts`、`tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败测试：登录面板默认收起、点击 `login-entry` 展开并设置 `aria-expanded="true"`、再次点击收起、登录面板内原 testid 保留；应用渲染顶部 `app-nav` 含标题 `video2knowledge`、登录入口与登录容器，且登录 API 缺失时导航栏保留而 `login-panel-container` 仍隐藏。再实现：`app.ts` 创建 `.app-nav`（`data-testid="app-nav"`）含 `.app-brand`（mark + title `video2knowledge` + subtitle `视频知识速览`）与 `.app-nav-actions` 放原 `login-panel-container`，`workspace.append(nav, sidebar, browserContainer)`；`login-panel.ts` 在容器内先建 `.login-entry` 按钮（`data-testid="login-entry"`，`aria-expanded="false"`，`aria-controls` 指向 section id）与状态点/状态文字，再建原 `.login-panel` section（默认 `hidden=true`，内部节点顺序与 testid 不变），点击入口切换 `hidden` 与 `aria-expanded` 并设置容器 `data-running`/`data-credentials`；`styles.css` 加导航栏、入口按钮、浮层定位与 `.login-panel[hidden]{display:none}` 规则；`app.ts` 移除登录容器在 `.workspace` 的网格定位（改由 `.app-nav` 承载）。运行渲染测试通过。
  - Verify: `npx vitest run tests/unit/renderer-login-panel.test.ts tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts` 通过；`npm run lint` 与 `npm run typecheck` 退出 0。

- [x] 1.2 B 站品牌配色与卡片化布局样式
  - Files: `src/renderer/styles.css`
  - Steps: 更新 `:root`：保留文档中性色（`#f1f2f3`/`#ffffff`/`#18191c`/`#61666d`/`#9499a0`/`#e3e5e7`）、4/6/8px 圆角、间距 4/8/16、无阴影、系统字体栈；新增 `--color-brand-pink: #fb7299`、`--color-brand-blue: #00aeec` 与浅色派生 token，`--color-primary` 指向品牌粉、`--color-accent` 指向品牌蓝。主按钮与选中任务卡片用粉；次级文字按钮（`.task-filter-clear`/`.metadata-refresh`/`.metadata-description-toggle`/`.package-prompt-reset`/`.stage-retry`）、输入与下拉聚焦描边、运行中状态胶囊、通用 `progress` 用蓝；任务项 `.task-item-row` 改白色圆角卡片并用 `:has(.task-item[data-active='true'])` 做粉色选中态；任务区/浏览器区/设置面板统一白色圆角卡片；全屏规则隐藏 `.app-nav`；全局检索并清理残留旧蓝色 `#2f54eb`/`#1d39c4`/旧底色 `#f5f6f8` 与 rgba 阴影。
  - Verify: `npm run lint`、`npm run typecheck` 退出 0；`npx vitest run tests/unit/renderer-login-panel.test.ts tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts` 通过；Electron 离屏截图核对：顶部白色导航栏与标题、浅灰底白色圆角卡片、无投影、粉色主按钮与选中态、蓝色聚焦/运行状态可见。
  - No test needed: 仅样式与视觉 token 调整，无行为变化；由既有 renderer 测试、静态检查与 Electron 离屏截图核对。

## 2. 集成检查

- [ ] 2.1 集成检查：全量回归与界面截图
  - Files: `.viberigor/changes/bilibili-style-layout/verification.md`
  - Steps: 运行全量测试与静态检查；临时构建/启动 Electron 离屏截图脚本，核对导航栏标题与登录入口、点击入口展开/收起登录面板、任务与浏览器卡片、品牌色与无阴影；将命令输出与截图结论记入 `verification.md` 的「任务验证」。
  - Verify: `npm test -- --maxWorkers=1 --testTimeout=30000` 全部通过（已知计时 flaky 复跑确认 0 失败）；`npm run lint`、`npm run typecheck` 退出 0；截图核对验收条件 1–5 的视觉结果可见。
  - Depends on: 1.1, 1.2
