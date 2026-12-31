# desktop-app-shell Specification

## Purpose

定义 video2knowledge 桌面应用首版工程壳的启动、窗口、单实例、安全边界和可重复验证入口，使后续浏览器、下载器和任务处理模块能够共享同一 Electron 应用基座。

## Requirements

### Requirement: Local application shell starts
The application SHALL start a local Electron shell that presents the settings and task panels without loading any remote HTTP or HTTPS page, SHALL show the product display name `video2knowledge · 视频知识速览` in the main window title and the local renderer page `<title>`, and MUST produce a portable Windows zip that keeps the ASCII names `video2knowledge-win32-x64-0.1.2.zip` and `video2knowledge.exe` while carrying the display name in the executable product metadata.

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

### Requirement: Application enforces a single instance
The application MUST acquire the Electron single-instance lock before creating its main window, and a second launched instance MUST exit after notifying the first instance. A second instance MUST NOT create a window, register IPC handlers, run task initialization, or write task files; the first instance MUST focus its existing window (restoring it first when minimized) and MUST not throw when no window currently exists.

#### Scenario: Second instance launches while first is running
- **GIVEN** the first application instance is running
- **WHEN** the user launches a second instance
- **THEN** the first instance window is focused and the second instance exits

#### Scenario: Second instance performs no task or window side effects
- **GIVEN** the single-instance lock is already held by another instance
- **WHEN** a second instance starts
- **THEN** it exits without calling `onShellReady`, without creating a window or IPC handlers, and without reading or writing task files

#### Scenario: Second instance notification when first window is minimized or closed
- **GIVEN** the first instance is running
- **WHEN** the second-instance event fires and the first window is minimized or absent
- **THEN** a minimized window is restored and focused, and an absent window causes no exception

### Requirement: Local renderer has a restricted Electron context
The local renderer MUST use context isolation and sandbox, MUST disable Node integration, and MUST NOT receive remote content or arbitrary Electron APIs through its preload bridge.

#### Scenario: Preload bridge is inspected
- **WHEN** the local renderer evaluates its global APIs
- **THEN** only the narrow task and settings API defined by the application is exposed
- **AND** `require`, `ipcRenderer`, and Electron modules are unavailable

### Requirement: Verification commands pass for the scaffold
The repository MUST provide reproducible application checks so that `npm test`, `npm run lint`, and `npm run typecheck` exit 0 on a clean checkout.

#### Scenario: Full scaffold checks
- **WHEN** a developer runs `npm test`, `npm run lint`, and `npm run typecheck`
- **THEN** each command exits 0
- **AND** no failure is attributed to the existing VibeRigor commit-message hook
