# Spec Delta

## MODIFIED Requirements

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
