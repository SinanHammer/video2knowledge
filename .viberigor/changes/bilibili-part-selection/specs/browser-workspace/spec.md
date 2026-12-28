# Spec Delta

## MODIFIED Requirements

### Requirement: Package prompts are composed locally and copied to the clipboard
The application MUST render a compact one-row "任务包提示词" bar in the browser panel whenever the local renderer has an active task with a generated package, regardless of whether the active site is a preset entry or a custom entry. The bar MUST show copy progress, one small per-chunk status chip for each evidence chunk (clickable to copy that chunk), and a primary "复制第 N 块" button that always targets the next uncopied chunk in order (1→N). Clicking a chunk chip or the primary button reads the task's `package/` directory (via the trusted `packagePrompt:get` channel) and writes the composed prompt — the complete web-adapted processing rules (including knowledge compilation and report routing), the v0.6 output template, the self-check checklist, the video metadata summary (including the task title and, when `source.json` carries a non-empty `videoTitle` different from the title, a parent video title line), and that chunk's timestamped subtitle evidence — to the system clipboard (via the trusted `clipboard:write` channel). When all chunks are copied the bar MUST show a completed state, hide the primary button, and offer a "重来" control that clears the session's copied marks. The application MUST NOT inject text into the remote page, operate its DOM, or send anything automatically; pasting and sending remain manual user actions. Copied marks are session state and reset when the active task changes. The section MUST NOT render for remote pages or expose clipboard access to them.

#### Scenario: Compact bar renders for the active task
- **GIVEN** a task with a package of 5 chunks is open
- **WHEN** the browser panel renders (for any open site or none)
- **THEN** the bar shows progress `已复制 0/5`, five small chunk chips, and a primary button `复制第 1 块`
- **AND** without an open task it shows a placeholder instead of chips or buttons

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

#### Scenario: Untrusted senders cannot read prompts or write the clipboard
- **GIVEN** an IPC event whose `senderFrame.origin` is not an allowed local origin
- **WHEN** `packagePrompt:get` or `clipboard:write` is invoked
- **THEN** the main process returns `UNTRUSTED_SENDER` without reading files or writing the clipboard
