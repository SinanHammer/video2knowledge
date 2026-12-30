# Proposal

## Why

设置面板存在三个用户可见问题：

1. **保存地址（taskRootPath）缺少修改入口**：常规设置面板（三分页）中没有任务根目录的查看/修改入口，用户只能在首次恢复面板时选择。`chooseTaskRoot` IPC 和 `saveTaskRoot` 方法已存在，但渲染层未接入。
2. **开关标签左对齐问题**：`switchRow()` 生成的开关行中，`defaultHint`（如「默认：关闭」）因父容器 `.settings-field` 不是 flex 容器，`margin-left: auto` 不生效，导致 hint 紧贴 label 而非右对齐，视觉错位。
3. **自动删除控制粒度不足**：`autoDeleteVideo` 是单一布尔，只能整体开关，无法按产物类型（视频/字幕/任务包/最终笔记）独立控制。用户需要按产物类型独立决定是否自动删除。

## Classification

- **Type**: feat
- **Level**: L2（复杂度 C2、风险 R2）。改动集中在设置子系统（schema、store、IPC、渲染层），不涉及外部调用方、第三方库或核心链路；新增字段有默认值，旧 `settings.json` 无需迁移；回归风险可控。

## What Changes

1. **`src/shared/settings-schema.ts`**：`AppSettings` 接口新增 3 个布尔字段 `autoDeleteSubtitles`、`autoDeletePackage`、`autoDeleteFinalNote`，与已有 `autoDeleteVideo` 共同构成 4 个独立自动删除开关，默认全部 `false`。
2. **`src/pipeline/settings-store.ts`**：
   - `normalizeSettings()`：解析 4 个自动删除字段，缺失时默认 `false`。
   - `saveTaskRoot()`：保留全部 4 个字段。
   - 新增 `setAutoDeleteSettings(partial: Partial<{ autoDeleteVideo: boolean; autoDeleteSubtitles: boolean; autoDeletePackage: boolean; autoDeleteFinalNote: boolean }>)` 方法，支持部分更新（允许只传入部分字段），原子写入。
   - `updateSettings()` 白名单：将 4 个自动删除字段加入拒绝列表（走专用方法）。
3. **`src/main/ipc.ts`**：新增 `settings:setAutoDeleteSettings` IPC channel，注册 handler 调用 `settingsStore.setAutoDeleteSettings()`。
4. **`src/preload/index.ts`**：新增 `setAutoDeleteSettings(partial)` narrow 方法。
5. **`src/renderer/settings-panel.ts`**：
   - `renderGeneralPage()` 顶部新增「任务根目录」字段：只读文本显示当前路径 +「选择」按钮，点击调用 `api.chooseTaskRoot()`，成功后刷新显示。
   - 「处理完成后自动删除」开关替换为多选下拉（`<select multiple>`），选项为视频/字幕/任务包/最终笔记 4 个产物类型，映射到 4 个布尔字段。
   - `SettingsApi` 接口新增 `setAutoDeleteSettings(partial)` 方法。
6. **`src/renderer/styles.css`**：
   - `.settings-switch-field` 改为 `display: flex; align-items: center; justify-content: space-between`，使 `defaultHint` 右对齐、label 左对齐。
   - `.settings-switch-field .settings-default-hint` 去掉 `margin-left: auto`（由 flex 容器的 `justify-content: space-between` 替代）。
   - 新增多选下拉样式（与现有 `select` 样式一致）。
7. **`src/main/task-orchestration.ts`**：`isAutoDeleteVideoEnabled()` 改为检查 `autoDeleteVideo` 字段（保持不变）；新增 `isAutoDeleteSubtitlesEnabled()`、`isAutoDeletePackageEnabled()`、`isAutoDeleteFinalNoteEnabled()` 三个方法，分别检查对应字段。
8. **`tests/unit/renderer-settings-panel.test.ts`**：改写测试——新增任务根目录字段断言、自动删除多选下拉断言；更新 `makeApi` mock 以支持 `setAutoDeleteSettings`。
9. **规格同步**：更新 `application-settings` 和 `settings-management` 两份正式规格，反映新增字段和 UI 变更。

## Existing Behavior To Preserve

- 任务根目录的 `chooseTaskRoot` IPC 和 `saveTaskRoot` 方法行为不变（恢复面板入口保留）。
- 现有设置面板三分页结构（常规/进阶/界面）、各字段标签/默认值/helper hint 不变。
- `updateSettings` 白名单机制不变（自动删除走专用方法，不走 `updateSettings`）。
- 任务编排中 `autoDeleteVideo` 的判断逻辑位置和触发时机不变。
- 旧 `settings.json`（只有 `autoDeleteVideo` 字段）读取时，新增 3 个字段默认 `false`，行为与之前一致（只有视频可被自动删除）。
- 恢复面板（`renderRecoveryPanel`）行为不变。
- 其他模块（任务列表、浏览器、详情区等）完全不受影响。

## Acceptance Criteria

1. 设置面板「常规」页顶部显示「任务根目录」字段，包含当前路径文本和「选择」按钮；点击「选择」调用 `api.chooseTaskRoot()`，成功后路径刷新。
2. 开关行的 `defaultHint`（如「默认：关闭」）右对齐，label 文本左对齐，与普通字段视觉结构一致。
3. 「处理完成后自动删除」替换为多选下拉，选项为视频/字幕/任务包/最终笔记，映射到 4 个独立布尔字段。
4. `AppSettings` 接口包含 4 个自动删除字段，`normalizeSettings` 缺失时默认 `false`，旧 `settings.json` 读取行为不变。
5. `setAutoDeleteSettings` IPC 支持部分更新（允许只传入部分字段），原子写入，已存在的 3 个字段在未传入时保持原值。
6. `task-orchestration.ts` 中 4 个自动删除判断方法均正确读取对应字段。
7. 现有设置面板测试（除需改写的自动删除相关用例）全部通过；`npm run lint`、`npm run typecheck`、`npm run make` 退出码 0。
8. 两份正式规格（`application-settings`、`settings-management`）已同步更新。

## Capabilities

### New Capabilities

- `settings-management`（设置面板任务根目录入口）：在常规设置页顶部增加任务根目录的查看与修改入口。
- `settings-management`（按产物类型独立控制自动删除）：将单一 `autoDeleteVideo` 布尔扩展为 4 个独立布尔字段，支持按视频/字幕/任务包/最终笔记分别控制自动删除。

### Modified Capabilities

- `settings-management`（开关标签左对齐）：修复 `.settings-switch-field` 布局，使 `defaultHint` 右对齐。
- `application-settings`（自动删除设置）：`autoDeleteVideo` 从单一布尔扩展为 4 个独立布尔字段的集合，IPC 从 `setAutoDeleteVideo(enabled: boolean)` 扩展为 `setAutoDeleteSettings(partial)`。

## Impact

- 直接改动：`src/shared/settings-schema.ts`、`src/pipeline/settings-store.ts`、`src/main/ipc.ts`、`src/preload/index.ts`、`src/renderer/settings-panel.ts`、`src/renderer/styles.css`、`src/main/task-orchestration.ts`、`tests/unit/renderer-settings-panel.test.ts`。
- 规格更新：`.viberigor/specs/application-settings/spec.md`、`.viberigor/specs/settings-management/spec.md`。
- 无外部调用方、定时任务、第三方库版本受影响。
- 旧 `settings.json` 向后兼容（新增字段默认 `false`），无需数据迁移。