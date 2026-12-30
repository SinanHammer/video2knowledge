# application-settings Specification Changes

## Modified Requirements

### Requirement: Auto-delete video setting (MODIFIED — expanded to four product types)

The application SHALL provide four independent boolean settings — `autoDeleteVideo`, `autoDeleteSubtitles`, `autoDeletePackage`, `autoDeleteFinalNote` — each defaulting to `false`, persisted in `settings.json` with `schemaVersion: 1`. Each setting controls whether the corresponding product type is automatically deleted when `results:validateAndComplete` succeeds. The settings SHALL be exposed via a fixed IPC channel `settings:setAutoDeleteSettings(partial)` and a preload narrow method `setAutoDeleteSettings(partial)`, both accepting a partial object containing any subset of the four boolean fields. Non-boolean values for any field return `INVALID_SETTING_VALUE`. Fields not present in the partial are preserved. The settings SHALL be editable from the settings panel's "general" page as a multi-select dropdown with options for each product type. Toggling options SHALL immediately persist via `writeAtomic`, preserving unknown fields, custom browser entries, and `lastOpened`; on save failure the UI SHALL restore the previous state and show the error code/message.

The legacy `settings:setAutoDeleteVideo(enabled)` IPC channel and `setAutoDeleteVideo(enabled)` preload method SHALL remain available for backward compatibility but are no longer used by the settings panel UI.

#### Scenario: Default settings have all four disabled
- **GIVEN** No `settings.json` or file without the four auto-delete fields
- **WHEN** Application loads settings
- **THEN** all four fields normalized to `false`, `settings:get` returns `{ok:true, value: {..., autoDeleteVideo: false, autoDeleteSubtitles: false, autoDeletePackage: false, autoDeleteFinalNote: false, ...}}`

#### Scenario: Partial update preserves unspecified fields
- **GIVEN** Settings loaded with `autoDeleteVideo: true`, `autoDeleteSubtitles: false`, `autoDeletePackage: false`, `autoDeleteFinalNote: false`
- **WHEN** `settings:setAutoDeleteSettings({ autoDeleteSubtitles: true })` is called
- **THEN** only `autoDeleteSubtitles` changes to `true`, the other three fields remain unchanged, `settings.json` written atomically

#### Scenario: Invalid value rejected
- **WHEN** `settings:setAutoDeleteSettings` called with a non-boolean value for any field (e.g., `{ autoDeleteVideo: "true" }`)
- **THEN** Returns `{ok:false, code: 'INVALID_SETTING_VALUE', message: '自动删除设置取值无效。'}`, no storage write

#### Scenario: Legacy IPC still works
- **WHEN** `settings:setAutoDeleteVideo(true)` is called (legacy channel)
- **THEN** `autoDeleteVideo` is set to `true`, other three fields unchanged, returns `{ok:true, value: {...}}`