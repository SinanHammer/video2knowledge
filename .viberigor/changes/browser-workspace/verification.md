# 验证记录：browser-workspace

任务起点提交：6a68de514b4e1379385ebbf9d1e83c9b37bda4f2

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- tests/unit/browser-policy.test.ts`；`npm run lint`；`npm run typecheck`；`npm test` | 通过：browser-policy 17/17，全量 76/76，lint/typecheck 退出 0 | 占位导出先使 17 项以 `NOT_IMPLEMENTED` 断言失败，实现后通过；实现含 `parseHttpsUrl`（`UNSUPPORTED_SCHEME`/`INVALID_URL`、去尾点、小写、`persist:v1:<hostname>`）与 `normalizeBrowserHostname`（拒绝端口/用户信息/路径/非法字符），另导出 `BrowserState`、`BrowserErrorCode`、`sanitizeRejectedUrl` |
| 1.2 | `npm test -- tests/integration/settings-store.test.ts`；`npm test`；`npm run lint`；`npm run typecheck` | 通过：settings-store 17/17（新增 9 项），全量 85/85，lint/typecheck 退出 0 | 缺少 `sanitizeBrowserEntries`/`upsertBrowserEntry`/`updateLastOpened` 时 9 项失败；`sanitizeBrowserEntries` 对任意输入输出默认两项在前 + 合法自定义（按 id/hostname 去重），`load()` 不写回，`saveTaskRoot` 保留自定义，`upsertBrowserEntry` 同 hostname 复用已有条目，`updateLastOpened` 保留自定义与未知字段，损坏/未来版本不覆盖并返回 `SETTINGS_CORRUPT`/`SETTINGS_TOO_NEW` |
| 2.1 | `npm test -- tests/unit/browser-workspace.test.ts`；`npm test`；`npm run lint`；`npm run typecheck` | 通过：browser-workspace 24/24，全量 109/109，lint/typecheck 退出 0 | 占位骨架先使 24 项全失败；覆盖远端视图 `webPreferences`（无 preload/partition，仅 `session`）、`UNKNOWN_ENTRY` 不建视图、7 类非法自定义 URL、未勾选/勾选及重启后自定义条目、`will-navigate`/`will-redirect`/`will-frame-navigate` 拦截并脱敏、`window.open` deny、权限拒绝、证书错误、按 hostname 清除且不影响其他会话/settings/任务文件、非法 hostname 与幂等清除、`PROFILE_CLEAR_FAILED` 不泄露细节、bounds clamp 与可见性独立、同 hostname 复用视图/换 hostname 关闭旧视图、重启同 partition key、损坏/未来版本不写设置、`lastOpened` 更新、无 Cookie API 读取 |
| 2.2 | `npm test -- tests/unit/window-security.test.ts`；`npm run lint`；`npm run typecheck`；`npm test` | 通过：window-security 8/8（新增 2 项），全量 111/111，lint/typecheck 退出 0 | 先写测试使 `syncLocalViewBounds` 缺失时失败；实现 `syncLocalViewBounds(window, hooks)`：`resize` 时把 `localView` 设为 `getContentBounds()` 并通知 `onResize`，`minimize`/`hide`→`onHide`，`restore`/`show`→`onShow`，`closed`→`onClose`；mock 中 `addChildView` 记录 localView，`BaseWindowMock` 增加 `on`/`getContentBounds`/`emit`，`WebContentsViewMock` 增加 `close`/`focus`/`on`/`isDestroyed`/`setWindowOpenHandler`/`setBounds` |
| 2.3 | `npm test -- tests/integration/ipc-security.test.ts`；`npm run lint`；`npm run typecheck`；`npm test` | 通过：ipc-security 9/9（新增 3 项，通道断言 7→13、preload `Object.keys` 7→14），全量 114/114，lint/typecheck 退出 0 | 新增 `browser:getState/open/openCustom/clearProfile/setBounds/setVisible` 通道均走 `trusted()` origin 校验；`createPreloadApi(ipc)` 扩展可选 `on/off/removeListener` 并追加 7 方法，`onBrowserStateChanged` 只订阅 `browser:state` 且返回取消函数；`index.ts` 按事件解析 `BaseWindow.getAllWindows()[0].contentView.children[0].webContents` 并在 `!isDestroyed()` 时发送状态；`startApplicationShell` 回调签名改为接收已创建窗口或返回注册 hooks，保留第二实例聚焦；测试用 mock 注入 `browserWorkspace`/`sentStates`；`session.fromPartition` 在 `index.ts` 中通过 `session` 导入 |
