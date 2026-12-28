# Spec Delta

## ADDED Requirements

### Requirement: Task package and prompt preserve parent video title
When a task has a non-empty `source.videoTitle`, the application SHALL write that value as the optional `videoTitle` field of `package/source.json`; when absent, it MUST omit the field. The evidence fingerprint input set MUST NOT include `videoTitle` and `rulesVersion` MUST remain `1.1.0`. Package integrity verification SHALL accept a missing `videoTitle` or a string value and reject a non-string value with `PACKAGE_VERIFY_FAILED`. The composed package prompt SHALL always show the task title and SHALL append a parent video title line only when `videoTitle` is non-empty after trimming and differs from the task title; legacy packages without `videoTitle` MUST remain readable, verifiable and prompted unchanged.

#### Scenario: New multi-part package records both titles
- **GIVEN** a task whose `source.title` is a part title and `source.videoTitle` is the video-level title
- **WHEN** the evidence package is built
- **THEN** `package/source.json` contains both `title` and `videoTitle`
- **AND** `rulesVersion` is `1.1.0` and the computed `evidenceSha256` does not depend on `videoTitle`

#### Scenario: Legacy package without videoTitle remains valid
- **GIVEN** an existing package whose `source.json` has no `videoTitle`, a valid `evidenceSha256` and `rulesVersion` `1.1.0`
- **WHEN** package integrity verification and prompt composition run
- **THEN** verification succeeds, the prompt equals the legacy prompt format without a parent title line, and an identical-fingerprint regeneration keeps the existing package unchanged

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
