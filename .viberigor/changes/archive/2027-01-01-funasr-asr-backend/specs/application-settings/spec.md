# Spec Delta

## MODIFIED Requirements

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
