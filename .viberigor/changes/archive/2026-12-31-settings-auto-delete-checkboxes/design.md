# Design

## Context

设置面板「常规」页的「处理完成后自动删除」字段当前用 `fieldRow('处理完成后自动删除', autoDeleteSelect, '无（全部保留）', hint)` 包裹一个 `<select multiple>`（`settings-panel.ts` 459–517 行，testid `settings-auto-delete-types`）。change 时把 4 个 `option.selected` 读成全量 4 字段载荷，走 `api.setAutoDeleteSettings(partial)`，成功「已保存」+`onReady()`、失败显示 `code: message`。

用户实测反馈：Windows 下多选下拉选中项没有可见的勾选/高亮状态，选没选中、选了哪几项都看不清（见归档 `2026-12-30-settings-panel-enhancement`：当时按用户建议选了多选下拉）。

面板内已有成熟的复选框行模式 `switchRow(testId, labelText, description, defaultValue)`（128–149 行）：`.settings-field.settings-switch-field > label.settings-switch-label > (input[type=checkbox][data-testid] + span + span.settings-switch-description) + span.settings-default-hint`，配套 CSS 在 `styles.css` 557–578 行。

正式规格 `.viberigor/specs/settings-management/spec.md` 第 51–67 行的 Requirement「Auto-delete by product type (settings panel UI)」及 3 个 Scenario 写死了「多选下拉」措辞，本次必须整块替换（故 L2）。

## Goals / Non-Goals

**Goals:**

- 勾选状态对每个产物类型直接可见；选择意图一目了然。
- 复用面板既有复选框行结构（同 class、同 testid 约定）和既有 change-即-保存行为，改动面最小。
- 正式规格措辞同步为「复选框组」。

**Non-Goals:**

- 不改 4 字段名、默认值、`settings:setAutoDeleteSettings` IPC、store、preload、任务编排的自动删除行为。
- 不引入手动保存按钮、批量全选/清空按钮。
- 不做视觉重设计（沿用现有 class 与样式系统）。

## Impact Analysis

- **Direct changes**:
  - `src/renderer/settings-panel.ts`：仅 `renderGeneralPage()` 内 459–517 行的 auto-delete 字段区——`<select multiple>` 替换为 4 个复选框行；testid 由 `settings-auto-delete-types` 替换为 4 个复选框 testid。
  - `src/renderer/styles.css`：新增一条 `.settings-check-group`（纵向排列 4 行）规则；删除随之失去用途的 `.settings-field-controls select[multiple]` 死规则（542–545 行）。
  - `tests/unit/renderer-settings-panel.test.ts`：「saves video quality, subtitle language, and auto-delete via dedicated IPC」用例中 auto-delete 断言从 select 选项改为复选框 checked 状态。
- **Upstream / downstream and interfaces**:
  - 无 IPC / preload / store / schema 变化。`SettingsApi.setAutoDeleteSettings` 签名与载荷不变（仍是全量 4 字段）。
  - `settings-auto-delete-types` 这个 testid 只被上述单测引用（已 grep 核实），无其他消费者，可安全替换。
- **Existing data and state**: 无。设置数据结构、`settings.json`、默认值均不变。

## Decisions

1. **4 个独立复选框，change-即-保存**（用户已确认）：每个复选框 `change` 时读取全部 4 个复选框的 `checked`，构造全量 4 字段载荷调 `api.setAutoDeleteSettings(partial)`——与原 select 的载荷和成功/失败状态行为逐字节一致（成功 `setStatus('已保存')` + `onReady()`；失败 `code: message` 且不更新内存设置）。放弃「保留 select、加 CSS 强化选中高亮」：原生 `select[multiple]` 的选中样式在各平台不可控，且用户已明确要复选框。
2. **行结构复用 `switchRow` 的 class 体系，但不直接调用 `switchRow`**：`switchRow` 会附一行 `defaultHint`（如「默认：关闭」），4 行各带一行默认提示会噪声化；而本字段组已有字段级默认提示「无（全部保留）」。因此在本字段区内用一个小的本地行构造（与 `switchRow` 相同的 `settings-switch-field` / `settings-switch-label` / `settings-switch-description` class，不带 defaultHint），再整体交给 `fieldRow('处理完成后自动删除', group, '无（全部保留）', hint)`——保留现有字段标题、默认提示、helper 提示三件套。放弃「4 次调用 `switchRow`」：默认提示重复 4 次，且 `switchRow` 的签名（labelText + description 双文本）与本字段 4 个短标签不匹配。
3. **testid：按复选框拆分，废弃组 testid**：4 个复选框分别为 `settings-auto-delete-video` / `settings-auto-delete-subtitles` / `settings-auto-delete-package` / `settings-auto-delete-final-note`（与字段名一一对应，延续 `switchRow` 的「一个控件一个 testid」约定）。废弃 `settings-auto-delete-types`——它只在单测里被引用，语义（"types 下拉"）在复选框形态下已不成立，保留会造成误导。放弃「组容器 testid + 子项 index」：定位不如显式 testid 直观，且面板内既无此先例。
4. **CSS 最小增量**：新增 `.settings-check-group { display: flex; flex-direction: column; gap: var(--spacing-unit); }` 作为 `fieldRow` 的 control；删除 `.settings-field-controls select[multiple]`（本次替换后全项目无 `select[multiple]`，该规则成为死代码）。放弃「给 group 挂 inline style」：样式归 CSS 文件。

## Compatibility

- 字段名、默认值（全 `false`）、IPC、store、preload、任务编排行为全部不变；`settings:setAutoDeleteVideo` 旧 IPC 保留状态不变。
- `settings-auto-delete-types` testid 移除：唯一消费者是本次同步改写的单测，无外部依赖。
- 旧 `settings.json` 读取行为不变。

## Regression Scope

- `tests/unit/renderer-settings-panel.test.ts`：常规页渲染（含「处理完成后自动删除」标题、默认提示、helper 提示文案）、auto-delete 保存断言（全量 4 字段载荷、专用 IPC 而非 `updateSettings`）、其余页与开关行为。
- `tests/integration/ipc-security.test.ts` 等 autoDelete 相关用例：行为未变，应原样通过。
- 全量 `npm test`、`npm run lint`、`npm run typecheck`。

## Rollback

纯渲染层控件形态 + 一条 CSS 规则 + 单测改写，无数据迁移；回退只需 `git revert` 本次提交，规格同步一并回退。

## Risks / Trade-offs

- 快速连续切换多个复选框时可能并发多个 `setAutoDeleteSettings` 请求 → 应对：每个请求都提交全量 4 字段当前值，store 端原子写入，最后落盘的是最后触发的全量快照，语义与既有单字段 change-即-保存一致（现有 select 同型问题未出现，风险低）。
- 复选框行不带默认提示后，单行"默认关闭"信息缺失 → 应对：字段级「默认：无（全部保留）」已表达，且勾选状态本身可见，无需逐行提示。
