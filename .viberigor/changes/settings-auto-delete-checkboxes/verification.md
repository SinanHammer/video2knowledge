# Verification

## 阶段 4 任务验证

- 1.1（测试先行）：`tests/unit/renderer-settings-panel.test.ts` 自动删除用例改写为复选框断言——对 4 个 testid（`settings-auto-delete-video` / `-subtitles` / `-package` / `-final-note`）设 `checked` 并触发 `change`，断言 `setAutoDeleteSettings` 全量 4 字段载荷（video/subtitles 为 `true`，package/finalNote 为 `false`）、不走 `updateSettings`、状态显示「已保存」。红灯：改写后该用例失败（`Missing element: settings-auto-delete-video`），同文件其余 5 用例通过——确认按预期失败。
- 2.1（实现）：`src/renderer/settings-panel.ts` 459–517 行的 `<select multiple>` 4 选项替换为 4 个复选框行（复用 `settings-switch-label` class 体系，`.settings-check-group` 容器，交给 `fieldRow`，默认提示「无（全部保留）」保留）；change 时读 4 个 `checked` 构造全量 4 字段载荷调 `setAutoDeleteSettings`，成功「已保存」+ `onReady()`、失败显示 `code: message` 且不更新内存设置。改后 `tests/unit/renderer-settings-panel.test.ts` 6/6 通过。
- 2.2（CSS）：新增 `.settings-check-group { display: flex; flex-direction: column; gap: var(--spacing-unit); }`（switch class 区）；删除死规则 `.settings-field-controls select[multiple]`；`rg 'select\[multiple\]' src` 无匹配；`npm run lint`、`npm run typecheck` 退出 0。
- 3.1（端到端）：`npx vitest run tests/unit/renderer-settings-panel.test.ts tests/integration/ipc-security.test.ts` 2 文件 32 通过 / 0 失败；全量 `npm test` 58 文件 936 通过 / 3 跳过 / 0 失败（28.8s，基线不变）；lint/typecheck 退出 0；代码中无 `settings-auto-delete-types` 残留引用（仅规划/归档文档提及，符合 design.md 兼容性说明）。
