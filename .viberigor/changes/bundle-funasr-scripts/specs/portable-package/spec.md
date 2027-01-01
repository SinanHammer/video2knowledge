# Spec Delta

## MODIFIED Requirements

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
