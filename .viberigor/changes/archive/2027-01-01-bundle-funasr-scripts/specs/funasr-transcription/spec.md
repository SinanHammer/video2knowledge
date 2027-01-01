# Spec Delta

## MODIFIED Requirements

### Requirement: FunASR transcription environment and CLI
The application SHALL provide a user-run installation script `setup_models.sh --with-funasr` (repository path `scripts/setup_models.sh`; packaged path `resources/setup_models.sh`) that creates an isolated `.venv-funasr` Python 3.10+ environment at the repository root in development or at the extracted portable directory root in packaged builds, with FunASR and the SenseVoice-Small model, and a companion `asr_caption.py` CLI (repository path `scripts/asr_caption.py`; packaged path `resources/asr_caption.py`) accepting `--video`, `--out-dir`, `--language` and `--asr-backend funasr` (plus optional `--model`) that produces a valid UTF-8 `subtitles.srt` parseable by the existing subtitle parser. The application MUST NOT automatically install dependencies or download models; it SHALL only probe the configured or default virtual-environment Python executable and script path before a user-requested transcription. In source/development directories the default Python path is `.venv-funasr\Scripts\python.exe` on Windows and `.venv-funasr/bin/python` on POSIX relative to the project root, and the default script path is `<projectRoot>/scripts/asr_caption.py`; a packaged portable build SHALL ship `asr_caption.py` and `setup_models.sh` under `<resourcesPath>` but MUST NOT include `.venv-funasr`, FunASR dependencies or model weights, and its default Python path SHALL resolve to `.venv-funasr\Scripts\python.exe` (Windows) or `.venv-funasr/bin/python` (POSIX) under the extracted portable directory root with `<resourcesPath>/asr_caption.py` as the script path. If the packaged build has no prepared `.venv-funasr` Python environment, probing SHALL return `ASR_ENV_MISSING`.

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
- **GIVEN** the application runs from a packaged portable build whose `resources/` contains `asr_caption.py` and `setup_models.sh` but no `.venv-funasr` or model weights
- **WHEN** the user requests transcription without a prepared Python environment or configured `asrPythonPath`
- **THEN** the application returns `ASR_ENV_MISSING` and manual `.srt` placement remains available

#### Scenario: Packaged portable build resolves prepared portable environment
- **GIVEN** the extracted portable directory has `<portableRoot>/.venv-funasr` Python prepared by the user and the packaged `resources/asr_caption.py`
- **WHEN** the packaged application probes the FunASR environment with empty `asrPythonPath`
- **THEN** the probe resolves the Python executable under `<portableRoot>/.venv-funasr` and the script at `<resourcesPath>/asr_caption.py` and succeeds without requiring `asrPythonPath`

## ADDED Requirements
（无；本变更仅修改上述需求）
