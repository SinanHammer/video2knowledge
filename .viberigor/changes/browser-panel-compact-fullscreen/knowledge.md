---
modules: renderer
tags: browser-panel, layout, fullscreen, package-prompt, css
---

# Knowledge

- 浏览器面板头部合并为 `.browser-header`（h2 + `.browser-toolbar` 入口 + `.browser-custom-form`）一条 flex-wrap 行；状态行保留「当前站点 + 清除此站点档案 + 全屏 + 隐藏浏览器」；`.browser-error:empty { display: none }` 不再空占一行。
- 提示词栏单行：`package-prompt-hint`（进度/状态）+ `package-prompt-chunk` 小状态块（`data-chunk-index`、`data-copied`，点击复制该块）+ `package-prompt-next` 主按钮（闭包变量 `nextPromptIndex` 指向最早未复制块）+ `package-prompt-reset`（全部复制后显示，清空该任务复制标记）。`hidden` 属性 + CSS `[hidden]{display:none}`。
- 全屏用三处 data 属性驱动 CSS：`.workspace[data-browser-fullscreen]`（单列全高、隐藏登录条/侧栏）、`#root[data-browser-fullscreen]`（去 padding）、`.browser-panel[data-fullscreen]`（隐藏头部工具栏，保留状态行+提示词栏）。切换后同步调用 `reportBounds()`（getBoundingClientRect 强制布局）再依赖 ResizeObserver 兜底；`applyState(!active)`、清除档案、`__browserPanelCleanup` 时复位。
- `task-lock.test.ts` 在 43 worker 全量并发下偶发失败（单跑通过），属已知 flaky；重跑全量即可。
- `npm run make` 前必须关闭运行中的 `out\video2knowledge-win32-x64\video2knowledge.exe`，否则 EPERM。
