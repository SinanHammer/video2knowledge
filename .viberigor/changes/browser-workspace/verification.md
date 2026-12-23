# 验证记录：browser-workspace

任务起点提交：6a68de514b4e1379385ebbf9d1e83c9b37bda4f2

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- tests/unit/browser-policy.test.ts`；`npm run lint`；`npm run typecheck`；`npm test` | 通过：browser-policy 17/17，全量 76/76，lint/typecheck 退出 0 | 占位导出先使 17 项以 `NOT_IMPLEMENTED` 断言失败，实现后通过；实现含 `parseHttpsUrl`（`UNSUPPORTED_SCHEME`/`INVALID_URL`、去尾点、小写、`persist:v1:<hostname>`）与 `normalizeBrowserHostname`（拒绝端口/用户信息/路径/非法字符），另导出 `BrowserState`、`BrowserErrorCode`、`sanitizeRejectedUrl` |
| 1.2 | `npm test -- tests/integration/settings-store.test.ts`；`npm test`；`npm run lint`；`npm run typecheck` | 通过：settings-store 17/17（新增 9 项），全量 85/85，lint/typecheck 退出 0 | 缺少 `sanitizeBrowserEntries`/`upsertBrowserEntry`/`updateLastOpened` 时 9 项失败；`sanitizeBrowserEntries` 对任意输入输出默认两项在前 + 合法自定义（按 id/hostname 去重），`load()` 不写回，`saveTaskRoot` 保留自定义，`upsertBrowserEntry` 同 hostname 复用已有条目，`updateLastOpened` 保留自定义与未知字段，损坏/未来版本不覆盖并返回 `SETTINGS_CORRUPT`/`SETTINGS_TOO_NEW` |
