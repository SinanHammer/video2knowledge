# Design

## Context

设置面板（`src/renderer/settings-panel.ts`）当前存在三个用户可见问题：

1. **任务根目录无修改入口**：`renderFullPanel()` 的「常规」页只有视频质量、字幕语言、自动删除视频三个字段。`taskRootPath` 只在 `renderRecoveryPanel()`（首次/恢复场景）中可通过「选择任务根目录」按钮修改。`chooseTaskRoot` IPC 和 `saveTaskRoot` 方法已存在，但渲染层未在常规面板中接入。
2. **开关标签左对齐问题**：`switchRow()` 生成的开关行结构为 `.settings-field.settings-switch-field > label.settings-switch-field > (input + span + span.description) + span.settings-default-hint`。`.settings-switch-field .settings-default-hint` 设置了 `margin-left: auto`，但父容器 `.settings-field` 不是 flex 容器，`margin-left: auto` 不生效，导致 hint（如「默认：关闭」）紧贴 label 而非右对齐。对比 `fieldRow()` 的 `.settings-field-controls` 已经是 flex 容器，开关行的布局不一致。
3. **自动删除粒度不足**：`AppSettings.autoDeleteVideo` 是单一布尔，`setAutoDeleteVideo` IPC 只接受 boolean，`task-orchestration.ts` 中 `isAutoDeleteVideoEnabled()` 一个判断覆盖所有产物。用户无法按产物类型（视频/字幕/任务包/最终笔记）独立控制。

## Goals / Non-Goals

**Goals:**

- 在「常规」页顶部增加任务根目录字段，显示当前路径 +「选择」按钮，点击调用 `api.chooseTaskRoot()`，成功后刷新路径显示。
- 修复开关行布局：`.settings-switch-field` 改为 flex 容器，label 左对齐、hint 右对齐。
- 将 `autoDeleteVideo` 单一布尔扩展为 4 个独立布尔字段（`autoDeleteVideo` / `autoDeleteSubtitles` / `autoDeletePackage` / `autoDeleteFinalNote`），UI 用多选下拉让用户独立勾选。
- 新增 `setAutoDeleteSettings` IPC 支持部分更新（允许只传入部分字段），原子写入。

**Non-Goals:**

- 不改变任务根目录的底层校验逻辑（`saveTaskRoot` 的 `assertWritableDirectory` 检查不变）。
- 不改变恢复面板（`renderRecoveryPanel`）的行为。
- 不改变 `updateSettings` 白名单机制（4 个自动删除字段仍走专用方法，不走 `updateSettings`）。
- 不改变任务编排中自动删除的触发时机和判断位置。
- 不做视觉重设计（沿用现有样式系统、间距、字体）。

## Impact Analysis

- **Direct changes**:
  - `src/shared/settings-schema.ts`：`AppSettings` 接口新增 3 个布尔字段。
  - `src/pipeline/settings-store.ts`：`normalizeSettings()` 解析 4 个字段；`saveTaskRoot()` 保留全部 4 个；新增 `setAutoDeleteSettings(partial)` 方法；`updateSettings()` 拒绝列表加入 4 个自动删除字段。
  - `src/main/ipc.ts`：新增 `settings:setAutoDeleteSettings` IPC channel。
  - `src/preload/index.ts`：新增 `setAutoDeleteSettings(partial)` narrow 方法。
  - `src/renderer/settings-panel.ts`：`renderGeneralPage()` 顶部新增任务根目录字段；自动删除开关替换为多选下拉；`SettingsApi` 接口新增 `setAutoDeleteSettings`。
  - `src/renderer/styles.css`：`.settings-switch-field` 改 flex 布局；新增多选下拉样式。
  - `src/main/task-orchestration.ts`：新增 3 个 `isAutoDelete*Enabled()` 方法。
  - `tests/unit/renderer-settings-panel.test.ts`：改写测试。
- **Upstream / downstream and interfaces**:
  - `SettingsApi` 接口新增 `setAutoDeleteSettings(partial)` 方法，preload 新增对应 narrow 方法，属于向后兼容的 API 扩展（不移除已有 `setAutoDeleteVideo` 方法，但渲染层不再使用）。
  - `AppSettings` 接口新增 3 个字段，已有消费者（`normalizeSettings`、`saveTaskRoot`、`updateSettings` 拒绝列表）需同步更新。
- **Existing data and state**: 旧 `settings.json`（只有 `autoDeleteVideo`）读取时新增 3 个字段默认 `false`，行为与之前一致，无需数据迁移。

## Decisions

1. **4 个独立布尔字段而非数组/对象**：用户已确认使用独立布尔。每个字段在 `normalizeSettings` 中独立解析、默认 `false`，`setAutoDeleteSettings` 支持部分更新（未传入的字段保持原值），IPC 和 store 改动最小。
2. **多选下拉而非 4 个独立复选框**：用户建议多选下拉。`<select multiple>` 原生支持多选，与现有下拉样式一致，无需额外组件。选中项映射到 4 个布尔字段：视频→`autoDeleteVideo`、字幕→`autoDeleteSubtitles`、任务包→`autoDeletePackage`、最终笔记→`autoDeleteFinalNote`。
3. **`.settings-switch-field` 改 flex 而非修改 label 内部**：开关行的 label 已经是 flex（`display: flex; align-items: center`），问题在于外层 `.settings-field` 不是 flex，导致 `margin-left: auto` 的 hint 无法右对齐。将 `.settings-switch-field` 设为 `display: flex; align-items: center; justify-content: space-between`，label 自然左对齐、hint 自然右对齐，与 `fieldRow()` 的 `.settings-field-controls` 布局一致。
4. **`setAutoDeleteVideo` IPC 保留但渲染层不再使用**：保留 `settings:setAutoDeleteVideo` IPC 和 `setAutoDeleteVideo` preload 方法不变（避免破坏已有消费者），新增 `settings:setAutoDeleteSettings` IPC 和 `setAutoDeleteSettings` preload 方法。渲染层的自动删除下拉使用新 IPC。
5. **任务根目录字段放在常规页顶部**：作为影响所有任务的核心配置，放在常规页第一个字段位置（视频质量之前），与恢复面板的「选择任务根目录」入口统一。

## Compatibility

- `AppSettings` 接口新增 3 个字段，已有 TypeScript 代码不受影响（新增字段为可选扩展）。
- 旧 `settings.json` 向后兼容：`normalizeSettings` 对缺失字段默认 `false`。
- `setAutoDeleteVideo` IPC 和 preload 方法保留，已有消费者不受影响。
- 渲染层 DOM 结构变更：开关行增加 flex 容器 class，多选下拉替换原有 checkbox，`data-testid` 保持不变（`settings-auto-delete-video` 改为 `settings-auto-delete-types`）。
- 无存量数据迁移。

## Regression Scope

- `tests/unit/renderer-settings-panel.test.ts`：三页渲染、自动删除下拉、任务根目录字段、persistUiState 联动、重置本页/全部重置。
- 其余全量单元测试（`npm test`）。
- `npm run lint`、`npm run typecheck`、`npm run make`。

## Rollback

- 纯本地渲染层 + 设置 schema 扩展，无数据迁移；回退只需撤销本次提交的代码改动，旧 `settings.json` 读取行为不变。
- 如需恢复旧版自动删除行为，保留 `setAutoDeleteVideo` IPC 不动即可。

## Risks / Trade-offs

- 风险：多选下拉在 jsdom 测试中需要模拟 `change` 事件和 `selectedOptions` → 应对：测试中使用 `change` 事件 + `selectedOptions` 属性 mock。
- 风险：`setAutoDeleteSettings` 部分更新逻辑可能遗漏字段 → 应对：store 方法中逐字段合并，未传入字段保持 `readable.settings` 原值。
- 风险：任务根目录字段在 `renderBody()` 重渲染时可能丢失焦点 → 应对：路径文本为只读 `<span>`，按钮为 `<button>`，不涉及输入框焦点。