---
modules: main, preload, renderer
tags: package-prompt, clipboard, browser-panel, coordinator, ipc
---

# Knowledge

- 「一键导入」采用复制到剪贴板而非 DOM 注入：保持「不自动操作网页、不自动发送」边界，预设与自定义站点通用，站点改版不影响该功能。
- 提示词从任务目录 `package/` 现读现拼（`loadPackagePrompt`），与盘上任务包一致；compose 为纯函数便于单测。结构：处理规则 → 输出模板 → 视频信息（source.json 摘要）→ 本块字幕证据（第 N/M 块 CHUNK-ID）。
- 跨面板共享「当前任务+分块数」用 `task-prompt-coordinator`（get/set/subscribe，去重通知）；分块数与任务面板「N 分块」显示同口径：artifacts 中 `kind=package && lifecycle=current` 且路径匹配 `package/evidence/CHUNK-*.md`（`packageChunkCount` 助手复用）。
- 剪贴板写入走主进程 Electron `clipboard`（`IpcDependencies.clipboard` 注入），file:// 下 `navigator.clipboard` 不可靠；1 MB 上限。
- jsdom 测试注意：点击后区块用 `innerHTML = ''` 重渲染，断言需重新 `querySelector`，不能复用旧节点引用。
- 打包 `npm run make` 前需关闭正在运行的 `out\video2knowledge-win32-x64\video2knowledge.exe`，否则 `EPERM unlink dxcompiler.dll`。
