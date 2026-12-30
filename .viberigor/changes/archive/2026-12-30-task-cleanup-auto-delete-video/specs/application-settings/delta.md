# application-settings Delta Spec

## Change Summary

新增「处理完成后自动删除视频」开关（`autoDeleteVideo`），默认关闭，持久化到 `settings.json`（保持 `schemaVersion: 1`），通过固定 IPC 通道 `settings:setAutoDeleteVideo(enabled)` 与 preload 窄方法修改，顶栏「设置」菜单提供开关 UI。

## Modified Requirements

### Requirement: Settings schema includes auto-delete video flag (new)

The `AppSettings` interface SHALL include a new field `autoDeleteVideo: boolean` with default `false`. The `schemaVersion` remains `1`.

### Requirement: Auto-delete video setting normalization (new)

`normalizeSettings` SHALL coerce `autoDeleteVideo` to boolean: `typeof v === 'boolean' ? v : false`. Unknown fields continue to be preserved and passed through. Loading settings does not write to disk.

### Requirement: Auto-delete video setting persistence (new)

`SettingsStore` SHALL provide `setAutoDeleteVideo(enabled: boolean): Promise<SettingsSaveResult>` where `SettingsSaveResult = {ok:true, value: AppSettings} | {ok:false, code: string, message?: string}`. Implementation:
- Reads writable settings via `readWritableSettings()` (returns error for corrupt/too-new/missing/root-unavailable without overwriting)
- If current value equals `enabled`, returns `{ok:true, value: settings}` without rewriting (after writability check)
- Otherwise constructs `{...settings, browserEntries: sanitized, lastOpened: {...}, autoDeleteVideo: enabled}` and writes atomically via `writeAtomic`
- Preserves unknown fields, custom browser entries, and `lastOpened`

### Requirement: Fixed IPC channel for auto-delete video setting (new)

`ipcMain.handle('settings:setAutoDeleteVideo', trusted(event, (enabled) => ...))` SHALL:
- Accept only from trusted origin (`app://video2knowledge`)
- Validate `typeof enabled === 'boolean'`, else return `{ok:false, code: 'INVALID_SETTING_VALUE', message: '自动删除视频开关取值无效。'}`
- Call `settingsStore.setAutoDeleteVideo(enabled)` and return its result
- Propagate storage errors (`SETTINGS_CORRUPT`, `SETTINGS_TOO_NEW`, `SETTINGS_MISSING`, `ROOT_UNAVAILABLE`)

### Requirement: Preload narrow method for auto-delete video setting (new)

`preload` SHALL expose `setAutoDeleteVideo: (enabled: boolean) => ipc.invoke('settings:setAutoDeleteVideo', enabled)`. No generic invoke exposed. Security whitelist and preload key array updated.

### Requirement: Settings menu entry and toggle UI (new)

When settings load successfully (`settings.ok`), the top bar `app-nav-actions` SHALL show a "设置" button opening a dropdown panel (reusing login panel styling: absolute positioning, white background, border, radius, max-height, `z-index: 40`, right-aligned). The panel SHALL contain:
- Title "设置"
- Close button
- Toggle switch: `<label><input type="checkbox" role="switch"> 处理完成后自动删除视频</label>` with description "开启后，任务通过结果校验时会自动删除当前视频；字幕、任务包和最终笔记会保留。"
- Status area (`role="status"`) and error area (`role="alert"`)
- Initial state from loaded `settings.value.autoDeleteVideo`
- On toggle: disabled during save, shows "保存中…", on success updates checkbox and shows "已保存", on failure restores checkbox and shows error; panel stays open
- Keyboard accessible: `Escape` closes panel and returns focus to trigger button
- First-run/corrupt/future-version/root-unavailable states continue to use existing `renderSettingsPanel` recovery UI; no normal settings menu shown

## Modified Scenarios

### Scenario: Default setting is disabled (new)

- **GIVEN** No `settings.json` or file without `autoDeleteVideo` field
- **WHEN** Application loads settings
- **THEN** `autoDeleteVideo` normalized to `false`, `settings:get` returns `{ok:true, value: {..., autoDeleteVideo: false, ...}}`

### Scenario: Toggle persists setting (new)

- **GIVEN** Settings loaded, `autoDeleteVideo: false`
- **WHEN** User toggles switch on in settings menu
- **THEN** `settings:setAutoDeleteVideo(true)` called, returns `{ok:true, value: {..., autoDeleteVideo: true, ...}}`, UI updates, `settings.json` written atomically with new value, unknown fields preserved

### Scenario: Toggle failure restores UI (new)

- **GIVEN** Settings loaded, `autoDeleteVideo: false`
- **WHEN** User toggles switch on but storage fails (e.g., `ROOT_UNAVAILABLE`)
- **THEN** UI shows error `${code}: ${message}`, checkbox restored to off, panel stays open, `settings.json` unchanged

### Scenario: Invalid value rejected (new)

- **WHEN** `settings:setAutoDeleteVideo` called with non-boolean (e.g., string `"true"`)
- **THEN** Returns `{ok:false, code: 'INVALID_SETTING_VALUE', message: '自动删除视频开关取值无效。'}`, no storage write

### Scenario: Corrupt/future-version settings protection (unchanged)

- **GIVEN** `settings.json` corrupt or `schemaVersion > 1`
- **WHEN** Any settings save operation attempted
- **THEN** Returns corresponding error (`SETTINGS_CORRUPT`/`SETTINGS_TOO_NEW`), file not overwritten

### Scenario: Settings menu not shown in recovery states (unchanged)

- **GIVEN** Settings load status `corrupt`/`future-version`/`missing`/`root-unavailable`
- **WHEN** `renderApplication` called
- **THEN** `renderSettingsPanel` shown for recovery, no top-bar settings menu rendered

## Unchanged Behavior

- `schemaVersion: 1` unchanged
- `taskRootPath`, `browserEntries`, `lastOpened` fields and their persistence logic
- `saveTaskRoot`, `upsertBrowserEntry`, `removeBrowserEntry`, `updateLastOpened` behavior (they spread normalized settings, preserving `autoDeleteVideo`)
- Unknown fields pass-through on load and save
- Atomic write via `writeAtomic`
- Existing IPC channels: `settings:get`, `settings:chooseTaskRoot`, `settings:repairCorrupt`, `settings:archiveFutureVersion`
- Existing preload methods for above channels
- Recovery UI for corrupt/future-version/missing/root-unavailable