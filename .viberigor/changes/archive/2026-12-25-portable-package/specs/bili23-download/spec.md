# Spec Delta

## MODIFIED Requirements

### Requirement: Environment probe records version and credential precheck
The application SHALL run `bili23 --version` and `bili23 --no-color config path` for the environment stage, record the matched `bili23 <semver>` version in the succeeded stage's message, and MUST determine credential configuration only by checking whether `cookie.json` exists in the config file's directory, without reading any credential file content. When spawning `bili23` fails with `ENOENT`, the stage MUST become `failed` with code `BILI23_NOT_FOUND` and `needsUser:false`, and the error MUST carry single-line install guidance that names the install command `pip install bili23-downloader`, the verification command `bili23 --version` on `PATH`, the login command `bili23 --no-color login qr`, and a retry action; the application MUST NOT download or install `bili23` automatically.

#### Scenario: Version is recorded on success
- **GIVEN** `bili23 --version` exits 0 with output matching `bili23 <semver>`
- **WHEN** the environment stage runs
- **THEN** the stage becomes `succeeded` and its message contains the matched version string

#### Scenario: Credential missing waits for the user
- **GIVEN** version probe succeeds and no `cookie.json` exists next to the config file
- **WHEN** the environment stage runs
- **THEN** the stage becomes `needs_user` with code `CREDENTIALS_MISSING` and a retry action instructing `bili23 --no-color login qr`
- **AND** no credential file content is read

#### Scenario: CLI missing fails with install guidance
- **GIVEN** spawning `bili23` fails with ENOENT
- **WHEN** the environment stage runs
- **THEN** the stage becomes `failed` with code `BILI23_NOT_FOUND` and a single-line `retryAction` containing `pip install bili23-downloader`, `bili23 --version`, `PATH`, `bili23 --no-color login qr` and a retry instruction

#### Scenario: Version output unrecognized
- **GIVEN** `bili23 --version` exits 0 but the output does not match `bili23 <semver>`
- **WHEN** the environment stage runs
- **THEN** the stage becomes `failed` with code `BILI23_VERSION_UNKNOWN`
