# Spec Delta

## ADDED Requirements

### Requirement: Login panel opens from the top navigation bar
The renderer SHALL render a persistent top navigation bar containing the application title `video2knowledge` and the B站 login entry. The login panel SHALL start collapsed and SHALL expand or collapse when the user activates the login entry, while keeping all existing login controls, statuses, and test ids inside the panel. When the login API is unavailable, the login container and entry SHALL be hidden while the navigation bar remains visible.

#### Scenario: Login entry toggles the login panel
- **GIVEN** valid settings and a preload API exposing login methods
- **WHEN** the application renders
- **THEN** the workspace shows a top navigation bar with title `video2knowledge` and a `login-entry` button, and the `login-panel` element is hidden
- **AND** clicking `login-entry` sets the login panel visible and `aria-expanded="true"`, and clicking it again hides the panel and sets `aria-expanded="false"`
- **AND** the login status, QR card, action controls, and log regions keep their existing test ids inside the panel

#### Scenario: Navigation bar remains when login API is absent
- **GIVEN** valid settings and no preload login API
- **WHEN** the application renders
- **THEN** the top navigation bar is visible with the application title
- **AND** the `login-panel-container` is hidden and no login entry is rendered
