# Verification

## 起点
- HEAD `1be56df`（执行段 21 归档后）。

## 自动化验证
- `tests/unit/renderer-browser-panel.test.ts`：
  - 提示词栏重写：紧凑块渲染（`[1][2]`、`data-copied`）、「复制第 N 块」顺序推进与完成态（`全部 2 块已复制 ✓`、主按钮隐藏、`重来`复位）、单块点击只复制该块、`PACKAGE_UNREADABLE` / `CLIPBOARD_UNAVAILABLE` 错误展示、任务切换重渲染、占位与加载提示。
  - 全屏新增：无活动站点时按钮禁用；打开站点后切换 `workspace`/`#root`/`browser-panel` 全屏标记与按钮文案；清除站点档案后全屏复位。
- `renderer-browser-panel.test.ts + renderer-task-panel.test.ts`：59 passed。
- 全量 `npx vitest run --reporter=dot`：首两轮 `task-lock.test.ts` 已知 flaky 失败（单跑 14 passed），第三轮 43 files / 471 passed / 3 skipped。
- `npm run lint`、`npm run typecheck`：退出 0。
- `npm run make`：关闭运行中的应用后成功；已重启新打包版。

## 人工验证（待用户）
- 用新打包版打开任务与站点：头部两行、提示词栏单行、点「全屏 / 退出全屏」检查网页区域变化与「复制第 N 块」推进。
