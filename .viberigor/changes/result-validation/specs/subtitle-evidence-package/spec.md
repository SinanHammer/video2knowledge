# Spec Delta

## MODIFIED Requirements

### Requirement: Evidence fingerprint and version rollback invalidate stale final notes
The application SHALL compute `evidenceSha256` as the lowercase-hex SHA-256 of canonical JSON over `{rulesVersion, bvid, episodeNumber, title, uploader, durationSeconds, subtitlePath, subtitleType, language, cues, chunks}` (excluding `generatedAt`), and treat `package` as the sole evidence commit point. On first generation it MUST set `revision` to at least 1 without an `EVIDENCE_VERSION_CHANGED` notice; on an identical fingerprint it MUST verify the existing `package/` and keep `revision`, `generatedAt`, `manual`, `result` and `notes/final.md` unchanged; on a changed fingerprint it MUST first copy `notes/final.md` to `archive/<timestamp>/final.md` and delete the original, mark any `current` `final-note` artifact `superseded`, then increment `revision`, clear `paths.finalNote`, set `result.status='awaiting_result'`, `result.userResultPath=null`, `result.validation=null`, reset `manual` to `needs_user` and `result` to `pending` with `EVIDENCE_VERSION_CHANGED`, and only then commit the new `package/` via directory swap.

#### Scenario: Same fingerprint is idempotent
- **GIVEN** `package` succeeded with `evidenceSha256` `abc` and `revision` 1, and `notes/final.md` exists
- **WHEN** the package is regenerated with identical inputs and rules
- **THEN** `revision`, `generatedAt`, `notes/final.md` and `result.status` are unchanged

#### Scenario: Changed fingerprint archives the old final note before swapping
- **GIVEN** a final note exists at `notes/final.md` and a regenerated package has a different `evidenceSha256`
- **WHEN** the package stage commits
- **THEN** the old note is copied to `archive/<timestamp>/final.md` and removed from `notes/final.md` before `package/` is swapped
- **AND** `paths.finalNote` is null, the old `final-note` artifact is `superseded`, `result.status` is `awaiting_result`, `manual` is `needs_user`, `result` is `pending` with `EVIDENCE_VERSION_CHANGED`, and `package.revision` increments

#### Scenario: Archive failure leaves both old evidence and old note intact
- **GIVEN** archiving the old `notes/final.md` fails
- **WHEN** the package stage commits
- **THEN** the stage becomes `failed` with `PACKAGE_ARCHIVE_FAILED`, `package/` and `notes/final.md` remain unchanged, and `packageRevision` is not incremented
