# Verification

## 起点
- HEAD `afeda42`（执行段 20 归档后）。

## 自动化验证
- 新增 `tests/unit/package-prompt.test.ts`：compose（规则+模板+信息+分块、不可信文本原样保留）、load（成功元数据、越界 0/3、缺 evidence.json、坏 JSON、坏 chunk 形状、缺分块文件 → `PACKAGE_UNREADABLE`）。
- 新增 `tests/unit/task-prompt-coordinator.test.ts`：初始态、变更通知、去重、退订、快照拷贝。
- `tests/unit/renderer-browser-panel.test.ts`：新增 prompt 区 6 用例（占位、加载中、按分块渲染按钮、复制成功 ✓、PACKAGE_UNREADABLE 错误、CLIPBOARD_UNAVAILABLE 错误、任务切换重渲染）；fake api 增加 `getPackagePrompt`/`copyToClipboard`。
- `tests/unit/renderer-task-panel.test.ts`：`withBrowserApi` 补两个新方法（既有用例不受影响）。
- `tests/integration/package-prompt-ipc.test.ts`：真实 SettingsStore/TaskStore + 手写 task.json/package fixture——成功 prompt（含规则/模板/来源/分块头）、双通道 UNTRUSTED_SENDER、`INVALID_TASK_ID`/`INVALID_CHUNK`(0、'1')/`CHUNK_OUT_OF_RANGE`(3)/`TASK_NOT_FOUND`、clipboard 成功写入、`CLIPBOARD_INVALID`/`CLIPBOARD_TOO_LARGE`(1,000,001B)/无 clipboard 依赖 → `CLIPBOARD_UNAVAILABLE`。
- `tests/integration/ipc-security.test.ts`：通道清单 +2、preload 方法清单 +2、白名单通道调用 +2（24→26）。
- 相关用例：6 files / 87 passed。全量 `$env:NO_COLOR='1'; npx vitest run --reporter=dot` → 43 files / 468 passed / 3 skipped。
- `npm run lint`、`npm run typecheck`：退出 0。
- `npm run make`：首轮 `EPERM unlink dxcompiler.dll`（正在运行的应用锁定 `out\video2knowledge-win32-x64`），关闭应用后重跑成功。

## 人工验证（待用户）
- 用新打包版打开任务 → 浏览器面板出现「任务包提示词」区 → 点「复制第 1 块」→ 在 DeepSeek/元宝/自定义站点粘贴发送，确认提示词包含规则、模板、视频信息和带时间戳字幕。
