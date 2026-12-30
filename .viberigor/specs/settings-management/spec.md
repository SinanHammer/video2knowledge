# settings-management Specification

## Purpose

系统提供常驻设置入口，用户可在界面中查看/修改全局配置，配置即时持久化并对后续操作生效；各分页「重置本页为默认」+ 底部「全部重置为默认」（二次确认）

## Requirements

### Requirement: Settings management UI entry and panel
系统 SHALL 在 Nav 栏提供常驻「设置」入口，点击后打开分类设置面板（常规/进阶/界面三分页），面板显示当前生效值（含默认值灰字提示），支持即时保存。

#### Scenario: Open settings panel from Nav bar
- **WHEN** 用户点击 Nav 栏「设置」图标
- **THEN** 打开设置面板，显示三分页（常规/进阶/界面），当前页高亮，各字段显示当前生效值（含默认值灰字提示）

#### Scenario: Edit field and immediate persist
- **WHEN** 用户在任意分页修改字段（下拉、输入框、开关）
- **THEN** 修改即调用 `settings:update` IPC，原子写入 `settings.json`，无需额外保存按钮

#### Scenario: Reset current page to defaults
- **WHEN** 用户点击分页右上角「重置本页为默认」
- **THEN** 该分页所有字段恢复默认值（见 Default Values Table），调用 `settings:update` 持久化，面板即时刷新

#### Scenario: Reset all pages to defaults with confirmation
- **WHEN** 用户点击面板底部「全部重置为默认」并二次确认
- **THEN** 所有字段恢复默认值，调用 `settings:update` 持久化，面板全量刷新

#### Scenario: Persist across restart
- **WHEN** 关闭应用重启
- **THEN** 设置面板显示的值与重启前一致，`settings.json` 包含所有字段及其当前值

### Requirement: SettingsStore partial update
`SettingsStore` SHALL 提供 `updateSettings(partial: Partial<AppSettings>)` 方法，支持部分字段原子更新，复用 `readWritableSettings` + `writeAtomic` 模式。

#### Scenario: Partial update merges with existing
- **WHEN** 调用 `updateSettings({ videoQualityId: 74 })`
- **THEN** 仅 `videoQualityId` 变更为 `74`，其余字段保持原值，原子写入文件

#### Scenario: Invalid partial rejected
- **WHEN** 调用 `updateSettings({ taskRootPath: 123 })` 类型不匹配
- **THEN** 返回 `{ ok: false, code: 'INVALID_SETTING_VALUE' }`，文件不变
