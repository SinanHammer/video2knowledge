# Spec Delta

## MODIFIED Requirements

### Requirement: Local application shell starts
The application SHALL start a local Electron shell that presents the settings and task panels without loading any remote HTTP or HTTPS page, SHALL show the product display name `video2knowledge · 视频知识速览` in the main window title and the local renderer page `<title>`, and MUST produce a portable Windows zip that keeps the ASCII names `video2knowledge-win32-x64-0.1.0.zip` and `video2knowledge.exe` while carrying the display name in the executable product metadata.

#### Scenario: Development start opens local shell
- **GIVEN** the developer runs `npm start`
- **WHEN** the shell starts
- **THEN** a BaseWindow appears with title `video2knowledge · 视频知识速览`, the local renderer visible, and no remote WebContents view

#### Scenario: Build checks complete
- **WHEN** the developer runs `npm run make`
- **THEN** the command exits 0 without requiring the later browser or downloader features
- **AND** it produces a zip whose extracted directory and executable keep the ASCII name `video2knowledge`

#### Scenario: Offline build uses a local Electron cache
- **GIVEN** `npm run make` or `npm run package` runs on Windows with `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` unset and a matching `electron-v<version>-win32-x64.zip` exists under the local Electron cache
- **WHEN** the packaging command runs without network access
- **THEN** the Forge build uses the cached Electron zip without downloading and exits 0

#### Scenario: Window and page titles share the display name
- **GIVEN** the main window is created
- **WHEN** the window options and the local page are inspected
- **THEN** the BaseWindow `title` option and `src/renderer/index.html` `<title>` both equal `video2knowledge · 视频知识速览`
