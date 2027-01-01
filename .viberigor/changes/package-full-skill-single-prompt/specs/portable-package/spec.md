# Spec Delta

## MODIFIED Requirements

### Requirement: Portable Windows zip contains only runtime files and static resources
The Forge packaging configuration MUST build a Windows portable zip (`MakerZIP`, no installer or auto-update) whose extracted directory contains only Electron runtime files, the executable, `resources/app.asar` and the `extraResource` entries `resources/processing-rules/*` (including `SKILL.md`, `references/*.md` and `scripts/*.py`) and `resources/icon.ico`; the packager MUST copy only root entries `.vite/` and `package.json` and MUST NOT include `node_modules/`, `tests/`, `docs/`, `.viberigor/`, `.agents/`, `tools/`, `scripts/`, `src/`, `out/`, `dist/`, `coverage/`, `*.log`, `.git`, task directories, `settings.json` or `cookie.json` in the zip or in `app.asar`. The packaged `package.json` inside `app.asar` MUST omit `devDependencies` and Forge configuration.

#### Scenario: Zip and asar list only runtime files and resources
- **GIVEN** a packaged portable zip built from the repository
- **WHEN** the zip entries and the `app.asar` entries are listed
- **THEN** `video2knowledge.exe`, `resources/app.asar`, `resources/processing-rules/README.md`, `instructions.md`, `output-template.md`, `checklist.md`, `SKILL.md`, `references/*.md`, `scripts/*.py` and `resources/icon.ico` are present
- **AND** no entry matches `tests/`, `docs/`, `.viberigor/`, `.agents/`, `tools/`, `scripts/`, `src/`, `*.log`, `settings.json`, `cookie.json` or a task directory

#### Scenario: Packaged app.asar package.json drops dev dependencies
- **GIVEN** the `resources/app.asar` of a packaged build
- **WHEN** its `package.json` is read
- **THEN** it has `main` pointing to `.vite/build/main.cjs` and contains no `devDependencies` and no `config.forge`

#### Scenario: Ignore function keeps only the whitelisted root entries
- **GIVEN** the configured packager ignore function
- **WHEN** it is evaluated for `/.vite/build/main.cjs`, `/package.json`, `/node_modules/x/index.js`, `/tests/a.test.ts`, `/docs/prd.md`, `/.viberigor/state/x.md`, `/src/main/index.ts`, `/README.md`, `/start-s5.log` and `/package-lock.json`
- **THEN** it returns ignore for every entry except the first two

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
