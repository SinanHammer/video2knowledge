# Tasks

## T1: Schema and data model

### T1.1 Add three new auto-delete fields to AppSettings
- **Files**: `src/shared/settings-schema.ts`
- **Steps**:
  1. Write failing test: `tests/unit/settings-schema.test.ts` — `AppSettings` interface includes `autoDeleteSubtitles`, `autoDeletePackage`, `autoDeleteFinalNote` as boolean fields
  2. Add `autoDeleteSubtitles: boolean`, `autoDeletePackage: boolean`, `autoDeleteFinalNote: boolean` to `AppSettings` interface
- **Verify**: `npm test -- tests/unit/settings-schema.test.ts` passes; `npm run typecheck` exits 0

### T1.2 Update normalizeSettings to parse new fields
- **Files**: `src/pipeline/settings-store.ts`
- **Steps**:
  1. Write failing test: `tests/integration/settings-store.test.ts` — `normalizeSettings` returns `false` for missing/non-boolean `autoDeleteSubtitles`, `autoDeletePackage`, `autoDeleteFinalNote`
  2. In `normalizeSettings()`, destructure `autoDeleteSubtitles`, `autoDeletePackage`, `autoDeleteFinalNote` from `raw`
  3. Add parsed values to return object: `autoDeleteSubtitles: typeof autoDeleteSubtitles === 'boolean' ? autoDeleteSubtitles : false`, etc.
- **Verify**: `npm test -- tests/integration/settings-store.test.ts` passes; `npm run typecheck` exits 0

### T1.3 Update saveTaskRoot to preserve new fields
- **Files**: `src/pipeline/settings-store.ts`
- **Steps**:
  1. Write failing test: `tests/integration/settings-store.test.ts` — `saveTaskRoot` preserves `autoDeleteSubtitles`, `autoDeletePackage`, `autoDeleteFinalNote` from existing settings
  2. In `saveTaskRoot()`, add `autoDeleteSubtitles`, `autoDeletePackage`, `autoDeleteFinalNote` to the settings object, defaulting to `false` when `existing` is undefined
- **Verify**: `npm test -- tests/integration/settings-store.test.ts` passes

## T2: Store and IPC

### T2.1 Add setAutoDeleteSettings method to SettingsStore
- **Files**: `src/pipeline/settings-store.ts`
- **Steps**:
  1. Write failing test: `tests/integration/settings-store.test.ts` — `setAutoDeleteSettings` supports partial update, preserves unspecified fields, atomically writes
  2. Add `setAutoDeleteSettings(partial: Partial<{ autoDeleteVideo: boolean; autoDeleteSubtitles: boolean; autoDeletePackage: boolean; autoDeleteFinalNote: boolean }>)` method
  3. Validate each provided field is boolean; reject non-boolean with `INVALID_SETTING_VALUE`
  4. Merge with existing settings, only updating provided fields
  5. Write atomically via `writeAtomic`
- **Verify**: `npm test -- tests/integration/settings-store.test.ts` passes

### T2.2 Register setAutoDeleteSettings IPC channel
- **Files**: `src/main/ipc.ts`
- **Steps**:
  1. Write failing test: `tests/integration/settings-flow.test.ts` — `settings:setAutoDeleteSettings` IPC channel works
  2. Add `settings:setAutoDeleteSettings` IPC handler that calls `settingsStore.setAutoDeleteSettings(partial)`
  3. Validate input is a plain object with boolean values for provided keys
- **Verify**: `npm test -- tests/integration/settings-flow.test.ts` passes

### T2.3 Add setAutoDeleteSettings to preload
- **Files**: `src/preload/index.ts`
- **Steps**:
  1. Write failing test: `tests/unit/preload.test.ts` — `setAutoDeleteSettings` invokes `settings:setAutoDeleteSettings` IPC
  2. Add `setAutoDeleteSettings: (partial: Record<string, unknown>) => ipc.invoke('settings:setAutoDeleteSettings', partial)` to `createPreloadApi`
- **Verify**: `npm test -- tests/unit/preload.test.ts` passes

### T2.4 Update updateSettings reject list
- **Files**: `src/pipeline/settings-store.ts`
- **Steps**:
  1. Write failing test: `tests/integration/settings-store.test.ts` — `updateSettings` rejects `autoDeleteSubtitles`, `autoDeletePackage`, `autoDeleteFinalNote`
  2. Add `autoDeleteSubtitles`, `autoDeletePackage`, `autoDeleteFinalNote` to the reject check alongside `autoDeleteVideo`
- **Verify**: `npm test -- tests/integration/settings-store.test.ts` passes

## T3: Renderer UI

### T3.1 Add task root path field to general page
- **Files**: `src/renderer/settings-panel.ts`, `src/renderer/styles.css`
- **Steps**:
  1. Write failing test: `tests/unit/renderer-settings-panel.test.ts` — general page shows task root path field with choose button
  2. In `renderGeneralPage()`, add a field row at the top: label "任务根目录", read-only text span showing `current.taskRootPath`, and a "选择" button
  3. Button click calls `api.chooseTaskRoot()`, on success refreshes the path text
  4. Add `.settings-task-root` styles for the path text and button layout
- **Verify**: `npm test -- tests/unit/renderer-settings-panel.test.ts` passes

### T3.2 Replace auto-delete switch with multi-select dropdown
- **Files**: `src/renderer/settings-panel.ts`, `src/renderer/styles.css`
- **Steps**:
  1. Write failing test: `tests/unit/renderer-settings-panel.test.ts` — auto-delete multi-select dropdown maps to four boolean fields
  2. In `renderGeneralPage()`, replace `switchRow` with a `fieldRow` containing a `<select multiple>` element
  3. Options: 视频→`autoDeleteVideo`, 字幕→`autoDeleteSubtitles`, 任务包→`autoDeletePackage`, 最终笔记→`autoDeleteFinalNote`
  4. On change, collect selected options, build partial object, call `api.setAutoDeleteSettings(partial)`
  5. Add `.settings-field-controls select[multiple]` styles (min-width, max-height for dropdown)
- **Verify**: `npm test -- tests/unit/renderer-settings-panel.test.ts` passes

### T3.3 Fix switch field layout
- **Files**: `src/renderer/styles.css`
- **Steps**:
  1. Write failing test: visual check (CSS) — `.settings-switch-field` is a flex container with `justify-content: space-between`
  2. Change `.settings-switch-field` to `display: flex; align-items: center; justify-content: space-between`
  3. Remove `margin-left: auto` from `.settings-switch-field .settings-default-hint` (now handled by flex container)
  4. Ensure `.settings-switch-label` keeps its existing `display: flex; align-items: center` for internal checkbox+text+description layout
- **Verify**: `npm run lint` exits 0; visual inspection confirms hint right-aligned

### T3.4 Update SettingsApi interface
- **Files**: `src/renderer/settings-panel.ts`
- **Steps**:
  1. Add `setAutoDeleteSettings(partial: Partial<{ autoDeleteVideo: boolean; autoDeleteSubtitles: boolean; autoDeletePackage: boolean; autoDeleteFinalNote: boolean }>)` to `SettingsApi` interface
  2. Update `makeApi` mock in test file to include `setAutoDeleteSettings`
- **Verify**: `npm run typecheck` exits 0

## T4: Task orchestration

### T4.1 Add isAutoDelete methods for new product types
- **Files**: `src/main/task-orchestration.ts`
- **Steps**:
  1. Write failing test: `tests/unit/task-orchestration.test.ts` — `isAutoDeleteSubtitlesEnabled`, `isAutoDeletePackageEnabled`, `isAutoDeleteFinalNoteEnabled` return correct values
  2. Add `isAutoDeleteSubtitlesEnabled()`, `isAutoDeletePackageEnabled()`, `isAutoDeleteFinalNoteEnabled()` methods
  3. Each method reads settings and checks the corresponding field
- **Verify**: `npm test -- tests/unit/task-orchestration.test.ts` passes

## T5: Tests

### T5.1 Update existing settings panel tests
- **Files**: `tests/unit/renderer-settings-panel.test.ts`
- **Steps**:
  1. Update `makeSettings` to include `autoDeleteSubtitles: false`, `autoDeletePackage: false`, `autoDeleteFinalNote: false`
  2. Update `makeApi` mock to include `setAutoDeleteSettings`
  3. Update auto-delete test: replace checkbox toggle assertion with multi-select dropdown assertion
  4. Add test for task root path field rendering and choose button
  5. Add test for multi-select dropdown mapping to four fields
  6. Add test for partial update via `setAutoDeleteSettings`
- **Verify**: `npm test -- tests/unit/renderer-settings-panel.test.ts` passes

### T5.2 Full regression
- **Files**: all
- **Steps**:
  1. Run `npm test` (full suite)
  2. Run `npm run lint`
  3. Run `npm run typecheck`
  4. Run `npm run make`
- **Verify**: All exit 0; no new failures vs baseline

## T6: Documentation

### T6.1 Sync formal specs
- **Files**: `.vigerigor/specs/application-settings/spec.md`, `.vigerigor/specs/settings-management/spec.md`
- **Steps**:
  1. Update `application-settings/spec.md`: expand auto-delete requirement to four product types, add `setAutoDeleteSettings` IPC
  2. Update `settings-management/spec.md`: add task root field requirement, switch layout requirement, auto-delete by product type requirement
- **Verify**: Specs reflect all new requirements and scenarios

### T6.2 Update PRD and architecture docs
- **Files**: `.viberigor/artifacts/project/product/prd.md`, `.viberigor/artifacts/project/architecture/architecture.md`
- **Steps**:
  1. Add new requirements to PRD (auto-delete by product type, task root in settings panel)
  2. Update architecture doc to reflect new IPC channel and settings fields
- **Verify**: Docs consistent with code

## Task Dependencies

```
T1.1 → T1.2 → T1.3
T1.2 → T2.1 → T2.2 → T2.3
T1.3 → T2.4
T2.1 → T3.4
T2.2 → T3.4
T3.1 → T3.2 → T3.3
T4.1 (parallel with T3)
T5.1 (after T3)
T5.2 (after all)
T6.1 (after all)
T6.2 (after all)
```

## Checkpoints

- **CP1** (after T1.1–T1.3): Schema and normalization updated, `typecheck` passes
- **CP2** (after T2.1–T2.4): Store and IPC methods ready, integration tests pass
- **CP3** (after T3.1–T3.4): Renderer UI complete, settings panel tests pass
- **CP4** (after T4.1, T5.1, T5.2): Full regression, all tests pass
- **CP5** (after T6.1, T6.2): Docs synced, ready for review