# funasr-transcription Specification

## Purpose

用户主动触发时，由 worker 调用本机独立 FunASR 环境对当前 attempt 视频转写中文 SRT 并登记为可选字幕来源，且对缺失环境、超时、取消与非法输出给出可恢复反馈。

## Requirements

### Requirement: FunASR transcription environment and CLI
The application SHALL provide a user-run installation script `setup_models.sh --with-funasr` (repository path `scripts/setup_models.sh`; packaged path `resources/setup_models.sh`) that creates an isolated `.venv-funasr` Python 3.10+ environment at the repository root in development or at the extracted portable directory root in packaged builds, with FunASR and the SenseVoice-Small model, and a companion `asr_caption.py` CLI (repository path `scripts/asr_caption.py`; packaged path `resources/asr_caption.py`) accepting `--video`, `--out-dir`, `--language` and `--asr-backend funasr` (plus optional `--model`) that produces a valid UTF-8 `subtitles.srt` parseable by the existing subtitle parser. The application MUST NOT automatically install dependencies or download models during probing or transcription; an explicit user-triggered one-click setup action is the only exception. It SHALL only probe the configured or default virtual-environment Python executable and script path before a user-requested transcription. In source/development directories the default Python path is `.venv-funasr\Scripts\python.exe` on Windows and `.venv-funasr/bin/python` on POSIX relative to the project root, and the default script path is `<projectRoot>/scripts/asr_caption.py`; a packaged portable build SHALL ship `asr_caption.py`, `setup_models.sh` and `setup_funasr.py` under `<resourcesPath>` but MUST NOT include `.venv-funasr`, FunASR dependencies or model weights, and its default Python path SHALL resolve to `.venv-funasr\Scripts\python.exe` (Windows) or `.venv-funasr/bin/python` (POSIX) under the extracted portable directory root with `<resourcesPath>/asr_caption.py` as the script path. If the packaged build has no prepared `.venv-funasr` Python environment, probing SHALL return `ASR_ENV_MISSING`.

#### Scenario: User installs the FunASR environment manually
- **GIVEN** Python 3.10+ is available and the user runs `bash scripts/setup_models.sh --with-funasr` in a repository checkout, or `bash resources/setup_models.sh --with-funasr` in an extracted portable build directory
- **WHEN** the script completes
- **THEN** `.venv-funasr` exists at the repository/portable root and `.venv-funasr\Scripts\python.exe` on Windows (or `.venv-funasr/bin/python` on POSIX) can `import funasr`
- **AND** running `asr_caption.py --video <video> --out-dir <dir> --language zh --asr-backend funasr` returns and writes a parseable `subtitles.srt`

#### Scenario: Environment is missing
- **GIVEN** no valid FunASR Python executable or `asr_caption.py` exists at the configured path or default `.venv-funasr` location
- **WHEN** the user requests transcription
- **THEN** the application returns `ASR_ENV_MISSING` with a fixed next-action message instructing the user to run the installation script (listing both `scripts/setup_models.sh` and `resources/setup_models.sh`), keeps the `subtitle` stage in `needs_user`, and does not install packages or download models

#### Scenario: Packaged portable build ships scripts without local environment
- **GIVEN** the application runs from a packaged portable build whose `resources/` contains `asr_caption.py`, `setup_models.sh` and `setup_funasr.py` but no `.venv-funasr` or model weights
- **WHEN** the user requests transcription without a prepared Python environment or configured `asrPythonPath`
- **THEN** the application returns `ASR_ENV_MISSING` and manual `.srt` placement remains available

#### Scenario: Packaged portable build resolves prepared portable environment
- **GIVEN** the extracted portable directory has `<portableRoot>/.venv-funasr` Python prepared by the user and the packaged `resources/asr_caption.py`
- **WHEN** the packaged application probes the FunASR environment with empty `asrPythonPath`
- **THEN** the probe resolves the Python executable under `<portableRoot>/.venv-funasr` and the script at `<resourcesPath>/asr_caption.py` and succeeds without requiring `asrPythonPath`

### Requirement: User-triggered FunASR transcription of a current attempt
When the `subtitle` stage is `needs_user` with `SUBTITLE_NO_TRACKS` or `SUBTITLE_NO_AVAILABLE` (or with an earlier ASR failure code `ASR_ENV_MISSING`, `ASR_FAILED`, `ASR_TIMEOUT`, `ASR_VIDEO_MISSING` or `SUBTITLE_INVALID_FORMAT` from invalid transcription output), the application SHALL offer a "FunASR 转写" action that invokes the local FunASR Python CLI via the worker's `asr-caption` job on the current attempt's video, applies a bounded 600-second timeout that kills the child process on timeout or cancellation, discards stdout/stderr, validates the produced SRT with the same parser as regular subtitles, atomically writes it as `source/attempt-NNN/funasr-zh.srt`, registers it as a `current` `subtitle` artifact with SHA-256 (superseding any previous `current` subtitle artifact), and retries the `subtitle` stage so the normal priority selection and downstream `package` chain continue. The action MUST be user-initiated only, MUST be single-flight per task (concurrent or occupied requests return `STAGE_BUSY`), and MUST NOT send the video, audio, subtitles or B 站 Cookie to any remote service; the main process must not spawn external processes. Because the output file name is fixed as `funasr-zh.srt`, the existing name-based classifier treats it as a Chinese AI subtitle (rank 1) even when `asrLanguage` is set to a non-`zh` value; `asrLanguage` only controls the CLI language argument.

#### Scenario: No subtitle tracks triggers transcription
- **GIVEN** `subtitle` is `needs_user` with `SUBTITLE_NO_TRACKS` and the current attempt contains `video.mp4`
- **WHEN** the user clicks "FunASR 转写"
- **THEN** the application writes `source/attempt-NNN/funasr-zh.srt`, registers it as a `current` `subtitle` artifact, and runs the `subtitle` stage again
- **AND** the subtitle stage selects `funasr-zh.srt`, parses its cues and the `package` stage generates the task package

#### Scenario: Language-mismatched candidates coexist with transcription
- **GIVEN** `subtitle` is `needs_user` with `SUBTITLE_NO_AVAILABLE`, an English SRT exists and the language selector remains available
- **WHEN** the user clicks "FunASR 转写" and it succeeds
- **THEN** `funasr-zh.srt` is added to the current attempt and wins over the English SRT by the Chinese-first priority order

#### Scenario: Concurrent transcription request is rejected
- **GIVEN** a FunASR transcription is already running or a task stage lock is occupied
- **WHEN** another transcription request arrives for the same task
- **THEN** the second request returns `STAGE_BUSY` without dispatching a second `asr-caption` job, and the first request continues normally

#### Scenario: Transcription failure writes no partial artifacts and remains retryable
- **GIVEN** the FunASR CLI exits non-zero, the worker crashes, the job times out, produces no SRT or produces an invalid/empty SRT
- **WHEN** the transcription action settles
- **THEN** it returns `ASR_FAILED`, `ASR_TIMEOUT` (mapped from worker timeout) or `SUBTITLE_INVALID_FORMAT` with a fixed message and retry action containing no local absolute path or raw stderr
- **AND** no `funasr-zh.srt` and no `package/` are written, `subtitle` stays `needs_user`, the "FunASR 转写" button remains available for another attempt, and the user can still place a `.srt` manually and retry

#### Scenario: Cancellation stops the transcription process
- **GIVEN** a FunASR transcription is running
- **WHEN** the user cancels the active stage
- **THEN** the worker kills the Python child process, the transcription result returns `DOWNLOAD_CANCELLED`, `subtitle` stays `needs_user` with code `DOWNLOAD_CANCELLED`, and no partial `funasr-zh.srt` or `package/` is left behind

#### Scenario: Current attempt video is unavailable
- **GIVEN** the current attempt's video file was deleted or is missing
- **WHEN** the user requests transcription
- **THEN** the application returns `ASR_VIDEO_MISSING`, dispatches no `asr-caption` job, and leaves the `subtitle` stage in `needs_user`

#### Scenario: Non-empty model and language settings are passed through
- **GIVEN** `asrModel` and `asrLanguage` contain non-empty values
- **WHEN** the user requests transcription
- **THEN** the `asr-caption` job carries those values as `model` and `language`, while the produced file is still named `funasr-zh.srt`

### Requirement: FunASR settings in the advanced page
The application SHALL persist three string settings — `asrPythonPath`, `asrModel` and `asrLanguage` — all defaulting to the empty string in `settings.json` with `schemaVersion: 1`, normalize missing fields to `''` when loading legacy files, expose them in the "进阶" settings page, accept them via `settings:update` with string validation (non-strings return `INVALID_SETTING_VALUE` without writing), and include them in both "重置本页为默认" and "全部重置为默认" resets. Values are trimmed by the UI before saving. An empty `asrPythonPath` SHALL fall back to probing `.venv-funasr` (`Scripts\python.exe` on Windows, `bin/python` on POSIX), an empty `asrModel` to `iic/SenseVoiceSmall`, and an empty `asrLanguage` to `zh`; the fallback MUST use non-empty checks so whitespace/empty strings never reach `spawn` as an empty executable path. Legacy settings files lacking the three fields MUST load without migration, and saving MUST preserve existing known fields (`taskRootPath`, `browserEntries`, `lastOpened`, auto-delete flags and other known settings).

#### Scenario: Advanced settings are saved and normalized
- **GIVEN** an existing `settings.json` without any `asr*` fields
- **WHEN** settings are loaded and the user sets `asrPythonPath` and `asrModel` in the advanced page
- **THEN** `settings:get` returns empty strings for unset fields, the chosen values are written atomically with `schemaVersion: 1`, and existing known fields such as `taskRootPath`, custom browser entries and `lastOpened` are preserved

#### Scenario: Invalid ASR setting value is rejected
- **WHEN** `settings:update` is called with a non-string `asrPythonPath`, `asrModel` or `asrLanguage`
- **THEN** it returns `{ ok: false, code: 'INVALID_SETTING_VALUE' }` and does not write `settings.json`

### Requirement: User-triggered one-click FunASR environment setup
When the environment probe reports `ASR_ENV_MISSING`, the application SHALL offer a user-initiated one-click setup action that runs the bundled install script `setup_funasr.py` (repository path `scripts/setup_funasr.py`; packaged path `resources/setup_funasr.py`) as a subprocess owned by the worker; the main process SHALL NOT spawn external processes for setup. The script SHALL be a pure-stdlib Python program that verifies a system Python 3.10+ is available, creates `.venv-funasr` at the project or portable root, installs `funasr>=1.4.29,<2`, PyTorch and `kaldi-native-fbank`, and warms the `iic/SenseVoiceSmall` and `fsmn-vad` model cache; it SHALL be idempotent (an existing environment that can import `funasr`, `torch` and `kaldi_native_fbank` skips installation; an incomplete environment with a working pip installs the missing packages in place; a corrupted one is recreated) and SHALL print one progress line per step to stdout. The application SHALL stream the script's stdout lines to the renderer as `funasr.setup.log` events while setup runs, SHALL reject a concurrent start with `STAGE_BUSY`, and SHALL support cancellation via `funasr.setup.cancel` that kills the subprocess. The application MUST NOT install or upgrade system Python; when no suitable system Python exists, the script SHALL exit with a distinct exit code and the application SHALL show a fixed message that Python 3.10+ must be installed first with a download link. On success the application SHALL re-run the environment probe and surface readiness without automatically starting transcription; on failure the environment SHALL remain missing, the prior `ASR_ENV_MISSING` guidance SHALL be preserved, and the action SHALL remain retryable.

#### Scenario: Setup completes and transcription becomes available
- **GIVEN** no prepared `.venv-funasr` exists, a system Python 3.10+ is available, and the probe reports `ASR_ENV_MISSING`
- **WHEN** the user clicks the one-click setup action and `setup_funasr.py` completes
- **THEN** the renderer received step progress lines via `funasr.setup.log`, the environment probe now succeeds, and the "FunASR 转写" action is available without any transcription starting automatically

#### Scenario: Setup failure preserves guidance and stays retryable
- **GIVEN** `setup_funasr.py` exits non-zero (for example a network or pip failure)
- **WHEN** the setup action settles
- **THEN** the application shows a fixed failure message containing no local absolute path or raw stderr, the probe still reports `ASR_ENV_MISSING`, the manual `setup_models.sh` next-action message is preserved, and the setup action remains available for another attempt

#### Scenario: Cancellation stops the setup process
- **GIVEN** a one-click setup is running
- **WHEN** the user cancels it
- **THEN** the worker kills the `setup_funasr.py` subprocess, the result returns `DOWNLOAD_CANCELLED`, any partial `.venv-funasr` is left for an idempotent re-run, and the setup action remains available

#### Scenario: System Python 3.10+ is missing
- **GIVEN** no system Python 3.10+ is found via `python3`, `python` or `py`
- **WHEN** the user clicks the one-click setup action
- **THEN** `setup_funasr.py` exits with its distinct missing-Python exit code and the application shows a fixed message that Python 3.10+ must be installed first with a download link, without creating `.venv-funasr` or installing packages
