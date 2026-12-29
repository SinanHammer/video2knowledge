# browser-workspace Specification

## Purpose

定义主窗口内独立浏览器面板的左右分栏布局与左侧折叠、远端视图安全边界、预设与自定义 HTTPS 入口（含自定义命名）、按 hostname 隔离的站点档案、单个 hostname 档案清除、删除已记住自定义站点、紧凑头部与全屏模式、任务包提示词一键复制到剪贴板的行为与错误码。

## Requirements

### Requirement: Browser workspace keeps local task panel intact
The application MUST render the browser panel beside the local task panel in the main window and MUST NOT replace the local task UI with remote page content.

#### Scenario: Open preset entry without any task
- **GIVEN** settings are valid and no task exists yet
- **WHEN** the user clicks the DeepSeek or Yuanbao entry in the browser panel
- **THEN** the remote page loads in a WebContentsView while the local task panel remains visible
- **AND** the menu bar and local renderer stay operable
- **AND** the browser panel occupies the right side of the split workspace while the task panel occupies the left side

#### Scenario: Left task sidebar collapses on browser entry
- **GIVEN** the split workspace is rendered with the left task panel expanded
- **WHEN** the user opens a preset entry or submits a custom HTTPS URL
- **THEN** the left task sidebar collapses automatically to a narrow toggle strip
- **AND** the remote view expands to use the freed width
- **AND** the user can toggle the sidebar button to expand or collapse it again

#### Scenario: Browser panel unavailable without valid settings
- **GIVEN** settings are missing, corrupt, or future-version
- **WHEN** the application renders
- **THEN** only the settings recovery panel is shown and the browser panel is not rendered

### Requirement: Remote view uses a restricted Electron context
The remote WebContentsView MUST use `nodeIntegration: false`, `contextIsolation: true`, and `sandbox: true`, MUST NOT set a preload script, and MUST reject every non-HTTPS navigation and new window.

#### Scenario: Remote view preferences are inspected
- **WHEN** the browser workspace creates a remote WebContentsView
- **THEN** its `webPreferences` contain `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, and no `preload`
- **AND** the session is created from `persist:v1:<hostname>`

#### Scenario: Page attempts non-HTTPS navigation
- **GIVEN** a remote page is loaded
- **WHEN** it navigates or redirects to an `http:`, `file:`, `javascript:`, or `data:` URL in the main frame or a subframe
- **THEN** the navigation is prevented and an error state is recorded without loading the target

#### Scenario: Page requests a new window
- **GIVEN** a remote page is loaded
- **WHEN** it calls `window.open` or opens a link in a new window
- **THEN** the window open handler denies the request and no additional application window is created

#### Scenario: Page requests sensitive permissions
- **GIVEN** a remote page is loaded
- **WHEN** it requests camera, microphone, notification, or other permissions
- **THEN** the permission request and check handlers deny the request

### Requirement: Preset entries are fixed and custom HTTPS entries are opt-in
The application MUST provide immutable `deepseek` and `yuanbao` entries and MUST allow a custom HTTPS URL to be opened temporarily or saved to `settings.browserEntries` only when the user opts in. A custom entry MAY carry an optional user-defined label; when omitted, its hostname is used as the label.

#### Scenario: Unknown entry is rejected without creating a view
- **WHEN** the browser open channel receives an entry id not present in `browserEntries`
- **THEN** it returns `UNKNOWN_ENTRY` and does not create a WebContentsView

#### Scenario: Custom URL is not HTTPS
- **WHEN** the custom URL is `file:`, `http:`, `javascript:`, `data:`, empty, or unparseable
- **THEN** the request is rejected with `UNSUPPORTED_SCHEME` or `INVALID_URL` and no view is created

#### Scenario: Custom site is opened without remembering
- **GIVEN** a valid HTTPS URL and the remember option is false
- **WHEN** the user opens the custom site
- **THEN** the page loads with `persist:v1:<hostname>` and `settings.browserEntries` is not modified
- **AND** after restart the entry is not listed

#### Scenario: Custom site is remembered
- **GIVEN** a valid HTTPS URL and the remember option is true
- **WHEN** the user opens the custom site
- **THEN** an entry with a unique `id`, `label`, and URL without fragment is appended to `settings.browserEntries` atomically
- **AND** the label is the user-provided custom name when one was supplied, otherwise the hostname
- **AND** opening the same hostname again reuses the existing entry without duplicate entries
- **AND** after restart the entry is still listed

#### Scenario: Remembered custom site is deleted
- **GIVEN** a remembered custom entry is listed in the browser panel
- **WHEN** the user clicks its delete control
- **THEN** the entry is removed from `settings.browserEntries` atomically and disappears from the list
- **AND** if that entry was active, the remote view is closed and active state becomes null
- **AND** other entries and their site profiles are unchanged

#### Scenario: Default entries cannot be removed
- **WHEN** settings are loaded from any valid or partially invalid file
- **THEN** the `deepseek` and `yuanbao` entries are present first and no API exists to remove them
- **AND** the browser panel shows no delete control for those default entries

### Requirement: Site profiles are isolated per hostname and cleared individually
The application MUST isolate site profiles by `persist:v1:<hostname>` and MUST clear only the requested hostname's profile without modifying settings or task files.

#### Scenario: Profiles are isolated across hostnames
- **GIVEN** two different hostnames are opened in the browser workspace
- **THEN** each uses its own `persist:v1:<hostname>` session
- **AND** opening the same hostname after an application restart reuses the same partition key

#### Scenario: Clear one hostname profile
- **GIVEN** profiles exist for two hostnames
- **WHEN** the user clears the profile for one hostname
- **THEN** only that hostname's session storage, cache, and cookies are cleared
- **AND** the other hostname's session is not cleared
- **AND** `settings.json` and task files are unchanged
- **AND** if that hostname was active, the view navigates to `about:blank` and active state becomes null

#### Scenario: Invalid hostname is rejected
- **WHEN** the clear profile channel receives an empty, uppercase-port, or malformed hostname
- **THEN** it is normalized or rejected with `INVALID_HOSTNAME` and no session is cleared

### Requirement: Browser IPC channels are trusted, narrow, and origin-checked
The preload bridge MUST expose only the browser methods and `browser:state` event subscription; the main process MUST reject requests from untrusted sender origins and MUST NOT send state events to remote pages.

#### Scenario: Untrusted sender invokes browser channel
- **GIVEN** an IPC event whose `senderFrame.origin` is not in the allowed origins
- **WHEN** any browser channel is invoked
- **THEN** the main process returns `UNTRUSTED_SENDER` without touching settings or views

#### Scenario: Browser state is pushed only to local renderer
- **WHEN** the remote view changes loading, title, navigation, or error state
- **THEN** the main process sends `browser:state` to the local renderer webContents only
- **AND** the remote WebContents receives no preload API or state event

#### Scenario: Settings corruption blocks writes
- **GIVEN** `settings.json` is corrupt or has a future schema version
- **WHEN** the user opens an entry or clears a profile
- **THEN** the settings file is not overwritten and the channel returns `SETTINGS_CORRUPT` or `SETTINGS_TOO_NEW`

### Requirement: Package prompts are composed locally and copied to the clipboard
The application MUST render a compact one-row "任务包提示词" bar in the browser panel whenever the local renderer has an active task with a generated package, regardless of whether the active site is a preset entry or a custom entry. The bar MUST show copy progress, one small per-chunk status chip for each evidence chunk (clickable to copy that chunk), and a primary "复制第 N 块" button that always targets the next uncopied chunk in order (1→N). Clicking a chunk chip or the primary button reads the task's `package/` directory (via the trusted `packagePrompt:get` channel) and writes the composed prompt — the complete web-adapted processing rules (including knowledge compilation and report routing), the v0.6 output template, the self-check checklist, the video metadata summary (including the task title and, when `source.json` carries a non-empty `videoTitle` different from the title, a parent video title line), and that chunk's timestamped subtitle evidence — to the system clipboard (via the trusted `clipboard:write` channel). When all chunks are copied the bar MUST show a completed state, hide the primary button, and offer a "重来" control that clears the session's copied marks.

The bar MUST also offer a separate "一键注入" button when the active task has chunks. Clicking it MUST process chunks 1→N sequentially with about 1000ms between adjacent chunks: for each chunk the renderer reads the prompt via `packagePrompt:get` and invokes the trusted `browser:injectPrompt(text, clear)` channel, whose main-process handler validates the text (string, at most 1,000,000 UTF-8 bytes), writes it to the system clipboard, focuses the active remote view, and — only when `clear` is true — selects all and deletes the focused input content before invoking Electron's paste edit command. Injection MUST NOT execute page scripts, read or write the remote DOM, press Enter, or trigger sending. Each successful chunk MUST show the existing per-chunk ✓ mark and progress such as `注入中 k/N`; while injection is running the copy controls MUST be disabled and a "停止注入" control MUST be offered; stopping MUST prevent later chunks from being scheduled and leave unfinished chunks unmarked. When all chunks finish the bar MUST show a completed state and the button MUST become "重新一键注入". The bar MUST prompt the user to click the remote input first to focus; once injection has started for the active task session it MUST warn that re-injection clears the current input content. "重新一键注入" MUST pass `clear=true` for the first chunk only so the focused input is cleared before chunk 1, then inject all chunks again with `clear=false`. Prompt read failures, a missing active browser or view, and clipboard failures MUST stop the sequence and surface the stable error code. Untrusted senders to `browser:injectPrompt` MUST receive `UNTRUSTED_SENDER` without writing the clipboard, focusing, clearing, or pasting. Switching the active task or unmounting the panel MUST cancel a running injection; changing or closing the active remote browser target during injection MUST cancel remaining chunks. Copy and injection marks are session state and reset when the active task changes, and the remote view MUST keep `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, and no preload API. The section MUST NOT render for remote pages or expose clipboard or injection access to them.

#### Scenario: Compact bar renders for the active task
- **GIVEN** a task with a package of 5 chunks is open
- **WHEN** the browser panel renders (for any open site or none)
- **THEN** the bar shows progress `已复制 0/5`, five small chunk chips, and a primary button `复制第 1 块`
- **AND** without an open task it shows a placeholder instead of chips or buttons

#### Scenario: One-click injection renders alongside copy controls
- **GIVEN** an active task with a package of 5 chunks is open
- **WHEN** the browser panel renders
- **THEN** the bar shows an `一键注入` button and a hint to click the remote input first, alongside the existing copy chips, `复制第 1 块`, and `已复制 0/5`
- **AND** without a task or chunks the injection button and hint are hidden

#### Scenario: Copy button advances chunk by chunk
- **GIVEN** the user clicks `复制第 1 块` and the copy succeeds
- **WHEN** the clipboard write is accepted
- **THEN** the system clipboard contains the complete web-adapted rules, the output template, the self-check checklist, the source summary, and the full markdown of `CHUNK-001` including cue IDs and timestamps
- **AND** chip 1 shows a copied mark, the progress shows `已复制 1/5`, and the primary button becomes `复制第 2 块`

#### Scenario: Copied prompt includes parent video title for multi-part package
- **GIVEN** a package whose `source.json` has a non-empty `videoTitle` different from `title`
- **WHEN** the user copies a chunk
- **THEN** the clipboard contains the task title line and the parent video title line from the package source summary
- **AND** a legacy package without `videoTitle` copies the unchanged prompt summary without an added parent title line

#### Scenario: All chunks copied offers reset
- **GIVEN** every chunk has been copied in this session
- **WHEN** the bar re-renders
- **THEN** it shows `全部 5 块已复制 ✓`, hides the primary button, and shows a `重来` control that clears the copied marks back to `已复制 0/5`

#### Scenario: Individual chunk chip copies that chunk
- **GIVEN** the user clicks chunk chip 3
- **WHEN** the copy succeeds
- **THEN** the clipboard contains the prompt for `CHUNK-003` and the primary button still targets the earliest uncopied chunk

#### Scenario: Package errors surface stable codes
- **GIVEN** the package directory is missing or damaged, or the chunk index is out of range
- **WHEN** the user triggers a chunk copy
- **THEN** the bar shows the stable error code (`PACKAGE_UNREADABLE`, `CHUNK_OUT_OF_RANGE`, `TASK_NOT_FOUND`) and does not touch the clipboard

#### Scenario: One-click injection pastes chunks in order without sending
- **GIVEN** an active task with 5 chunks and the user clicked the remote input to focus it
- **WHEN** the user clicks `一键注入`
- **THEN** chunk 1 is read and injected immediately (`clear=false`) and chunks 2–5 follow at about 1000ms intervals in order
- **AND** each injection writes the chunk prompt to the clipboard, focuses the remote view, and only invokes Electron paste (no `executeJavaScript`, no Enter, no send click)
- **AND** progress advances from `注入中 1/5` through `注入中 5/5`, each chunk chip shows ✓, the bar shows `注入完成 全部 5 块 ✓`, and the button becomes `重新一键注入`

#### Scenario: Stopping injection leaves remaining chunks unmarked
- **GIVEN** injection has completed 2 of 5 chunks
- **WHEN** the user clicks `停止注入`
- **THEN** no later chunk is scheduled or injected, chips 3–5 remain unmarked, and the copy controls are usable again
- **AND** the button remains `重新一键注入` and an in-flight response that arrives later is ignored

#### Scenario: Re-injection clears the focused input first
- **GIVEN** an earlier injection round has started for the active task
- **WHEN** the user clicks `重新一键注入`
- **THEN** the first chunk is injected with `clear=true`, so the remote view receives focus, select-all, delete, then paste, and later chunks receive `clear=false`
- **AND** the bar warns before and during the round that re-injection clears the current input content

#### Scenario: Main-process injection uses only edit commands and stays validated
- **GIVEN** an active remote view and a trusted `browser:injectPrompt` call
- **WHEN** the text is a string within the 1,000,000-byte limit and the clipboard write succeeds
- **THEN** the main process writes the clipboard before focusing the active view, and calls `focus`, `paste` (and `selectAll`/`delete` only when `clear === true`) with no DOM scripting
- **AND** non-string text returns `CLIPBOARD_INVALID`, oversized text returns `CLIPBOARD_TOO_LARGE`, a missing clipboard returns `CLIPBOARD_UNAVAILABLE`, and no active or destroyed view returns `BROWSER_UNAVAILABLE` without writing the clipboard or pasting

#### Scenario: Injection stops on package, browser, or clipboard errors
- **GIVEN** injection is running
- **WHEN** reading a prompt fails after earlier chunks succeeded, or the active browser/view is unavailable, or the clipboard write fails
- **THEN** the sequence stops, no later chunk is scheduled, already-injected chunks stay marked, and the bar shows the stable error code (`TASK_NOT_FOUND`, `PACKAGE_UNREADABLE`, `CHUNK_OUT_OF_RANGE`, `BROWSER_UNAVAILABLE`, `CLIPBOARD_INVALID`, `CLIPBOARD_TOO_LARGE`, or `CLIPBOARD_UNAVAILABLE`)

#### Scenario: Task switch, browser target change, and unmount cancel injection
- **GIVEN** injection is running for the active task
- **WHEN** the active task changes (including switching back to a previously injected task)
- **THEN** remaining chunks are cancelled, session copied/injection marks reset, and the button returns to `一键注入` for the new task
- **AND** when the active remote view changes site/page or closes during injection, remaining chunks are cancelled, completed marks remain, and the bar leaves the running state
- **AND** unmounting the panel cancels the timer and no later IPC call occurs

#### Scenario: Untrusted senders cannot read prompts or write the clipboard
- **GIVEN** an IPC event whose `senderFrame.origin` is not an allowed local origin
- **WHEN** `packagePrompt:get`, `clipboard:write`, or `browser:injectPrompt` is invoked
- **THEN** the main process returns `UNTRUSTED_SENDER` without reading files, writing the clipboard, focusing, clearing, or pasting

### Requirement: Browser chrome is compact and supports fullscreen
The browser panel header MUST merge the title, preset/custom entries, and custom URL form into one wrapping toolbar row, with the site status and actions on a second row, to leave more height for the remote page. The status row MUST offer a `全屏`/`退出全屏` toggle that is disabled without an active browser; in fullscreen the workspace MUST hide the login bar, task sidebar, and header toolbar while keeping the compact status row and package prompt bar visible, and the remote view bounds MUST follow the enlarged host area. Fullscreen MUST reset when the active browser closes or the panel is unmounted.

#### Scenario: Fullscreen expands the remote view area
- **GIVEN** an active browser session
- **WHEN** the user clicks `全屏`
- **THEN** the workspace switches to single-column full-height layout, the login bar and sidebar are hidden, and the browser header row is hidden
- **AND** the toggle reads `退出全屏`, the status row and prompt bar remain visible, and browser bounds are reported again for the larger host
- **AND** clicking `退出全屏` restores the split layout

#### Scenario: Fullscreen is unavailable without an active browser
- **GIVEN** no browser site is open
- **WHEN** the panel renders
- **THEN** the `全屏` control is disabled

#### Scenario: Closing the browser leaves fullscreen
- **GIVEN** fullscreen is active
- **WHEN** the active browser is closed (for example the site profile is cleared)
- **THEN** fullscreen resets and the normal workspace layout is restored

### Requirement: Browser view bounds follow the main window
The main window MUST keep the local view synced to the window content bounds on resize, and MUST apply the browser view bounds and visibility reported by the local renderer after clamping.

#### Scenario: Main window is resized
- **WHEN** the main window is resized, minimized, restored, or closed
- **THEN** the local view bounds match the window content bounds and the remote view is hidden or closed as appropriate

#### Scenario: Bounds are clamped to the content area
- **WHEN** the renderer reports a rectangle outside the window content bounds or containing invalid numbers
- **THEN** the main process clamps x/y to non-negative and width/height to the remaining content area before applying it
- **AND** rendering the bounds does not change the visibility flag
