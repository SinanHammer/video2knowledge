# Spec Delta

## MODIFIED Requirements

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
