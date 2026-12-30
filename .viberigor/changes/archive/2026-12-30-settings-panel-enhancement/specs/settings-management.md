# settings-management Specification Changes

## Modified Requirements

### Requirement: Settings management UI entry and panel (MODIFIED)

The settings panel SHALL provide a task root path field at the top of the "general" page, displaying the current path as read-only text with a "选择" (Choose) button that invokes `chooseTaskRoot` to change the task root.

#### Scenario: Task root field shown at top of general page
- **WHEN** 用户打开设置面板并切换到「常规」页
- **THEN** 页面顶部显示「任务根目录」字段，包含当前路径文本（只读）和「选择」按钮

#### Scenario: Choose task root from settings panel
- **WHEN** 用户在常规页点击「任务根目录」字段的「选择」按钮
- **THEN** 调用 `api.chooseTaskRoot()`，成功后路径文本刷新为新值，面板保持打开

#### Scenario: Task root choose fails
- **WHEN** 用户点击「选择」但目录选择被取消或路径不可写
- **THEN** 路径文本保持原值，显示错误状态信息

### Requirement: Switch field layout (MODIFIED)

The switch row layout SHALL use a flex container so that the label (checkbox + label text + description) is left-aligned and the default hint (e.g., "默认：关闭") is right-aligned.

#### Scenario: Switch default hint is right-aligned
- **WHEN** 设置面板中显示任意开关行（如「记住界面状态」）
- **THEN** label 区域左对齐，`defaultHint` 右对齐，与普通字段的 `.settings-field-controls` 布局一致

## New Requirements

### Requirement: Auto-delete by product type

The application SHALL provide four independent boolean settings — `autoDeleteVideo`, `autoDeleteSubtitles`, `autoDeletePackage`, `autoDeleteFinalNote` — each defaulting to `false`, persisted in `settings.json` with `schemaVersion: 1`. These settings control whether the corresponding product type is automatically deleted when `results:validateAndComplete` succeeds. The settings SHALL be exposed via a fixed IPC channel `settings:setAutoDeleteSettings(partial)` and a preload narrow method `setAutoDeleteSettings(partial)`, both accepting a partial object containing any subset of the four boolean fields (non-boolean values return `INVALID_SETTING_VALUE`; fields not present in the partial are preserved). The settings SHALL be editable from the settings panel's "general" page as a multi-select dropdown with options for each product type: 视频 (video), 字幕 (subtitles), 任务包 (package), 最终笔记 (final note). Toggling options SHALL immediately persist via `writeAtomic`, preserving unknown fields, custom browser entries, and `lastOpened`; on save failure the UI SHALL restore the previous state and show the error code/message.

#### Scenario: Default settings have all four disabled
- **GIVEN** No `settings.json` or file without the four auto-delete fields
- **WHEN** Application loads settings
- **THEN** all four fields normalized to `false`, `settings:get` returns `{ok:true, value: {..., autoDeleteVideo: false, autoDeleteSubtitles: false, autoDeletePackage: false, autoDeleteFinalNote: false, ...}}`

#### Scenario: Partial update preserves unspecified fields
- **GIVEN** Settings loaded with `autoDeleteVideo: true`, `autoDeleteSubtitles: false`, `autoDeletePackage: false`, `autoDeleteFinalNote: false`
- **WHEN** `settings:setAutoDeleteSettings({ autoDeleteSubtitles: true })` is called
- **THEN** only `autoDeleteSubtitles` changes to `true`, the other three fields remain unchanged, `settings.json` written atomically

#### Scenario: Multi-select dropdown reflects current settings
- **GIVEN** Settings loaded with `autoDeleteVideo: true`, `autoDeleteSubtitles: false`, `autoDeletePackage: true`, `autoDeleteFinalNote: false`
- **WHEN** User opens the auto-delete multi-select dropdown in the settings panel
- **THEN** 视频 and 任务包 options are selected, 字幕 and 最终笔记 options are not selected

#### Scenario: Changing dropdown updates settings
- **GIVEN** Settings loaded, user opens the auto-delete dropdown and toggles 字幕 on
- **WHEN** User closes the dropdown (or selection changes)
- **THEN** `settings:setAutoDeleteSettings({ autoDeleteSubtitles: true })` called, returns `{ok:true, value: {...}}`, UI updates, `settings.json` written atomically

#### Scenario: Invalid value rejected
- **WHEN** `settings:setAutoDeleteSettings` called with a non-boolean value for any field (e.g., `{ autoDeleteVideo: "true" }`)
- **THEN** Returns `{ok:false, code: 'INVALID_SETTING_VALUE', message: '自动删除设置取值无效。'}`, no storage write

#### Scenario: Settings menu not shown in recovery states
- **GIVEN** Settings load status `corrupt`/`future-version`/`missing`/`root-unavailable`
- **WHEN** `renderApplication` called
- **THEN** `renderSettingsPanel` shown for recovery, no top-bar settings menu rendered