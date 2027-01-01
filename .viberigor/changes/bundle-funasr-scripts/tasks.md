# Tasks

## 1. Packaged FunASR path resolution and guidance

- [x] 1.1 Resolve FunASR script and default portable environment paths in packaged builds
  - Depends on: None
  - Files: `src/pipeline/funasr-caption-client.ts`, `src/main/index.ts`, `src/shared/evidence-contracts.ts`, `src/renderer/settings-panel.ts`, `tests/unit/funasr-caption-client.test.ts`, `tests/unit/evidence-contracts.test.ts`, `tests/unit/renderer-settings-panel.test.ts`
  - Steps: write failing tests asserting `resolveFunAsrCaptionClientOptions` returns repository `scripts/asr_caption.py` + project root in development and `<resourcesPath>/asr_caption.py` + `path.dirname(resourcesPath)` as default venv root in packaged mode; add a temp portable-directory test where `resources/asr_caption.py` and `<root>/.venv-funasr` Python exist and packaged probe succeeds without `asrPythonPath`, and fails `ASR_ENV_MISSING` without leaking absolute paths when missing; assert `ASR_ENV_MISSING.retryAction` mentions both `scripts/setup_models.sh` and `resources/setup_models.sh` plus `asrPythonPath` and stays single-line/sanitized. Export the resolver and use it in `src/main/index.ts`; update the error guidance and settings hint.
  - Verify: `npx vitest run tests/unit/funasr-caption-client.test.ts tests/unit/evidence-contracts.test.ts`

- [x] 1.2 Ship FunASR scripts as extra resources
  - Depends on: 1.1
  - Files: `forge.config.mjs`, `tests/unit/portable-package-config.test.ts`
  - Steps: write failing config test expecting `extraResource` to include `'scripts/asr_caption.py'` and `'scripts/setup_models.sh'` after the existing entries; add them to `forge.config.mjs` without changing the whitelist or `asar` setting.
  - Verify: `npx vitest run tests/unit/portable-package-config.test.ts`

- [x] 1.3 Assert packaged scripts and absence of environment/models in portable integration test
  - Depends on: 1.2
  - Files: `tests/integration/portable-package.test.ts`
  - Steps: extend `requiredFiles` with `resources/asr_caption.py` and `resources/setup_models.sh`; assert no zip entry matches `.venv-funasr`, model cache/weights or a top-level `scripts/` directory; after extraction assert both resource scripts exist and match the repository source bytes, while `resources/` remains script-only (no `.venv-funasr`). Run the gated packaging integration test after build.
  - Verify: `$env:VIDEO2KNOWLEDGE_PACKAGING='1'; npm test -- --maxWorkers=1 --testTimeout=30000 portable-package`

## 2. Integration check

- [ ] 2.1 Run full build with packaged FunASR scripts and verify zip contents
  - Depends on: 1.3
  - Files: `forge.config.mjs`, `scripts/asr_caption.py`, `scripts/setup_models.sh`
  - Steps: run `npm run make`, inspect the zip entry list for `resources/asr_caption.py` and `resources/setup_models.sh`, confirm no `.venv-funasr` or model weights and that `app.asar` still only contains `.vite/` and `package.json`; record zip path and size.
  - Verify: `npm run make` exit 0 and `resources/asr_caption.py`/`resources/setup_models.sh` present in `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.2.zip`
