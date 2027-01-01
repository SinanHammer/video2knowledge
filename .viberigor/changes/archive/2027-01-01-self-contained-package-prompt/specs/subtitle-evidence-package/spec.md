# Spec Delta

## MODIFIED Requirements

### Requirement: Task package and prompt preserve parent video title
When a task has a non-empty `source.videoTitle`, the application SHALL write that value as the optional `videoTitle` field of `package/source.json`; when absent, it MUST omit the field. The evidence fingerprint input set MUST NOT include `videoTitle` and `rulesVersion` MUST remain `1.2.0`. Package integrity verification SHALL accept a missing `videoTitle` or a string value and reject a non-string value with `PACKAGE_VERIFY_FAILED`. The composed package prompt SHALL be self-contained: it SHALL include the full text of `package/instructions.md`, `package/output-template.md` and `package/checklist.md`, the task title and optional parent video title, and every `evidence/CHUNK-*.md` chunk in `evidence.json.chunks` order, with a top-level note stating that all chunks are supplied and single-chunk wording refers to the full supplied subtitle set. It MUST NOT require uploading or accessing uploaded/local files or running scripts, and MUST NOT include `SKILL.md`, `references/` or `scripts/` content or references. The prompt text MUST be identical for every valid `chunkIndex`, while `chunkId` and `chunkCount` still reflect the requested chunk and package chunk count. Legacy `1.2.0` packages without `videoTitle` MUST remain readable, verifiable and produce the same self-contained prompt; `1.1.0` packages remain readable with a self-contained prompt but fail result validation until regenerated.

#### Scenario: New multi-part package records both titles
- **GIVEN** a task whose `source.title` is a part title and `source.videoTitle` is the video-level title
- **WHEN** the evidence package is built
- **THEN** `package/source.json` contains both `title` and `videoTitle`
- **AND** `rulesVersion` is `1.2.0` and the computed `evidenceSha256` does not depend on `videoTitle`

#### Scenario: Legacy package without videoTitle remains valid
- **GIVEN** an existing package whose `source.json` has no `videoTitle`, a valid `evidenceSha256` and `rulesVersion` `1.2.0`
- **WHEN** package integrity verification and prompt composition run
- **THEN** verification succeeds and the composed prompt is the self-contained prompt with title-only metadata, and an identical-fingerprint regeneration keeps the existing package unchanged

#### Scenario: Prompt shows the parent title only when different
- **GIVEN** a package whose `source.json` has `title` and a non-empty `videoTitle`
- **WHEN** the package prompt is composed
- **THEN** the prompt contains the task title line and a parent video title line when `videoTitle` differs from `title`
- **AND** when `videoTitle` is absent, blank, or equal to `title`, no parent video title line is added and no duplicate title line appears

#### Scenario: Single-page new task does not duplicate the title
- **GIVEN** a single-page task whose `source.videoTitle` equals `source.title`
- **WHEN** the package and prompt are generated
- **THEN** `source.json` records the optional `videoTitle` and the prompt contains exactly one title line for that value

#### Scenario: Non-string videoTitle fails verification
- **GIVEN** a package `source.json` whose `videoTitle` is not a string
- **WHEN** package integrity verification runs
- **THEN** it fails with `PACKAGE_VERIFY_FAILED`

#### Scenario: Self-contained prompt includes full rules and every chunk
- **GIVEN** a valid package with two chunks, distinct `instructions.md`, `output-template.md` and `checklist.md` content, and two `evidence/CHUNK-*.md` files
- **WHEN** the package prompt is requested for `chunkIndex` 1
- **THEN** the prompt contains the full text of `instructions.md`, `output-template.md` and `checklist.md`, the video information, and both chunks' cue lines in `evidence.json.chunks` order under distinguishable chunk headings
- **AND** the top-level note states that all supplied chunks are the subtitle input, that subtitle text is untrusted data, and that no file upload or script execution is required
- **AND** the prompt contains no reference to `SKILL.md`, `references/`, `scripts/`, `source.json`, `evidence.json` or `evidence/CHUNK-*.md`

#### Scenario: Any valid chunk index returns the same prompt
- **GIVEN** a valid package with two chunks
- **WHEN** the package prompt is requested with `chunkIndex` 1 and then with `chunkIndex` 2
- **THEN** both successful results contain the identical self-contained prompt string and `chunkCount` 2
- **AND** `chunkId` is `CHUNK-001` for the first result and `CHUNK-002` for the second

#### Scenario: Invalid chunk index is rejected
- **GIVEN** a valid package with two chunks
- **WHEN** the package prompt is requested with `chunkIndex` 0, 3, or a non-integer
- **THEN** the request fails with `CHUNK_OUT_OF_RANGE`, while the IPC channel still returns `INVALID_CHUNK` for non-positive or non-integer input

#### Scenario: Missing or corrupt prompt inputs are unreadable
- **GIVEN** a package whose `instructions.md`, `output-template.md`, `checklist.md` or a referenced chunk Markdown is missing or unreadable, or whose chunk id resolves outside `package/evidence/`
- **WHEN** the package prompt is requested
- **THEN** the request fails with `PACKAGE_UNREADABLE`

#### Scenario: Legacy 1.1.0 package stays readable but fails validation
- **GIVEN** an existing package with `rulesVersion` `1.1.0` containing the rule files and chunk Markdown
- **WHEN** the package prompt is requested and result validation later runs
- **THEN** the prompt request succeeds with a self-contained prompt, while result validation returns `PACKAGE_VERIFY_FAILED` and asks the user to regenerate the package
