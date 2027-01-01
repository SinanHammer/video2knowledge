# Spec Delta

## MODIFIED Requirements

### Requirement: Candidate SRT discovery and subtitle selection
The application SHALL discover `.srt` files recursively inside the current `current` attempt directory only, resolve every candidate path and verify it stays inside that directory, and accept both manifest-registered `current` subtitle artifacts whose SHA-256 matches and unregistered readable `.srt` files placed there by the user or produced by the optional user-triggered FunASR transcription (registered as `current` artifacts on success). It MUST select one subtitle in the fixed priority order Chinese human → Chinese AI → explicitly specified language human → explicitly specified language AI → other, breaking ties by code-point order of file names, and MUST set the `subtitle` stage to `needs_user` and generate no package with code `SUBTITLE_NO_TRACKS` when no `.srt` candidate exists in the current attempt directory and code `SUBTITLE_NO_AVAILABLE` when candidates exist but none matches the language priority order; both next-action messages SHALL explain manual `.srt` placement and the optional user-triggered local FunASR transcription instead of stating that ASR is never performed.

#### Scenario: Chinese human subtitle wins over Chinese AI subtitle
- **GIVEN** the current attempt directory contains a Chinese human SRT and a Chinese AI SRT
- **WHEN** the subtitle stage selects a subtitle
- **THEN** the Chinese human SRT is chosen, `task.json.subtitle` records its `subtitleType` and `language`, and `paths.subtitle` points to it

#### Scenario: Explicit language applies only when no Chinese subtitle exists
- **GIVEN** `subtitlePreferredLanguage` is `en`, and both a Chinese AI SRT and an English human SRT exist
- **WHEN** the subtitle stage selects a subtitle
- **THEN** the Chinese AI SRT is chosen because Chinese candidates take precedence
- **AND** when no Chinese SRT exists, the English human SRT is chosen

#### Scenario: User-placed unregistered SRT is accepted
- **GIVEN** the current attempt directory contains an unregistered readable `.srt` placed by the user and no registered subtitle artifact
- **WHEN** the subtitle stage succeeds
- **THEN** the file is hashed and registered as a `current` `subtitle` artifact in `task.json.artifacts`

#### Scenario: No .srt candidate stops the chain
- **GIVEN** no `.srt` candidate exists in the current attempt directory
- **WHEN** the subtitle stage runs
- **THEN** the stage becomes `needs_user` with code `SUBTITLE_NO_TRACKS`, a retry action explaining manual `.srt` placement and optional local FunASR transcription, and no package is generated

#### Scenario: Language-mismatched candidates keep the language selection path
- **GIVEN** `.srt` candidates exist in the current attempt directory but none matches the language priority order for the selected language
- **WHEN** the subtitle stage runs
- **THEN** the stage becomes `needs_user` with code `SUBTITLE_NO_AVAILABLE` and no package is generated

#### Scenario: Path outside the current attempt is rejected
- **GIVEN** an artifact path in `task.json` resolves outside the current attempt directory via `..`
- **WHEN** candidates are discovered
- **THEN** that path is ignored and never read

### Requirement: Task detail displays subtitle and package state
The application SHALL display the five chain stages in the task detail, show selected subtitle type/language/cue count/covered seconds, package revision/cue count/chunk count/path, and error code/message/retry action for `failed` and `needs_user` stages, rendering the retry action exactly once. It MUST offer a language selector and retry action when `subtitle` is `needs_user` with `SUBTITLE_NO_AVAILABLE`, MUST display the absolute path of the task's source material directory without offering a language selector when `subtitle` is `needs_user` with `SUBTITLE_NO_TRACKS`, MUST offer a "FunASR 转写" action for both codes as well as when an earlier transcription attempt left `subtitle` in `needs_user` with `ASR_ENV_MISSING`, `ASR_FAILED`, `ASR_TIMEOUT`, `ASR_VIDEO_MISSING` or `SUBTITLE_INVALID_FORMAT`, show a stable error code/message without local absolute paths or raw stderr when transcription fails, and MUST offer a regenerate action when `package` is `succeeded`, without performing automatic transcription.

#### Scenario: Subtitle missing shows language selection and manual placement guidance
- **GIVEN** the subtitle stage is `needs_user` with `SUBTITLE_NO_AVAILABLE`
- **WHEN** the task detail renders
- **THEN** it shows the error code, the retry action rendered exactly once, a language selector that calls `tasks:retry` with `subtitleLanguage`, guidance to place a `.srt` file manually, and a "FunASR 转写" button

#### Scenario: No subtitle tracks shows the source directory without a language selector
- **GIVEN** the subtitle stage is `needs_user` with `SUBTITLE_NO_TRACKS`
- **WHEN** the task detail renders
- **THEN** it shows the error code, the retry action rendered exactly once, the absolute path of the task's source material directory, no language selector, and a "FunASR 转写" button

#### Scenario: Transcription failure keeps manual placement and retry available
- **GIVEN** the subtitle stage is `needs_user` with `ASR_FAILED` (or `ASR_ENV_MISSING`, `ASR_TIMEOUT`, `ASR_VIDEO_MISSING`, `SUBTITLE_INVALID_FORMAT`) after a failed transcription
- **WHEN** the task detail renders
- **THEN** it shows the stable error code, a fixed retry action containing no local absolute path or raw stderr, and a "FunASR 转写" button that calls `tasks:transcribeAsr` again, while manual `.srt` placement and `tasks:retry` remain available

#### Scenario: Succeeded package offers explicit regeneration
- **GIVEN** the package stage is `succeeded`
- **WHEN** the task detail renders
- **THEN** it shows the package revision, cue count, chunk count, path and a "重新生成任务包" button that calls `tasks:retry(taskId, 'package')`
