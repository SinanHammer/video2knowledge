# portable-package Specification

## Purpose

定义 video2knowledge 首版在 Windows 上的便携交付形态：Electron Forge `MakerZIP` 便携 zip、应用图标与产品名、只含运行时文件与静态资源的包内容边界、启动时的规则资源校验，以及 `bili23` 缺失时任务详情的可执行指引。

## Requirements

### Requirement: Portable Windows zip contains only runtime files and static resources
The Forge packaging configuration MUST build a Windows portable zip (`MakerZIP`, no installer or auto-update) whose extracted directory contains only Electron runtime files, the executable, `resources/app.asar` and the `extraResource` entries `resources/processing-rules/*` (including `SKILL.md`, `references/*.md` and `scripts/*.py`), `resources/icon.ico`, `resources/asr_caption.py` and `resources/setup_models.sh`; the packager MUST copy only root entries `.vite/` and `package.json` and MUST NOT include `node_modules/`, `tests/`, `docs/`, `.viberigor/`, `.agents/`, `tools/`, top-level `scripts/`, `src/`, `out/`, `dist/`, `coverage/`, `*.log`, `.git`, `.venv-funasr`, FunASR model weights/cache, task directories, `settings.json` or `cookie.json` in the zip or in `app.asar`. The packaged `package.json` inside `app.asar` MUST omit `devDependencies` and Forge configuration.

#### Scenario: Zip and asar list only runtime files and resources
- **GIVEN** a packaged portable zip built from the repository
- **WHEN** the zip entries and the `app.asar` entries are listed
- **THEN** `video2knowledge.exe`, `resources/app.asar`, `resources/processing-rules/README.md`, `instructions.md`, `output-template.md`, `checklist.md`, `SKILL.md`, `references/*.md`, `scripts/*.py`, `resources/icon.ico`, `resources/asr_caption.py` and `resources/setup_models.sh` are present
- **AND** no entry matches `tests/`, `docs/`, `.viberigor/`, `.agents/`, `tools/`, top-level `scripts/`, `src/`, `*.log`, `settings.json`, `cookie.json`, `.venv-funasr`, FunASR model weights/cache or a task directory

#### Scenario: Packaged app.asar package.json drops dev dependencies
- **GIVEN** the `resources/app.asar` of a packaged build
- **WHEN** its `package.json` is read
- **THEN** it has `main` pointing to `.vite/build/main.cjs` and contains no `devDependencies` and no `config.forge`

#### Scenario: Ignore function keeps only the whitelisted root entries
- **GIVEN** the configured packager ignore function
- **WHEN** it is evaluated for `/.vite/build/main.cjs`, `/package.json`, `/node_modules/x/index.js`, `/tests/a.test.ts`, `/docs/prd.md`, `/.viberigor/state/x.md`, `/src/main/index.ts`, `/README.md`, `/start-s5.log` and `/package-lock.json`
- **THEN** it returns ignore for every entry except the first two

### Requirement: Executable carries the product name and icon
The Windows executable produced by packaging MUST embed the icon file `resources/icon.ico` and the product metadata name `video2knowledge · 视频知识速览` while keeping the executable filename `video2knowledge.exe`; the icon resource MUST be a multi-size ICO containing at least a 16x16, 32x32 and 256x256 entry, and the configuration MUST point `packagerConfig.icon` to `resources/icon.ico`.

#### Scenario: Icon file is a valid multi-size ICO
- **GIVEN** `resources/icon.ico`
- **WHEN** its header and directory entries are read
- **THEN** it starts with the ICO magic `00 00 01 00` and contains a 256x256 entry

#### Scenario: Packaged executable metadata uses the display name
- **GIVEN** the Forge packager configuration
- **WHEN** the `win32metadata` and `icon` options are inspected
- **THEN** `ProductName` and `FileDescription` equal `video2knowledge · 视频知识速览` and `icon` equals `resources/icon.ico`

### Requirement: Processing rules directory is verified at startup
The application MUST resolve the processing rules directory from `process.resourcesPath/processing-rules` when packaged and from `<appPath>/resources/processing-rules` in development, MUST verify that every file named by `PACKAGE_RULES_MIRROR` and `PACKAGE_SKILL_FILES` exists and is non-empty at startup, and MUST report a stable `PACKAGE_RULES_MISSING` result listing only the missing file names (never absolute paths and never hard-coding an installer) while continuing to start; the startup check MUST only log the failure and MUST NOT add IPC channels or block the task panel.

#### Scenario: Development rules directory is resolved and verified
- **GIVEN** the repository `resources/processing-rules` directory with all 18 files non-empty
- **WHEN** the directory is resolved in development mode and verified
- **THEN** the resolved path is `<appPath>/resources/processing-rules` and verification returns `{ ok: true }`

#### Scenario: Packaged resources path is resolved
- **GIVEN** `isPackaged: true` and a `resourcesPath` containing `processing-rules`
- **WHEN** the directory is resolved
- **THEN** the resolved path is `<resourcesPath>/processing-rules`

#### Scenario: Missing or empty rule file reports PACKAGE_RULES_MISSING without paths
- **GIVEN** a rules directory where `checklist.md` is absent and `README.md` is empty
- **WHEN** verification runs
- **THEN** it returns `{ ok: false, code: 'PACKAGE_RULES_MISSING' }` with `missing` containing only `README.md` and `checklist.md` and a message that contains no drive letter, backslash or absolute path

#### Scenario: Missing rules do not block startup
- **GIVEN** the startup verification reports `PACKAGE_RULES_MISSING`
- **WHEN** the application starts
- **THEN** it logs the failure and the shell continues to present the settings and task panels

### Requirement: Missing bili23 shows actionable guidance in the task detail
When a stage fails with `BILI23_NOT_FOUND`, the task detail MUST render the stage's single-line `retryAction` guidance (install `pip install bili23-downloader`, verify `bili23 --version` on `PATH`, log in with `bili23 --no-color login qr`, then retry) in the environment stage row and MUST show the retry action; the guidance MUST NOT contain line breaks, drive letters or backslashes, and the renderer MUST NOT attempt to install `bili23` or read credentials.

#### Scenario: Environment stage row shows the install guidance
- **GIVEN** a task whose `environment` stage is `failed` with code `BILI23_NOT_FOUND` and the contract's `retryAction`
- **WHEN** the task detail renders
- **THEN** the environment row displays the guidance text containing `pip install bili23-downloader`, `bili23 --version`, `bili23 --no-color login qr` and a retry control

#### Scenario: Guidance is single-line and sanitized
- **WHEN** `getDownloadError('BILI23_NOT_FOUND')` is inspected
- **THEN** `needsUser` is `false`, `message` is `未找到 bili23 命令行工具。`, and `retryAction` matches none of `[A-Z]:\\`, `\\`, `\n`
