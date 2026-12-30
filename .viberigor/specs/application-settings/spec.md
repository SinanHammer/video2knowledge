# application-settings Specification

## Purpose

定义应用级设置的首次选择、任务根目录校验、浏览器预设入口与自定义命名/删除入口、持久化格式以及损坏或版本过高文件的恢复行为，为所有任务目录提供经过验证的可写位置。

## Requirements

### Requirement: First run requires a valid task root
The application MUST NOT expose task creation until the user selects an absolute directory that the application can create and write within.

#### Scenario: User chooses writable directory
- **GIVEN** no task root has been configured
- **WHEN** the user chooses a writable absolute directory
- **THEN** settings persist with `schemaVersion: 1` and task creation becomes available

#### Scenario: User cancels the directory dialog
- **GIVEN** no task root has been configured
- **WHEN** the user cancels the directory chooser
- **THEN** no settings file is written and task creation remains unavailable

### Requirement: Task root is validated on save and startup
The application MUST validate that the configured task root exists and remains writable, and MUST preserve the last known-good settings when validation fails. While the configured task root is unavailable, task channels (`tasks:list`, `tasks:get`, `tasks:create`, `tasks:retry`, `tasks:cancelStage`, `tasks:deleteVideo`, `results:*`) MUST return `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` and the task panel MUST show a recoverable root-unavailable state while keeping the last loaded task list; application startup MUST skip task normalization instead of failing or creating another root.

#### Scenario: Configured directory is unavailable
- **GIVEN** settings contain an existing task root path
- **WHEN** that directory no longer exists or is not writable at startup
- **THEN** the application shows a recoverable root-unavailable state
- **AND** it does not silently create a different task root

#### Scenario: Task channels agree with settings on an unavailable root
- **GIVEN** the configured task root directory was deleted and `settings:get` reports `ROOT_UNAVAILABLE`
- **WHEN** the task panel requests `tasks:list` or another task channel
- **THEN** the channel returns `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` and the panel shows the root-unavailable state with a task-root selection control instead of an empty list

### Requirement: Default browser entries are persisted
The application MUST store two immutable default browser entries, `deepseek` and `yuanbao`, in `settings.json` and MUST allow custom HTTPS entries to be appended to `browserEntries` only when the user opts in. Custom entries MAY be given a user-defined `label` at creation and MAY be removed later, while the two defaults are immutable.

#### Scenario: Settings written for first time
- **GIVEN** no settings file exists
- **WHEN** the user completes task root selection
- **THEN** settings contain both default entry URLs and `lastOpened.entryId` null

#### Scenario: Custom entry is remembered and persisted
- **GIVEN** settings are valid and the browser panel has a custom HTTPS URL with remember enabled
- **WHEN** the user opens the custom site
- **THEN** an entry with a unique id, label, and HTTPS URL without fragment is appended after the two defaults and written atomically with `schemaVersion: 1`
- **AND** the label uses the user-provided custom name when present, otherwise the hostname

#### Scenario: Custom entry is removed and persisted
- **GIVEN** settings contain valid custom entries
- **WHEN** the user removes a custom entry by its id
- **THEN** only that entry is removed from `browserEntries` atomically
- **AND** if `lastOpened.entryId` pointed to it, `lastOpened.entryId` is set to null
- **AND** the two defaults remain first and other custom entries are unchanged

#### Scenario: Default entry removal is rejected
- **WHEN** a removal request targets `deepseek`, `yuanbao`, or an unknown id
- **THEN** `browserEntries` is unchanged and the request returns `{ ok: false }` without overwriting settings

#### Scenario: Custom entry is temporary
- **GIVEN** settings are valid and the browser panel has a custom HTTPS URL with remember disabled
- **WHEN** the user opens the custom site
- **THEN** `browserEntries` is unchanged and `lastOpened.entryId` is set to null

#### Scenario: Existing settings keep defaults and valid custom entries
- **GIVEN** `settings.json` contains only default entries, or includes valid custom entries, duplicate ids/hostnames, or invalid custom entries
- **WHEN** settings are loaded
- **THEN** the two defaults are always present first and valid custom entries are appended after them
- **AND** invalid or duplicate custom entries are ignored without rewriting the file on load

#### Scenario: Settings write paths keep custom entries
- **GIVEN** settings contain valid custom entries
- **WHEN** the task root is saved, `lastOpened` is updated, or a custom entry is saved
- **THEN** the rewritten `browserEntries` still contains the two defaults followed by the valid custom entries

#### Scenario: Settings that cannot be loaded are not overwritten
- **GIVEN** `settings.json` is corrupt or has a schema version newer than 1
- **WHEN** a browser action attempts to update `lastOpened` or save a custom entry
- **THEN** the original file remains unmodified and the action returns `SETTINGS_CORRUPT` or `SETTINGS_TOO_NEW`

#### Scenario: Unknown fields are preserved
- **GIVEN** `settings.json` contains unknown top-level fields
- **WHEN** settings are loaded or saved
- **THEN** those unknown fields are preserved in the written file

### Requirement: Corrupt settings are not silently replaced
If settings contain invalid JSON, the application MUST enter a recovery mode and MUST move the original file only after the user explicitly chooses to repair or reset.

#### Scenario: Corrupt settings file
- **GIVEN** `settings.json` cannot be parsed as JSON
- **WHEN** the application starts
- **THEN** the file remains unmodified
- **AND** the user sees a choice to cancel or explicitly reset settings

#### Scenario: Explicit reset of corrupt settings
- **GIVEN** corrupt settings are shown
- **WHEN** the user confirms reset
- **THEN** the original file is preserved as `settings.json.corrupt-<UTC timestamp>`
- **AND** a new valid settings file is created only after the user chooses a task root

### Requirement: Future settings versions are distinguished
If settings use a higher supported-version number than the application understands, the application MUST NOT treat the file as corrupt and MUST refuse to overwrite it.

#### Scenario: Settings schema version is too high
- **GIVEN** settings are valid JSON with `schemaVersion` greater than 1
- **WHEN** the application starts
- **THEN** the application shows an upgrade-required state
- **AND** the original settings file remains unmodified until the user explicitly chooses to reset it

### Requirement: Auto-delete video setting
The application SHALL provide a boolean setting `autoDeleteVideo` (default `false`, persisted in `settings.json` with `schemaVersion: 1`) that controls whether the current attempt's video file is automatically deleted when `results:validateAndComplete` succeeds. The setting SHALL be exposed via a fixed IPC channel `settings:setAutoDeleteVideo(enabled)` and a preload narrow method `setAutoDeleteVideo(enabled)`, both accepting only a boolean (non-boolean returns `INVALID_SETTING_VALUE`). The setting SHALL be editable from a top-bar "设置" menu (shown when settings load successfully) containing a toggle switch labeled "处理完成后自动删除视频" with description "开启后，任务通过结果校验时会自动删除当前视频；字幕、任务包和最终笔记会保留。". The menu SHALL use the same dropdown styling as the login panel (absolute positioning, white background, border, radius, max-height, `z-index: 40`, right-aligned). When settings load fails (corrupt/future-version/missing/root-unavailable), the normal settings menu SHALL NOT be shown (recovery UI takes over). Toggling the switch SHALL immediately persist the setting atomically via `writeAtomic`, preserving unknown fields, custom browser entries, and `lastOpened`; on save failure the UI SHALL restore the previous state and show the error code/message.

#### Scenario: Default setting is disabled
- **GIVEN** No `settings.json` or file without `autoDeleteVideo` field
- **WHEN** Application loads settings
- **THEN** `autoDeleteVideo` normalized to `false`, `settings:get` returns `{ok:true, value: {..., autoDeleteVideo: false, ...}}`

#### Scenario: Toggle persists setting
- **GIVEN** Settings loaded, `autoDeleteVideo: false`
- **WHEN** User toggles switch on in settings menu
- **THEN** `settings:setAutoDeleteVideo(true)` called, returns `{ok:true, value: {..., autoDeleteVideo: true, ...}}`, UI updates, `settings.json` written atomically with new value, unknown fields preserved

#### Scenario: Toggle failure restores UI
- **GIVEN** Settings loaded, `autoDeleteVideo: false`
- **WHEN** User toggles switch on but storage fails (e.g., `ROOT_UNAVAILABLE`)
- **THEN** UI shows error `${code}: ${message}`, checkbox restored to off, panel stays open, `settings.json` unchanged

#### Scenario: Invalid value rejected
- **WHEN** `settings:setAutoDeleteVideo` called with non-boolean (e.g., string `"true"`)
- **THEN** Returns `{ok:false, code: 'INVALID_SETTING_VALUE', message: '自动删除视频开关取值无效。'}`, no storage write

#### Scenario: Settings menu not shown in recovery states
- **GIVEN** Settings load status `corrupt`/`future-version`/`missing`/`root-unavailable`
- **WHEN** `renderApplication` called
- **THEN** `renderSettingsPanel` shown for recovery, no top-bar settings menu rendered
