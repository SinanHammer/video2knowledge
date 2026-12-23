# application-settings Specification

## Purpose

定义应用级设置的首次选择、任务根目录校验、浏览器预设入口、持久化格式以及损坏或版本过高文件的恢复行为，为所有任务目录提供经过验证的可写位置。

## Requirements

### Requirement: First run requires a valid task root
The application MUST NOT expose task creation until the user selects an absolute directory that the application can create and write within.

#### Scenario: User chooses writable directory
- **GIVEN** no task root has been configured
- **WHEN** the user chooses a writable absolute directory
- **THEN** settings persist with `schemaVersion: 1` and task creation becomes available

#### Scenario: User cancels the directory dialog
- **GIVEN** no task root has been configured
- **WHEN** the user cancels the directory chooser
- **THEN** no settings file is written and task creation remains unavailable

### Requirement: Task root is validated on save and startup
The application MUST validate that the configured task root exists and remains writable, and MUST preserve the last known-good settings when validation fails.

#### Scenario: Configured directory is unavailable
- **GIVEN** settings contain an existing task root path
- **WHEN** that directory no longer exists or is not writable at startup
- **THEN** the application shows a recoverable root-unavailable state
- **AND** it does not silently create a different task root

### Requirement: Default browser entries are persisted
The application MUST store two immutable default browser entries, `deepseek` and `yuanbao`, in `settings.json` and MUST NOT load their pages during the project skeleton.

#### Scenario: Settings written for first time
- **GIVEN** no settings file exists
- **WHEN** the user completes task root selection
- **THEN** settings contain both default entry URLs and `lastOpened.entryId` null

### Requirement: Corrupt settings are not silently replaced
If settings contain invalid JSON, the application MUST enter a recovery mode and MUST move the original file only after the user explicitly chooses to repair or reset.

#### Scenario: Corrupt settings file
- **GIVEN** `settings.json` cannot be parsed as JSON
- **WHEN** the application starts
- **THEN** the file remains unmodified
- **AND** the user sees a choice to cancel or explicitly reset settings

#### Scenario: Explicit reset of corrupt settings
- **GIVEN** corrupt settings are shown
- **WHEN** the user confirms reset
- **THEN** the original file is preserved as `settings.json.corrupt-<UTC timestamp>`
- **AND** a new valid settings file is created only after the user chooses a task root

### Requirement: Future settings versions are distinguished
If settings use a higher supported-version number than the application understands, the application MUST NOT treat the file as corrupt and MUST refuse to overwrite it.

#### Scenario: Settings schema version is too high
- **GIVEN** settings are valid JSON with `schemaVersion` greater than 1
- **WHEN** the application starts
- **THEN** the application shows an upgrade-required state
- **AND** the original settings file remains unmodified until the user explicitly chooses to reset it
