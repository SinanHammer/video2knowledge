# Tasks

## 1. Settings schema, store and advanced page

- [x] 1.1 Extend settings schema and normalization with `asrPythonPath`, `asrModel`, `asrLanguage`
  - Depends on: None
  - Files: `src/shared/settings-schema.ts`, `src/pipeline/settings-store.ts`, `tests/unit/settings-schema.test.ts`, `tests/unit/settings-store.test.ts`
  - Steps: write failing tests asserting default empty strings for legacy settings and preservation on save; add three required string fields to `AppSettings`, normalize them (missing → `''`) in `normalizeSettings` and `saveTaskRoot` default construction, validate as strings and add to `allowedKeys` in `updateSettings`.
  - Verify: `npx vitest run tests/unit/settings-schema.test.ts tests/unit/settings-store.test.ts` (12 passed)

- [x] 1.2 Add FunASR fields to the advanced settings page and resets
  - Depends on: 1.1
  - Files: `src/renderer/settings-panel.ts`, `tests/unit/renderer-settings-panel.test.ts`
  - Steps: write failing tests for three `settings-asr-*` inputs, immediate `settings:update` persistence and reset-to-empty behavior; extend `PAGE_DEFAULTS.advanced` with the three empty strings and render the fields in `renderAdvancedPage`.
  - Verify: `npx vitest run tests/unit/renderer-settings-panel.test.ts` (11 passed)

- [x] 1.3 Verify settings IPC and preload compatibility
  - Depends on: 1.1, 1.2
  - Files: `tests/integration/settings-flow.test.ts`, `tests/integration/ipc-security.test.ts`
  - Steps: add assertions for the three fields via `settings:update` and rejection of non-string values; keep the existing settings preload methods unchanged (the only new preload method is the task transcription method added in task 4.2).
  - Verify: `npx vitest run tests/integration/settings-flow.test.ts tests/integration/ipc-security.test.ts` (34 passed in task 1.3 run; `ipc-security.test.ts` expanded in task 4.2 to 26 passed)

## 2. FunASR error contracts, installer and caption CLI

- [x] 2.1 Add ASR error codes and update subtitle retry messages
  - Depends on: None
  - Files: `src/shared/evidence-contracts.ts`, `tests/unit/evidence-contracts.test.ts`
  - Steps: write failing tests for `ASR_ENV_MISSING`, `ASR_FAILED`, `ASR_TIMEOUT`, `ASR_VIDEO_MISSING` (stable `needsUser` codes, fixed messages without absolute paths or stderr); update `SUBTITLE_NO_TRACKS` / `SUBTITLE_NO_AVAILABLE` retryAction to mention manual `.srt` placement and optional local FunASR transcription without "MVP 不执行 ASR 转写".
  - Verify: `npx vitest run tests/unit/evidence-contracts.test.ts` (6 passed)

- [x] 2.2 Create `scripts/setup_models.sh` and `scripts/asr_caption.py`
  - Depends on: 2.1
  - Files: `scripts/setup_models.sh`, `scripts/asr_caption.py`, `tests/unit/funasr-caption-cli.test.ts`
  - Steps: add `.venv-funasr` installer supporting `--with-funasr` (Python 3.10+ check, venv creation, `funasr` install, SenseVoice-Small download) and caption CLI accepting `--video`, `--out-dir`, `--language`, `--asr-backend funasr`, `--model` that writes UTF-8 `subtitles.srt` atomically without printing success text to stdout; add Vitest tests that spawn the CLI with Python 3.8 to check argument validation/`--help` and stub the FunASR backend via `--backend-module` to verify SRT formatting (no real model download in unit tests). AC1/AC2 real-install and real Chinese speech verification are manual user acceptance items.
  - Verify: `npx vitest run tests/unit/funasr-caption-cli.test.ts` (4 passed); `& 'D:\Git\bin\sh.exe' -c 'bash scripts/setup_models.sh --help'` (exit 0, no network install)

## 3. Caption client and worker job

- [x] 3.1 Implement `FunAsrCaptionClient` environment probe and path resolution
  - Depends on: 2.1, 2.2
  - Files: `src/pipeline/funasr-caption-client.ts`, `tests/unit/funasr-caption-client.test.ts`
  - Steps: write failing tests for default/custom Python executable resolution, non-empty-string fallback, Windows/POSIX default venv path, missing executable/script (`ASR_ENV_MISSING`), and exposed `scriptPath`; implement `probeEnvironment`, `resolvePythonPath` and public `readonly scriptPath` in `src/pipeline/funasr-caption-client.ts`. The client only probes paths and never spawns a child process or performs network calls; the main process injects it via `src/main/index.ts`. No Cookie/credential data is ever passed.
  - Verify: `npx vitest run tests/unit/funasr-caption-client.test.ts` (5 passed)

- [x] 3.2 Add `asr-caption` worker job with temporary-file validation and artifact return
  - Depends on: 2.1, 2.2, 3.1
  - Files: `src/shared/download-contracts.ts`, `src/worker/stage-worker.ts`, `src/main/stage-job-runner.ts`, `tests/unit/stage-worker-asr-caption.test.ts`, `tests/unit/stage-worker-pipeline.test.ts`
  - Steps: write failing tests for the `asr-caption` job writing a valid `funasr-zh.srt` with SHA-256 artifact and failing without partial files on invalid/empty output, non-zero exit, timeout and cancellation; extend `Bili23JobRequest` / `Bili23JobOutcome` and handle `asr-caption` in `stage-worker.ts` (spawn Python CLI, 600s timeout kills child, cancel kills child, discard stdout/stderr, validate `subtitles.srt` with `parseSrt`, atomically write `funasr-zh.srt`); make `stage-job-runner.ts` return `null` timeout for `asr-caption` so the worker's 600s timer is authoritative. The worker owns the Python child process so the Electron main process remains free of external process spawning.
  - Verify: `npx vitest run tests/unit/stage-worker-asr-caption.test.ts` (4 passed); `npx vitest run tests/unit/stage-worker-pipeline.test.ts` (5 passed); `npx vitest run tests/unit/stage-job-runner.test.ts` (17 passed)

## 4. Orchestration, IPC and preload

- [x] 4.1 Implement `TaskOrchestration.transcribeWithAsr(taskId)` with single-flight and subtitle chain continuation
  - Depends on: 1.1, 2.1, 3.2
  - Files: `src/main/task-orchestration.ts`, `tests/integration/funasr-transcription-flow.test.ts`
  - Steps: write failing integration tests for successful transcription registering a `current` `subtitle` artifact and driving `subtitle` → `package`, `STAGE_BUSY` on concurrent calls, `ASR_ENV_MISSING`/`ASR_VIDEO_MISSING`, worker timeout/crash mapping to `ASR_TIMEOUT`/`ASR_FAILED` without path/diagnostic leakage, and non-empty `asrModel`/`asrLanguage` pass-through; implement single-flight guard, settings read with non-empty fallbacks, injected `asrClient` probe and `scriptPath` check, worker dispatch to the current source attempt directory, artifact registration, subtitle stage reset and chain scheduling.
  - Verify: `npx vitest run tests/integration/funasr-transcription-flow.test.ts` (7 passed in task 4.1; expanded to 8 passed in task 6.1)

- [x] 4.2 Add fixed IPC channel `tasks:transcribeAsr` and narrow preload method
  - Depends on: 4.1
  - Files: `src/main/ipc.ts`, `src/preload/index.ts`, `tests/integration/ipc-security.test.ts`
  - Steps: write failing assertions for `tasks:transcribeAsr` in the whitelist/untrusted-sender tests and `transcribeAsr` preload method; implement origin-checked handler (`trusted` + `withRootGuard` + `isValidTaskId`) and narrow preload method without generic invoke.
  - Verify: `npx vitest run tests/integration/ipc-security.test.ts` (26 passed)

## 5. Task detail UI and documentation

- [x] 5.1 Add "FunASR 转写" button and error display in task detail
  - Depends on: 2.1, 4.2
  - Files: `src/renderer/task-panel.ts`, `tests/unit/renderer-task-panel.test.ts`
  - Steps: write failing tests for button presence on both `SUBTITLE_NO_TRACKS` and `SUBTITLE_NO_AVAILABLE` as well as ASR failure codes, absolute source path and exactly-once retry action on `NO_TRACKS`, absence of language selector on `NO_TRACKS`, clicking calls `transcribeAsr`, and stable error status on failure; update the 3 legacy retryAction string assertions and `stage-action` count assertions in `renderer-task-panel.test.ts`; implement optional `transcribeAsr` in `TaskApi` and render the button/status in the subtitle needs_user block.
  - Verify: `npx vitest run tests/unit/renderer-task-panel.test.ts` (125 passed)

- [x] 5.2 Update PRD, rules, README, architecture and manifest records
  - Depends on: 2.1, 5.1
  - Files: `.viberigor/artifacts/project/product/prd.md`, `.viberigor/artifacts/project/product/roadmap.md`, `.viberigor/rules/project.md`, `README.md`, `.viberigor/artifacts/project/architecture/architecture.md`, `tests/unit/renderer-task-panel.test.ts` (legacy text assertions), `.viberigor/manifest.json`
  - Steps: replace absolute "no ASR" statements in PRD/roadmap/rules/README/architecture with "optional user-triggered local FunASR transcription; manual `.srt` remains primary; no automatic install/download; packaged portable build unsupported"; ensure the legacy text assertions in `renderer-task-panel.test.ts` match the updated error strings; run `node .agents/skills/vr-onboard/scripts/manifest.mjs record .viberigor/rules/project.md .viberigor/artifacts/project/architecture/architecture.md` for modified manifest-managed files.
  - Verify: `rg "MVP 不执行 ASR 转写|首版不得提前接入 Python/Whisper" .viberigor/artifacts .viberigor/rules .viberigor/specs README.md src` returns no matches; `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` returns 13/13 ok; `npx vitest run tests/unit/renderer-task-panel.test.ts` (125 passed)

## 6. End-to-end check

- [x] 6.1 End-to-end FunASR transcription → subtitle → package verification
  - Depends on: 4.1, 4.2, 5.1, 5.2
  - Files: `tests/integration/funasr-transcription-flow.test.ts`, `tests/integration/subtitle-package-flow.test.ts`
  - Steps: run a full simulated chain from `needs_user` with no SRT through transcription, artifact registration, `subtitle` selection and package generation (asserting the required package files exist and `source.json` references `funasr-zh.srt`); verify failure path leaves `needs_user` and manual `zh.human.srt` placement + `retryStage('subtitle')` still produces a package; also run existing manual subtitle five-stage chain (`subtitle-package-flow.test.ts`). During this check the worker scans the current source attempt directory, which caught and fixed an orchestration path bug (ASR output must go to `resolveSourceAttemptDir(task)` rather than `attempt-<subtitle attempt>`). AC1/AC2 real environment and Chinese speech verification remain manual user acceptance, and AC7 full `npm test`/lint/typecheck is recorded in `verification.md`.
  - Verify: `npx vitest run tests/integration/funasr-transcription-flow.test.ts` (8 passed); `npx vitest run tests/integration/subtitle-package-flow.test.ts` (12 passed)
