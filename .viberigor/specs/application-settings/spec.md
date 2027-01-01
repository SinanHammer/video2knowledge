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

### Requirement: Auto-delete settings by product type
The application SHALL provide four independent boolean settings — `autoDeleteVideo`, `autoDeleteSubtitles`, `autoDeletePackage`, `autoDeleteFinalNote` — each defaulting to `false`, persisted in `settings.json` with `schemaVersion: 1`. Each setting controls whether the corresponding product type is automatically deleted when `results:validateAndComplete` succeeds: 视频 deletes the current attempt's video file, 字幕 deletes the current attempt's subtitle file, 任务包 deletes the current `package` directory, 最终笔记 deletes the auto-generated `notes/final.md` (the user draft `result/user-result.md` is never auto-deleted). Each removal is best-effort: a failed or invalid deletion keeps the product on disk and does not fail validation. The settings SHALL be exposed via a fixed IPC channel `settings:setAutoDeleteSettings(partial)` and a preload narrow method `setAutoDeleteSettings(partial)`, both accepting a partial object containing any subset of the four boolean fields (non-boolean values return `INVALID_SETTING_VALUE`; fields not present in the partial are preserved); unknown keys return `INVALID_SETTING_VALUE`. `settings:update` MUST reject all four auto-delete fields (dedicated channels only). The settings SHALL be editable from the settings panel's "general" page as a multi-select dropdown with options 视频/字幕/任务包/最终笔记. Toggling options SHALL immediately persist via `writeAtomic`, preserving existing fields (`taskRootPath`, custom browser entries, `lastOpened` and other known settings) in the written file; on save failure the UI SHALL show the error code/message and keep the file unchanged. The legacy `settings:setAutoDeleteVideo(enabled)` IPC channel and `setAutoDeleteVideo(enabled)` preload method SHALL remain available for backward compatibility but are no longer used by the settings panel UI. When settings load fails (corrupt/future-version/missing/root-unavailable), the panel SHALL show the recovery UI instead of the normal settings panel. The "advanced" page SHALL additionally provide three string settings — `asrPythonPath`, `asrModel`, `asrLanguage` — all defaulting to `''` (and normalized to `''` when absent from legacy files), editable through `settings:update` with string validation (non-strings return `INVALID_SETTING_VALUE` without writing), persisted with `schemaVersion: 1`, and included in both page and full resets.

#### Scenario: Default settings have all four disabled
- **GIVEN** No `settings.json` or file without the four auto-delete fields
- **WHEN** Application loads settings
- **THEN** all four fields normalized to `false`, `settings:get` returns `{ok:true, value: {..., autoDeleteVideo: false, autoDeleteSubtitles: false, autoDeletePackage: false, autoDeleteFinalNote: false, ...}}`

#### Scenario: Partial update preserves unspecified fields
- **GIVEN** Settings loaded with `autoDeleteVideo: true`, `autoDeleteSubtitles: false`, `autoDeletePackage: false`, `autoDeleteFinalNote: false`
- **WHEN** `settings:setAutoDeleteSettings({ autoDeleteSubtitles: true })` is called
- **THEN** only `autoDeleteSubtitles` changes to `true`, the other three fields remain unchanged, `settings.json` written atomically

#### Scenario: Invalid value rejected
- **WHEN** `settings:setAutoDeleteSettings` is called with a non-boolean value for any field (e.g., `{ autoDeleteVideo: "true" }`) or an unknown key
- **THEN** Returns `{ok:false, code: 'INVALID_SETTING_VALUE'}`, no storage write

#### Scenario: Validation success deletes only enabled product types
- **GIVEN** `autoDeleteVideo` and `autoDeleteSubtitles` enabled, the other two disabled, and a task passes `results:validateAndComplete`
- **WHEN** Validation succeeds
- **THEN** the current attempt's video and subtitle files are deleted, their artifact records marked `deleted`, `paths.video`/`paths.subtitle` and the subtitle struct cleared
- **AND** the `package` directory and `notes/final.md` remain on disk with their paths unchanged

#### Scenario: Deletion failure keeps the product
- **GIVEN** `autoDeleteVideo` enabled and the video file cannot be removed at validation time
- **WHEN** `results:validateAndComplete` succeeds otherwise
- **THEN** the task still completes successfully and the video file remains on disk

#### Scenario: Legacy IPC still works
- **WHEN** `settings:setAutoDeleteVideo(true)` is called (legacy channel)
- **THEN** `autoDeleteVideo` is set to `true`, other three fields unchanged, returns `{ok:true, value: {...}}`

#### Scenario: Settings menu not shown in recovery states
- **GIVEN** Settings load status `corrupt`/`future-version`/`missing`/`root-unavailable`
- **WHEN** `renderApplication` called
- **THEN** `renderSettingsPanel` shown for recovery, no top-bar settings menu rendered

#### Scenario: FunASR advanced settings are saved and reset
- **GIVEN** a valid `settings.json` without any `asr*` fields
- **WHEN** the advanced page loads, the user fills `asrPythonPath`, `asrModel` and `asrLanguage`, and later clicks "重置本页为默认"
- **THEN** `settings:get` initially returns `''` for all three fields, saves each valid string atomically while preserving `taskRootPath`, custom browser entries, `lastOpened` and other known settings, rejects non-strings with `INVALID_SETTING_VALUE` without writing, and resets all three to `''` on page or full reset
