# Spec Delta

## MODIFIED Requirements

### Requirement: Default browser entries are persisted
The application MUST store two immutable default browser entries, `deepseek` and `yuanbao`, in `settings.json` and MUST allow custom HTTPS entries to be appended to `browserEntries` only when the user opts in.

#### Scenario: Settings written for first time
- **GIVEN** no settings file exists
- **WHEN** the user completes task root selection
- **THEN** settings contain both default entry URLs and `lastOpened.entryId` null

#### Scenario: Custom entry is remembered and persisted
- **GIVEN** settings are valid and the browser panel has a custom HTTPS URL with remember enabled
- **WHEN** the user opens the custom site
- **THEN** an entry with a unique id, label, and HTTPS URL without fragment is appended after the two defaults and written atomically with `schemaVersion: 1`

#### Scenario: Custom entry is temporary
- **GIVEN** settings are valid and the browser panel has a custom HTTPS URL with remember disabled
- **WHEN** the user opens the custom site
- **THEN** `browserEntries` is unchanged and `lastOpened.entryId` is set to null

#### Scenario: Existing settings keep defaults and valid custom entries
- **GIVEN** `settings.json` contains only default entries, or includes valid custom entries, duplicate ids/hostnames, or invalid custom entries
- **WHEN** settings are loaded
- **THEN** the two defaults are always present first and valid custom entries are appended after them
- **AND** invalid or duplicate custom entries are ignored without rewriting the file on load

#### Scenario: Settings write paths keep custom entries
- **GIVEN** settings contain valid custom entries
- **WHEN** the task root is saved, `lastOpened` is updated, or a custom entry is saved
- **THEN** the rewritten `browserEntries` still contains the two defaults followed by the valid custom entries

#### Scenario: Settings that cannot be loaded are not overwritten
- **GIVEN** `settings.json` is corrupt or has a schema version newer than 1
- **WHEN** a browser action attempts to update `lastOpened` or save a custom entry
- **THEN** the original file remains unmodified and the action returns `SETTINGS_CORRUPT` or `SETTINGS_TOO_NEW`

#### Scenario: Unknown fields are preserved
- **GIVEN** `settings.json` contains unknown top-level fields
- **WHEN** settings are loaded or saved
- **THEN** those unknown fields are preserved in the written file
