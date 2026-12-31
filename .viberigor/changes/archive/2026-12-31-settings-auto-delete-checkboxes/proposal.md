# Proposal

## Why

设置面板「常规」页的「处理完成后自动删除」目前是原生 `<select multiple>` 多选下拉。用户实测反馈：在 Windows 下选中某个选项后没有任何可见的勾选/高亮状态，选没选中、选了哪几项都看不清，必须靠记忆和位置猜，交互容易出错。把 4 个产物类型（视频/字幕/任务包/最终笔记）改成 4 个复选框后，勾选状态直接可见，选择意图一目了然。后端 4 字段语义、默认值、IPC 持久化行为均不变，只是控件形态替换。

## Classification

- **Type**: refactor
- **Level**: L2（C1/R1）。复杂度：仅改渲染层一个字段区的控件形态 + 对应单测，schema/store/IPC/任务编排不动。风险：纯 UI 形态替换，持久化语义与字段值完全不变，无数据迁移。L2 因正式规格 `settings-management` 的 Requirement「Auto-delete by product type (settings panel UI)」及 3 个 Scenario 写死了「多选下拉」措辞，必须走规格同步（L0/L1 不含规格修改），故完整走阶段 1–7。

## What Changes

1. **`src/renderer/settings-panel.ts`**：「处理完成后自动删除」由 `<select multiple>` 替换为 4 个复选框（视频/字幕/任务包/最终笔记，纵向排列），复用面板内既有 `switchRow` 复选框行模式；每个复选框 `change` 即调用 `api.setAutoDeleteSettings(...)` 持久化全部 4 字段取值。
2. **`tests/unit/renderer-settings-panel.test.ts`**：改写「saves video quality, subtitle language, and auto-delete via dedicated IPC」等自动删除相关用例——断言对象从 select 选项改为复选框的 checked 状态，保持对 `setAutoDeleteSettings` 全量载荷与「已保存」状态、失败状态的断言。
3. **规格同步（阶段 7）**：`.viberigor/specs/settings-management/spec.md` Requirement「Auto-delete by product type (settings panel UI)」及 3 个 Scenario 的「多选下拉」措辞改为「复选框组」；`application-settings` 规格不动（字段/IPC/默认值语义未变）。

## Existing Behavior To Preserve

- 4 字段名与语义不变：`autoDeleteVideo`/`autoDeleteSubtitles`/`autoDeletePackage`/`autoDeleteFinalNote`，默认全部 `false`（全部保留）。
- 持久化行为不变：变更即保存，走既有 `settings:setAutoDeleteSettings` IPC，原子写入全部 4 字段取值；成功显示「已保存」并触发 `onReady()`，失败显示 `code: message` 且内存中的设置值不更新。
- 旧 `settings.json` 读取行为不变（缺失字段默认 `false`）。
- 设置面板其余字段（任务根目录、视频画质、默认字幕语言、各开关）与恢复面板行为不变。
- `updateSettings` 白名单机制不变（自动删除字段走专用方法，legacy 拒绝）。
- 任务编排中按 4 字段执行自动删除的行为不变（执行段 43 补齐的删除挂接）。

## Acceptance Criteria

1. 设置面板「常规」页「处理完成后自动删除」显示为 4 个复选框（视频/字幕/任务包/最终笔记），纵向排列；加载设置后每个复选框的勾选状态与对应字段值一致（默认全不勾选）。
2. 切换任意一个复选框即调用 `setAutoDeleteSettings`，载荷为全部 4 字段的最新取值；成功后显示「已保存」并触发 `onReady()`，复选框组状态与返回设置一致。
3. 保存失败时显示 `code: message` 错误状态，内存设置值不更新（与现有 select 失败行为一致）。
4. 4 字段名、默认值、`settings:setAutoDeleteSettings` IPC、任务编排自动删除行为均不变（既有 `ipc-security`、`result-validation-flow`、`settings-flow` 相关用例保持通过）。
5. `tests/unit/renderer-settings-panel.test.ts` 自动删除相关用例已改写为复选框断言并全部通过。
6. 正式规格 `settings-management` 的「Auto-delete by product type (settings panel UI)」Requirement 及 3 个 Scenario 已同步为复选框组措辞。
7. `npm test`、`npm run lint`、`npm run typecheck` 全部通过，0 失败。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `settings-management`: Requirement「Auto-delete by product type (settings panel UI)」及其 3 个 Scenario——UI 形态措辞由「多选下拉（`<select multiple>`）」改为「复选框组」；字段映射、变更即保存、失败行为等语义不变。

## Impact

- 直接改动：`src/renderer/settings-panel.ts`（仅 auto-delete 字段区 459–517 行附近）、`tests/unit/renderer-settings-panel.test.ts`。
- 规格更新：`.viberigor/specs/settings-management/spec.md`（阶段 7 同步）。
- 不涉及 schema、store、IPC、preload、任务编排、外部调用方、第三方库版本；设置数据结构不变，无数据迁移。
- 待阶段 2 决定：复选框组的 testid 策略（保留 `settings-auto-delete-types` 于组容器，还是按复选框拆分 testid）。
