# Tasks

## 1. 测试先行

- [ ] 1.1 把 `tests/unit/renderer-settings-panel.test.ts` 中自动删除用例改写为复选框断言（对 `settings-auto-delete-video` / `-subtitles` / `-package` / `-final-note` 四个复选框切 `checked` 后断言全量 4 字段载荷、专用 IPC、成功「已保存」）
  - Files: `tests/unit/renderer-settings-panel.test.ts`
  - Steps: 修改「saves video quality, subtitle language, and auto-delete via dedicated IPC」用例：把 `settings-auto-delete-types` select 的选区逻辑换成对 4 个复选框 testid 的 `checked = true` + `dispatchEvent(new Event('change'))`；保留对 `setAutoDeleteSettings` 全量 4 字段载荷与「不走 `updateSettings`」的断言；运行确认用例失败（当前实现仍是 select）
  - Verify: `npx vitest run tests/unit/renderer-settings-panel.test.ts` 中该用例失败（断言找不到复选框或载荷不匹配），其余用例通过

## 2. 实现

- [ ] 2.1 `renderGeneralPage()` 中 auto-delete 字段区由 `<select multiple>` 替换为 4 个复选框行，change-即-保存
  - Files: `src/renderer/settings-panel.ts`
  - Steps: 在 459–517 行处：删除 select 构造与 change 逻辑；按 `design.md` 决定 2/3 用本地行构造（`settings-switch-field`/`settings-switch-label`/`settings-switch-description` class，4 个复选框 testid 按字段名）组成 `.settings-check-group` 容器，交给 `fieldRow('处理完成后自动删除', group, '无（全部保留）', hint)`；change 时读 4 个 `checked` 构造全量 4 字段载荷调 `api.setAutoDeleteSettings`，成功 `setStatus('已保存')` + `onReady()`、失败 `code: message` 且不更新内存设置
  - Verify: `npx vitest run tests/unit/renderer-settings-panel.test.ts` 全部通过（含 1.1 改写后的用例）
  - Depends on: 1.1

- [ ] 2.2 CSS：新增 `.settings-check-group` 纵向排列规则，删除 `select[multiple]` 死规则
  - Files: `src/renderer/styles.css`
  - Steps: 在 `.settings-switch-field` 规则附近新增 `.settings-check-group { display: flex; flex-direction: column; gap: var(--spacing-unit); }`；删除 `.settings-field-controls select[multiple]`（542–545 行）
  - Verify: `npm run lint` 与 `npm run typecheck` 退出 0；`rg 'select\[multiple\]' src` 无匹配
  - No test needed: CSS 纯呈现，无行为变化；渲染结构与类名由 1.1/2.1 的用例覆盖

## 3. 端到端

- [ ] 3.1 自动删除相关测试与规则检查全绿
  - Files: （无新文件）
  - Steps: 运行渲染层单测 + autoDelete 相关集成用例 + lint + typecheck
  - Verify: `npx vitest run tests/unit/renderer-settings-panel.test.ts tests/integration/ipc-security.test.ts` 0 失败；`npm run lint`、`npm run typecheck` 退出 0
