# Tasks

## Checkpoint 1: Settings schema, storage, IPC, preload

### T1.1 Add `autoDeleteVideo` to `AppSettings` and normalize
- **Files**: `src/shared/settings-schema.ts`, `src/pipeline/settings-store.ts`
- **Steps**:
  1. Write failing test: `normalizeSettings` returns `autoDeleteVideo: false` for missing/non-boolean/undefined
  2. Add `autoDeleteVideo: boolean` to `AppSettings` interface
  3. In `normalizeSettings`, explicitly destructure `autoDeleteVideo`, return `typeof autoDeleteVideo === 'boolean' ? autoDeleteVideo : false`
  4. Ensure `saveTaskRoot` includes `autoDeleteVideo: existing?.autoDeleteVideo ?? false` in constructed object
  5. Run test to verify
- **Verify**: `npm test -- tests/integration/settings-store.test.ts -t "normalizeSettings autoDeleteVideo"`
- **Depends on**: None

### T1.2 Implement `SettingsStore.setAutoDeleteVideo`
- **Files**: `src/pipeline/settings-store.ts`
- **Steps**:
  1. Write failing tests: success returns `{ok:true, value: AppSettings}`, idempotent, preserves unknown fields/browserEntries/lastOpened, storage errors without overwrite, atomic write
  2. Implement `setAutoDeleteVideo(enabled: boolean)` using `readWritableSettings`, `sanitizeBrowserEntries`, `writeAtomic`
  3. Return type `SettingsSaveResult = {ok:true, value: AppSettings} | {ok:false, code: string, message?: string}`
  4. Run tests to verify
- **Verify**: `npm test -- tests/integration/settings-store.test.ts -t "setAutoDeleteVideo"`
- **Depends on**: T1.1

### T1.3 Add IPC channel `settings:setAutoDeleteVideo`
- **Files**: `src/main/ipc.ts`
- **Steps**:
  1. Write failing test in `ipc-security.test.ts`: channel in whitelist, non-boolean rejected, boolean calls store, remote origin rejected
  2. Register `settings:setAutoDeleteVideo` with `trusted` guard
  3. Validate `typeof enabled === 'boolean'`, else return `{ok:false, code: 'INVALID_SETTING_VALUE', message: '自动删除视频开关取值无效。'}`
  4. Call `settingsStore.setAutoDeleteVideo(enabled)` and return result
  5. Run test to verify
- **Verify**: `npm test -- tests/integration/ipc-security.test.ts -t "settings:setAutoDeleteVideo"`
- **Depends on**: T1.2

### T1.4 Add preload method `setAutoDeleteVideo`
- **Files**: `src/preload/index.ts`
- **Steps**:
  1. Write failing test: `createPreloadApi` keys include `setAutoDeleteVideo`, calls correct IPC, no generic invoke
  2. Add `setAutoDeleteVideo: (enabled: boolean) => ipc.invoke('settings:setAutoDeleteVideo', enabled)` to returned API
  3. Run test to verify
- **Verify**: `npm test -- tests/integration/ipc-security.test.ts -t "preload setAutoDeleteVideo"`
- **Depends on**: T1.3

### T1.5 Extend `SettingsApi` and sync all mocks
- **Files**: `src/renderer/settings-panel.ts`, `tests/unit/renderer-task-panel.test.ts`, `tests/unit/renderer-browser-panel.test.ts`
- **Steps**:
  1. Add `setAutoDeleteVideo(enabled: boolean): Promise<{ok:true, value: AppSettings} | {ok:false, code: string, message?: string}>` to `SettingsApi`
  2. Update all `getSettings` mocks (8 in task-panel, 1 in browser-panel) to include `autoDeleteVideo: false`
  3. Add `setAutoDeleteVideo` mock to all test fixtures (can return `Promise.resolve({ok:true, value: {..., autoDeleteVideo: enabled}})`)
  4. Run TypeScript compile and tests to verify
- **Verify**: `npm run typecheck` && `npm test -- tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts`
- **Depends on**: T1.4

## Checkpoint 2: Task orchestration cleanup and auto-delete

### T2.1 Extract video deletion helpers
- **Files**: `src/main/task-orchestration.ts`
- **Steps**:
  1. Write failing unit tests for `resolveCurrentAttemptVideo` and `removeCurrentAttemptVideo`
  2. Extract `resolveCurrentAttemptVideo(task, taskDir)` returning `{videoPath, absolute} | null` with same validation as `deleteVideo`
  3. Extract `removeCurrentAttemptVideo(task, taskDir)` returning `'deleted' | 'invalid' | 'failed'`, mutates `task` (sets `paths.video=null`, marks artifact `deleted`, updates `updatedAt`), no `updateTask` call
  4. Refactor `deleteVideo` to use helpers, verify behavior unchanged
  4. Run tests to verify
- **Verify**: `npm test -- tests/integration/task-orchestration.test.ts -t "video deletion helpers"`
- **Depends on**: None (can start in parallel with Checkpoint 1)

### T2.2 Add optional `loadSettings` to `TaskOrchestrationDeps`
- **Files**: `src/main/task-orchestration.ts`, `src/main/index.ts`
- **Steps**:
  1. Write failing test: `isAutoDeleteVideoEnabled` returns false when not injected, load fails, or ok:false; true only when ok:true && value.autoDeleteVideo===true
  2. Add optional `loadSettings?: () => Promise<SettingsLoadResult>` to `TaskOrchestrationDeps`
  3. Implement `isAutoDeleteVideoEnabled()` private method
  4. In `main/index.ts`, inject `() => settingsStore.load()` when constructing `TaskOrchestration`
  5. Run tests to verify
- **Verify**: `npm test -- tests/integration/task-orchestration.test.ts -t "isAutoDeleteVideoEnabled"`
- **Depends on**: T1.2, T2.1

### T2.3 Implement old attempt cleanup in `applyOutcomeSerial` material success
- **Files**: `src/main/task-orchestration.ts`
- **Steps**:
  1. Write failing integration tests: old dirs deleted, records removed, current preserved, non-attempt artifacts preserved, failure/cancel no cleanup, deletion failure retains dir/records
  2. Add `cleanupOldMaterialAttempts(task, currentDir)` private method:
     - Collect from artifacts: regex `/^source\/(attempt-\d+)(?:\/|$)/` on `artifact.path`
     - Collect from disk: `fs.readdir(taskDir/source, {withFileTypes:true})` filter directories matching `/^attempt-\d+$/`
     - Exclude `currentDir`, deduplicate
     - For each: `fs.rm(absolute, {recursive:true, force:true})`; success/not-exist → removed; error → retain
     - Filter `task.artifacts` to remove records matching removed dirs (same regex, exclude current)
  3. In `applyOutcomeSerial` material success branch (after `promoteArtifacts`/`resetDownstreamStages`, before `updateTask`): call `cleanupOldMaterialAttempts(task, attemptDirName(stage.attempt))`
  4. Ensure failure/cancel branches (`recordCancelCleanup`) do NOT call cleanup
  5. Run tests to verify
- **Verify**: `npm test -- tests/integration/task-orchestration.test.ts -t "cleanupOldMaterialAttempts"`
- **Depends on**: T2.1

### T2.4 Integrate auto-delete in `validateAndComplete` success path
- **Files**: `src/main/task-orchestration.ts`
- **Steps**:
  1. Write failing tests: enabled→deletes video, updates task; disabled→retains; already deleted→skips; settings read fail→treated as disabled; file delete fail→completion succeeds with video retained; updateTask fail→RESULT_WRITE_FAILED, video not restored
  2. In `validateAndComplete` `outcome.valid` branch, before `try { await this.deps.taskStore.updateTask(task) }`:
     - `if (await this.isAutoDeleteVideoEnabled()) { const result = this.removeCurrentAttemptVideo(task, taskDir); if (result !== 'deleted') { /* skip, task unchanged */ } }`
  3. Single `updateTask` persists completed state with deletion (if applied)
  4. On `updateTask` failure: `restoreFiles` (does NOT restore deleted video file), return `RESULT_WRITE_FAILED`
  5. Run tests to verify
- **Verify**: `npm test -- tests/integration/task-orchestration.test.ts tests/integration/task-recovery-flow.test.ts tests/integration/result-validation-flow.test.ts -t "autoDeleteVideo"`
- **Depends on**: T2.2, T2.1

### T2.5 Update `nextAttemptNumber` to handle cleaned artifacts
- **Files**: `src/main/task-orchestration.ts`
- **Steps**:
  1. Write failing test: after cleanup, `nextAttemptNumber` continues from `stage.attempt`, no reuse/jump
  2. Verify existing `nextAttemptNumber` logic (scans artifacts with `ATTEMPT_PATH_PATTERN` + disk) naturally works since old artifact records removed
  3. Run test to verify
- **Verify**: `npm test -- tests/integration/task-orchestration.test.ts -t "nextAttemptNumber after cleanup"`
- **Depends on**: T2.3

## Checkpoint 3: Renderer settings menu and result feedback

### T3.1 Create `src/renderer/settings-menu.ts` module
- **Files**: `src/renderer/settings-menu.ts` (new), `src/renderer/app.ts`, `src/renderer/styles.css`
- **Steps**:
  1. Write failing tests in new `tests/unit/renderer-settings-menu.test.ts`: initial state, open/close/Escape, toggle save/pending/success/failure, narrow container, text rendering
  2. Create `renderSettingsMenu(container, api, initialEnabled)` in new module:
     - Trigger button (`settings-toggle`, "设置", `aria-haspopup="dialog"`, `aria-expanded`, `aria-controls`)
     - Panel (`settings-menu`, `role="dialog"`, `aria-label="设置"`, initially hidden)
     - Panel content: title, close button (`settings-close`), toggle switch (`auto-delete-video`, `type="checkbox" role="switch"`), description (`auto-delete-video-description`), status (`settings-menu-status`, `role="status"`), error (`settings-menu-error`, `role="alert"`)
     - State: `savedEnabled`, `saving`, panel visibility
     - On toggle change: if different and not saving → disable, status "保存中…", call `api.setAutoDeleteVideo(desired)`
     - Success: update `savedEnabled`, checkbox, status "已保存", clear error
     - Failure: restore checkbox, clear status, show error `${code}: ${message}`
     - Escape/close: hide panel, focus trigger button
  3. In `app.ts` `renderApplication`: when `settings.ok`, mount `settings-panel-container` in `app-nav-actions` next to `loginContainer`, call `renderSettingsMenu`
  4. Add CSS for `.settings-panel-container` (position: relative) and `.settings-menu` (absolute, right:0, top:calc(100%+8px), width:min(360px,calc(100vw-24px)), max-height:calc(100vh-80px), overflow:auto, z-index:40)
  5. Run tests to verify
- **Verify**: `npm test -- tests/unit/renderer-settings-menu.test.ts` && `npm run lint`
- **Depends on**: T1.5

### T3.2 Update result button label and feedback rendering
- **Files**: `src/renderer/task-panel.ts`
- **Steps**:
  1. Write failing tests: button always "任务完成", validated shows success feedback, invalid shows error feedback near buttons, IPC failure shows feedback near buttons, deduplication, task switch clears feedback, draft preserved
  2. Change `result-validate` button textContent to always "任务完成"
  3. Add module-level `const resultFeedback = new Map<string, {code: string, message?: string}>()`
  4. In `callResultAction` on IPC failure: `resultFeedback.set(taskId, {code, message})`, `rerenderCurrentDetail(taskId)`
  5. In `openTask`: `resultFeedback.delete(oldTaskId)`
  6. In `renderResultDetail`:
     - Read `feedback = resultFeedback.get(taskId)`
     - Validated: render `result-feedback-success` with `result-complete-status` "任务已完成", `result-final-note`, `result-validation`; `resultFeedback.delete(taskId)`
     - Invalid/awaiting_result: render `result-feedback-error` with moved `result-error-code`/`message`/`retry-action`; retain `result-status`
     - Feedback exists: render `result-feedback-error` with `result-feedback-code`/`result-feedback-message`
     - Deduplication: if feedback exists and server error same code → use server nodes; else if feedback exists → show feedback container
  7. Run tests to verify
- **Verify**: `npm test -- tests/unit/renderer-task-panel.test.ts -t "result feedback"`
- **Depends on**: T1.5

### T3.3 Add CSS styles for settings menu and result feedback
- **Files**: `src/renderer/styles.css`
- **Steps**:
  1. Add `.settings-panel-container { position: relative; }`
  2. Add `.settings-menu` styles per T3.1
  3. Add `.result-feedback`, `.result-feedback-error`, `.result-feedback-success`, `.result-complete-status`, `.result-feedback-code`, `.result-feedback-message` using existing CSS variables
  4. Add `.result-actions` flex-wrap gap for button/feedback layout
  5. Run lint to verify
- **Verify**: `npm run lint` && visual check
- **Depends on**: T3.1, T3.2

## Phase 5: Full regression and verification

### T5.1 Run full test suite
- **Command**: `npm test -- --maxWorkers=1 --testTimeout=30000`
- **Verify**: All tests pass
- **Depends on**: T1.1-T3.3

### T5.2 Run lint and typecheck
- **Command**: `npm run lint` && `npm run typecheck`
- **Verify**: Exit code 0, no errors
- **Depends on**: T5.1

### T5.3 Build application
- **Command**: `npm run make`
- **Verify**: Build succeeds
- **Depends on**: T5.2

### T5.4 Spec consistency check
- **Files**: All four delta specs + formal specs
- **Verify**: Implementation matches delta specs (manual review + `vr-spec-verify` if available)
- **Depends on**: T5.3

### T5.5 Independent code review
- **Scope**: All changes from checkpoints 1-3
- **Verify**: `vr-code-review` - no CRITICAL issues
- **Depends on**: T5.4

## Phase 6: Sync formal specs

### T6.1 Sync `bili23-download` spec
- **Files**: `.viberigor/specs/bili23-download/spec.md`
- **Steps**: Update retry clause and scenario per delta.md
- **Verify**: Spec matches delta.md
- **Depends on**: T5.5

### T6.2 Sync `task-recovery` spec
- **Files**: `.viberigor/specs/task-recovery/spec.md`
- **Steps**: Update auto-delete semantics, cleanup semantics, UI per delta.md
- **Verify**: Spec matches delta.md
- **Depends on**: T5.5

### T6.3 Sync `application-settings` spec
- **Files**: `.viberigor/specs/application-settings/spec.md`
- **Steps**: Add autoDeleteVideo field, normalization, IPC, preload, UI scenarios per delta.md
- **Verify**: Spec matches delta.md
- **Depends on**: T5.5

### T6.4 Sync `result-validation` spec
- **Files**: `.viberigor/specs/result-validation/spec.md`
- **Steps**: Update button label, feedback, auto-delete integration per delta.md
- **Verify**: Spec matches delta.md
- **Depends on**: T5.5

### T6.5 Update related docs
- **Files**: `.viberigor/rules/project.md` (IPC/setting rules), `README.md` (if needed)
- **Verify**: Consistent with new behavior
- **Depends on**: T6.1-T6.4

## Phase 7: Archive and baseline

### T7.1 Write `knowledge.md`
- **Files**: `.viberigor/changes/task-cleanup-auto-delete-video/knowledge.md`
- **Steps**: Document key decisions, patterns, gotchas from implementation
- **Verify**: File created with substantive content
- **Depends on**: T6.5

### T7.2 Archive change directory
- **Command**: Move `.viberigor/changes/task-cleanup-auto-delete-video/` to `.viberigor/changes/archive/2026-12-30-task-cleanup-auto-delete-video/`
- **Verify**: Archived
- **Depends on**: T7.1

### T7.3 Refresh test baseline
- **Command**: Run build, typecheck, lint, full test
- **Files**: `.viberigor/artifacts/project/context/baseline.md`
- **Verify**: Updated with current commit results
- **Depends on**: T7.2

### T7.4 Close workflow segment
- **Files**: `.viberigor/state/workflow-state.md`
- **Steps**: Mark segment 39 complete, final commit
- **Verify**: Workflow state updated
- **Depends on**: T7.3