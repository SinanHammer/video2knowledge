---
modules: [main, renderer, pipeline, shared, preload]
tags: [electron, forge, ipc, app-protocol, single-instance, settings, task-store, schema]
problem_type: 工具
---

# 经验记录：project-skeleton

## 现象

1. 开发模式下 `npm start` 打开的窗口全白，但 `npm run make` 打包后的 `app://` 页面正常。
2. 第二个实例进程在应用启动后残留，单实例锁未按预期以“第二实例退出”结束。
3. 审查阶段发现 `tasks:create` 返回 `TaskRecord` 而 renderer 按 `TaskSummary` 读取，导致新建列表项为 `undefined`；同时 `settings.json` 损坏/未来版本、skipped 任务和 `root-unavailable` 在界面上无可达入口。

## 根因

1. Electron Forge Vite 插件注入的 `MAIN_WINDOW_VITE_DEV_SERVER_URL` 只含 dev server origin（如 `http://localhost:5173`），而 Vite 根目录为项目根，`GET /` 返回 404 空响应；真实入口在 `/src/renderer/index.html`。
2. 第二实例在 `app` 未 ready 前调用 `app.quit()` 会被 Electron 忽略，进程无法退出。
3. IPC 边界把持久化记录直接暴露给 renderer，而非共享的 `TaskSummary` 形状；恢复流程缺少受信任通道。

## 失败的尝试

- 仅依赖 mock 测试验证 `second-instance` 的 `focus()` 行为，没有真实双实例启动观察；`app.quit()` 在 mock 下看似生效，实际运行无效。
- 早期实现让 renderer 从未经整理的 `TaskRecord` 读取字段，测试使用了与生产返回不一致的假数据，未暴露形状差异。

## 有效的方案

1. 开发分支显式加载 `${devServerUrl}/src/renderer/index.html`；打包分支继续使用 `app://video2knowledge/src/renderer/index.html`。
2. 单实例锁拒绝路径改用 `app.exit(0)`；`second-instance` 先 `restore()` 再 `focus()`。
3. 把 `toTaskSummary` 提升到 `src/shared/task-schema.ts` 单一实现，`tasks:create`/`tasks:list`/`tasks:get` 统一摘要形状；新增 `app://video2knowledge` 特权协议并校验 host 和 `..` 路径穿越；设置新增 `settings:repairCorrupt`、`settings:archiveFutureVersion` 两个受信任恢复通道；taskId 先格式正则再经列表白名单校验；临时文件用 UUID 后缀。

## 验证证据

- `tests/unit/window-security.test.ts`：开发分支 `loadURL` 断言包含 `/src/renderer/index.html`，先失败后通过；单实例 `app.exit(0)` 与 restore→focus mock 断言。
- `tests/unit/protocol.test.ts`：`app://video2knowledge` 正常服务、拒绝错误 host 与 `..` 穿越。
- 真实启动观察：后台 `npm start` 后 Electron 进程 4；双实例启动后仍 4；`Stop-Process` 后 0。
- `tests/unit/renderer-task-panel.test.ts`、`tests/integration/local-scaffold-flow.test.ts`：create 返回 TaskSummary、详情七阶段、skipped 提示、加载失败界面。
- 全量 `npm test` 59/59、`npm run lint`、`npm run typecheck`、`npm run make` 退出 0；用户重启后确认“本地任务”界面正常显示。

## 预防

- Electron Forge + Vite 开发模式加载本地入口页时，不要只传 dev server origin；入口路径必须与 Vite 根目录/构建输出一致，并补 `loadURL` 单元测试。
- 单实例第二实例退出路径应在真实双实例进程观察下验证，不只看 mock。
- IPC 边界只传共享摘要/契约类型，避免把持久化记录结构直接泄漏到 renderer；跨层形状变化要同时更新 shared 类型与两侧测试。
- 损坏/未来版本等异常状态必须同时具备存储层、IPC 通道和界面可达路径，否则视为未交付。
