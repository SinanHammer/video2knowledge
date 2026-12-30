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

#### Scenario: Task root field shown at top of general page
- **WHEN** 用户打开设置面板并切换到「常规」页
- **THEN** 页面顶部显示「任务根目录」字段，包含当前路径文本（只读，未设置时显示占位）和「选择」按钮

#### Scenario: Choose task root from settings panel
- **WHEN** 用户在常规页点击「任务根目录」字段的「选择」按钮
- **THEN** 调用 `chooseTaskRoot`，成功后路径文本刷新为新值，面板保持打开并显示已保存状态

#### Scenario: Task root choose fails
- **WHEN** 用户点击「选择」但目录选择被取消或路径不可写
- **THEN** 路径文本保持原值，显示错误状态信息

### Requirement: Switch field layout
设置面板的开关行 SHALL 使用 flex 容器布局：label 区域（复选框 + 标题 + 描述）左对齐，默认值提示（如「默认：开启」）右对齐，与普通字段行的控件区布局一致。

#### Scenario: Switch default hint is right-aligned
- **WHEN** 设置面板中显示任意开关行（如「记住界面状态」）
- **THEN** label 区域左对齐，`defaultHint` 右对齐

### Requirement: Auto-delete by product type (settings panel UI)
设置面板「常规」页 SHALL 提供「处理完成后自动删除」多选下拉（`<select multiple>`），选项为 视频/字幕/任务包/最终笔记，分别映射 `autoDeleteVideo`/`autoDeleteSubtitles`/`autoDeletePackage`/`autoDeleteFinalNote` 四个布尔字段（默认全部关闭）；变更选择即通过 `settings:setAutoDeleteSettings` 持久化全部四字段取值；保存失败显示错误且不改文件。各字段含义、IPC 与编排删除行为以 [application-settings](../application-settings/spec.md) 为准。

#### Scenario: Multi-select dropdown reflects current settings
- **GIVEN** Settings loaded with `autoDeleteVideo: true`, `autoDeleteSubtitles: false`, `autoDeletePackage: true`, `autoDeleteFinalNote: false`
- **WHEN** User opens the auto-delete multi-select dropdown in the settings panel
- **THEN** 视频 and 任务包 options are selected, 字幕 and 最终笔记 options are not selected

#### Scenario: Changing dropdown updates settings
- **GIVEN** Settings loaded
- **WHEN** The auto-delete dropdown selection changes
- **THEN** `settings:setAutoDeleteSettings` called with the latest four boolean values, returns `{ok:true, value}`, UI shows 已保存, `settings.json` written atomically

#### Scenario: Auto-delete dropdown not shown in recovery states
- **GIVEN** Settings load status `corrupt`/`future-version`/`missing`/`root-unavailable`
- **WHEN** `renderApplication` called
- **THEN** `renderSettingsPanel` shown for recovery, no settings panel with the dropdown rendered

### Requirement: SettingsStore partial update
`SettingsStore` SHALL 提供 `updateSettings(partial: Partial<AppSettings>)` 方法，支持部分字段原子更新，复用 `readWritableSettings` + `writeAtomic` 模式。

#### Scenario: Partial update merges with existing
- **WHEN** 调用 `updateSettings({ videoQualityId: 74 })`
- **THEN** 仅 `videoQualityId` 变更为 `74`，其余字段保持原值，原子写入文件

#### Scenario: Invalid partial rejected
- **WHEN** 调用 `updateSettings({ taskRootPath: 123 })` 类型不匹配
- **THEN** 返回 `{ ok: false, code: 'INVALID_SETTING_VALUE' }`，文件不变
