# Design: browser-panel-compact-fullscreen

## Context

- 浏览器面板 DOM 在 `src/renderer/browser-panel.ts`，样式在 `src/renderer/styles.css`（`.browser-*` 段）。
- 网页区域由 `viewHost`（`#browser-view-host`）的 `getBoundingClientRect()` 经 `browser:setBounds` 同步到主进程 WebContentsView，`clampBounds` 钳制到窗口内容区；ResizeObserver 监听 viewHost 尺寸变化。
- 提示词栏为上一变更 `task-package-prompt-copy` 新增，当前是多按钮 + 提示行两行布局。

## Goals / Non-Goals

- Goals：压缩头部为 2 行；提示词栏单行、自动推进、完成态 + 重来；全屏切换与复位；网页区域最大化。
- Non-Goals：自动粘贴/自动发送、拖拽分栏、跨会话记忆复制状态、修改 IPC/主进程 bounds 逻辑。

## Decisions

- **D1 头部合并**：新增 `.browser-header` flex 容器包住 `h2`、`.browser-toolbar`（入口列表）、`.browser-custom-form`；只改容器与 CSS，保留全部既有 testid 与事件绑定。
- **D2 提示词栏**：`.package-prompt-row` 单行：`promptHint`（进度/状态）、`.package-prompt-chunks`（每块小按钮，`data-copied` 标记，点击复制该块）、`promptNext`（主按钮，`nextPromptIndex` 闭包变量指向最早未复制块）、`promptReset`（全部复制后显示）。`hidden` 属性控制显示，CSS `[hidden]{display:none}` 兜底。
- **D3 全屏**：`state.fullscreen` + `applyFullscreen()` 写三处标记：`.workspace[data-browser-fullscreen]`（布局切换）、`#root[data-browser-fullscreen]`（去 padding）、`.browser-panel[data-fullscreen]`（隐藏头部工具栏）。CSS 通过属性选择器切换单列全高、隐藏登录条/侧栏/头部。切换时同步调用 `reportBounds()`（getBoundingClientRect 强制回流取得新尺寸），并依赖既有 ResizeObserver 兜底。
- **D4 复位点**：`applyState` 在 `!next.active` 时、清除档案成功后、`__browserPanelCleanup` 卸载时复位 fullscreen 与数据集标记。
- **D5 错误行**：`.browser-error` 去掉固定 `min-height`，`:empty { display:none }` 不再占行。

## Impact Analysis

- 仅 `src/renderer/browser-panel.ts`、`src/renderer/styles.css` 及对应测试；`browser-workspace` spec 更新。preload/main 无改动。

## Compatibility

- 既有 testid（入口、自定义表单、状态行按钮、view-host）保持不变；新 testid：`browser-fullscreen-toggle`、`package-prompt-next`、`package-prompt-reset`；分块按钮改为紧凑状态块，`data-chunk-index` 保留，新增 `data-copied`。

## Regression Scope

- `renderer-browser-panel.test.ts` 全部（含新增全屏、下一块推进、重来、单块点击）；`renderer-task-panel.test.ts`；全量测试；lint；typecheck；make。

## Rollback

- 单 revert；无契约/数据迁移。

## Risks / Trade-offs

- 窄屏下头部工具栏换行（flex-wrap）仍可用，只是行数回升；不引入新的状态机。
- 全屏时 WebContentsView 由 bounds 同步驱动，切换瞬间若报告延迟会在下一帧修正（既有机制）。
