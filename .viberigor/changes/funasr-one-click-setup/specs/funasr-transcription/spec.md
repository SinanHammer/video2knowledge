# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: User-triggered one-click FunASR environment setup
When the environment probe reports `ASR_ENV_MISSING`, the application SHALL offer a user-initiated one-click setup action that runs the bundled install script `setup_funasr.py` (repository path `scripts/setup_funasr.py`; packaged path `resources/setup_funasr.py`) as a subprocess owned by the worker; the main process SHALL NOT spawn external processes for setup. The script SHALL be a pure-stdlib Python program that verifies a system Python 3.10+ is available, creates `.venv-funasr` at the project or portable root, installs `funasr>=1.4.29,<2`, and warms the `iic/SenseVoiceSmall` and `fsmn-vad` model cache; it SHALL be idempotent (an existing environment that can `import funasr` skips installation) and SHALL print one progress line per step to stdout. The application SHALL stream the script's stdout lines to the renderer as `funasr.setup.log` events while setup runs, SHALL reject a concurrent start with `STAGE_BUSY`, and SHALL support cancellation via `funasr.setup.cancel` that kills the subprocess. The application MUST NOT install or upgrade system Python; when no suitable system Python exists, the script SHALL exit with a distinct exit code and the application SHALL show a fixed message that Python 3.10+ must be installed first with a download link. On success the application SHALL re-run the environment probe and surface readiness without automatically starting transcription; on failure the environment SHALL remain missing, the prior `ASR_ENV_MISSING` guidance SHALL be preserved, and the action SHALL remain retryable.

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
