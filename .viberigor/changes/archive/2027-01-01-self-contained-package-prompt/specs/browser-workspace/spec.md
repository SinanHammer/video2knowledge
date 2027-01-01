# Spec Delta

## MODIFIED Requirements

### Requirement: Package prompts are composed locally and copied to the clipboard
The application MUST render a compact one-row "任务包提示词" bar in the browser panel whenever the local renderer has an active task with a generated package, regardless of whether the active site is a preset entry or a custom entry. The bar MUST show a "复制指令" button and a separate "一键注入" button, MUST prompt the user to click the remote input first to focus, and MUST state that the prompt already contains the complete processing rules, output template, checklist, video information and all chunk subtitles so no manual `package/` upload or script execution is needed. Clicking "复制指令" reads the task's `package/` directory via the trusted `packagePrompt:get` channel and writes the self-contained prompt — containing the full `instructions.md`, `output-template.md`, `checklist.md`, the task title and optional parent video title, and all chunk subtitle evidence in order — to the system clipboard via the trusted `clipboard:write` channel. The prompt MUST NOT require uploading `package/` or executing scripts and MUST NOT reference `SKILL.md`, `references/` or `scripts/`.

Clicking "一键注入" MUST call `packagePrompt:get` once and invoke the trusted `browser:injectPrompt(text, clear)` channel once, whose main-process handler validates the text (string, at most 1,000,000 UTF-8 bytes), writes it to the system clipboard, focuses the active remote view, and — only when `clear` is true — selects all and deletes the focused input content before invoking Electron's paste edit command. Oversized complete prompts MUST fail with `CLIPBOARD_TOO_LARGE` without truncating subtitle evidence. Injection MUST NOT execute page scripts, read or write the remote DOM, press Enter, trigger sending, or repeat on a timer. After the first injection round for the active task, the button MUST become "重新一键注入" and pass `clear=true`; the bar MUST warn that re-injection clears the current input content. Prompt read failures, a missing active browser or view, and clipboard failures MUST surface the stable error code and leave the button ready for retry. Untrusted senders to `browser:injectPrompt` MUST receive `UNTRUSTED_SENDER` without writing the clipboard, focusing, clearing, or pasting. Switching the active task or unmounting the panel MUST reset the session injection state; switching the active remote browser target during an in-flight injection MUST NOT paste unrelated content. The remote view MUST keep `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, and no preload API. The section MUST NOT render for remote pages or expose clipboard or injection access to them.

#### Scenario: Compact bar renders for the active task
- **GIVEN** a task with a package of 5 chunks is open
- **WHEN** the browser panel renders (for any open site or none)
- **THEN** the bar shows `复制指令`, `一键注入`, and a hint to click the remote input first
- **AND** the hint states that the prompt contains the complete rules, template, checklist, video information and all subtitles and needs no manual `package/` upload
- **AND** without an open task it shows a placeholder instead of buttons

#### Scenario: Copy button writes the self-contained prompt
- **GIVEN** an active task with a generated package
- **WHEN** the user clicks `复制指令` and the copy succeeds
- **THEN** the system clipboard contains the self-contained prompt with the full processing rules, output template, checklist, task title with optional parent video title, and all chunk cue lines in order
- **AND** the prompt contains no instruction to upload `package/` or run scripts and no reference to `SKILL.md`, `references/`, `scripts/`, `source.json`, `evidence.json` or `evidence/CHUNK-*.md`

#### Scenario: One-click injection pastes the prompt once without sending
- **GIVEN** an active task and the user clicked the remote input to focus it
- **WHEN** the user clicks `一键注入`
- **THEN** `packagePrompt:get` is called once and `browser:injectPrompt` is called once with `clear=false`
- **AND** the main process writes the self-contained prompt to the clipboard, focuses the remote view, and only invokes Electron paste (no `executeJavaScript`, no Enter, no send click, no timer)
- **AND** the button becomes `重新一键注入` and the bar shows the focus hint, the self-contained prompt note and the re-injection warning

#### Scenario: Re-injection clears the focused input first
- **GIVEN** an earlier injection round has started for the active task
- **WHEN** the user clicks `重新一键注入`
- **THEN** `browser:injectPrompt` is called once with `clear=true`, so the remote view receives focus, select-all, delete, then paste
- **AND** the bar warns before and during the round that re-injection clears the current input content

#### Scenario: Main-process injection uses only edit commands and stays validated
- **GIVEN** an active remote view and a trusted `browser:injectPrompt` call
- **WHEN** the text is a string within the 1,000,000-byte limit and the clipboard write succeeds
- **THEN** the main process writes the clipboard before focusing the active view, and calls `focus`, `paste` (and `selectAll`/`delete` only when `clear === true`) with no DOM scripting
- **AND** non-string text returns `CLIPBOARD_INVALID`, oversized text returns `CLIPBOARD_TOO_LARGE`, a missing clipboard returns `CLIPBOARD_UNAVAILABLE`, and no active or destroyed view returns `BROWSER_UNAVAILABLE` without writing the clipboard or pasting

#### Scenario: Oversized complete prompt fails without truncation
- **GIVEN** an active task whose self-contained prompt exceeds 1,000,000 UTF-8 bytes
- **WHEN** the user clicks `复制指令` or `一键注入`
- **THEN** the clipboard or injection call fails with `CLIPBOARD_TOO_LARGE`, no truncated prompt is written or pasted, the bar shows the stable error code, and the button stays available for retry

#### Scenario: Package, browser, or clipboard errors surface stable codes
- **GIVEN** an active task
- **WHEN** reading the prompt fails (`PACKAGE_UNREADABLE`, `TASK_NOT_FOUND`), the active browser/view is unavailable (`BROWSER_UNAVAILABLE`), or the clipboard write fails (`CLIPBOARD_INVALID`, `CLIPBOARD_TOO_LARGE`, `CLIPBOARD_UNAVAILABLE`)
- **THEN** the bar shows the stable error code, no later injection is scheduled, and the button stays available for retry

#### Scenario: Task switch and unmount reset injection state
- **GIVEN** an injection round has started for the active task
- **WHEN** the active task changes (including switching back to a previously injected task) or the panel is unmounted
- **THEN** no in-flight response changes the new task's state, and the button returns to `一键注入` for the new task

#### Scenario: Untrusted senders cannot read prompts or write the clipboard
- **GIVEN** an IPC event whose `senderFrame.origin` is not an allowed local origin
- **WHEN** `packagePrompt:get`, `clipboard:write`, or `browser:injectPrompt` is invoked
- **THEN** the main process returns `UNTRUSTED_SENDER` without reading files, writing the clipboard, focusing, clearing, or pasting
