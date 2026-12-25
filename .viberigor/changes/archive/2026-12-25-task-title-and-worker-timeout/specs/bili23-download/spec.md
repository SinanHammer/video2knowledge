# Spec Delta

## ADDED Requirements

### Requirement: Short stage worker jobs time out with a stable error code
For short stage jobs (`kind:'probe-short-link'` and `stage` in `environment`/`link`/`subtitle`/`package`) the application MUST bound the `utilityProcess` job with a 60-second timeout, and on timeout MUST kill the worker child and return a `done` event with `ok:false` and error code `WORKER_TIMEOUT` so the stage leaves `running`, releases `task.lock`, and becomes retryable. The `material` download stage MUST NOT be subject to this timeout, but `fork` or `postMessage` failures MUST return `WORKER_CRASHED` for every job kind.

#### Scenario: Short stage worker never responds
- **GIVEN** an `environment` stage job whose worker emits no `done` event within 60 seconds
- **WHEN** the timeout elapses
- **THEN** the worker child is killed, the stage becomes `failed` with code `WORKER_TIMEOUT`, the task lock is released, and the next start or retry is accepted

#### Scenario: Short link probe during task creation hangs
- **GIVEN** a `probe-short-link` job whose worker emits no `done` event within 60 seconds
- **WHEN** the timeout elapses
- **THEN** the job settles with `WORKER_TIMEOUT` instead of leaving task creation pending forever

#### Scenario: Fork or postMessage throws
- **GIVEN** a stage job whose `utilityProcess.fork` or `child.postMessage` throws
- **WHEN** the job is started
- **THEN** the job settles with `WORKER_CRASHED`, any already-forked child is killed, and the stage becomes `failed` with the task lock released

### Requirement: Environment probe checks config and cookie existence with login guidance
The application SHALL check only for the existence of `bili23`'s `config.json` and `cookie.json` during the environment probe without reading their content. When `config.json` is missing, the stage SHALL become `failed` with code `CONFIG_ERROR` (`needsUser:false`) and `retryAction` instructing the user to run `bili23 --no-color login qr` to initialize configuration and log in; when `cookie.json` is missing, the stage SHALL report `CREDENTIALS_MISSING` with `needsUser:true` and the same login command.

#### Scenario: bili23 config file is missing
- **GIVEN** `bili23 --version` and `bili23 --no-color config path` succeed but the reported `config.json` file does not exist
- **WHEN** the environment probe runs
- **THEN** the stage becomes `failed` with code `CONFIG_ERROR` whose `retryAction` includes `bili23 --no-color login qr`, and no credential file content is read

#### Scenario: Cookie file is missing
- **GIVEN** `config.json` exists but `cookie.json` does not
- **WHEN** the environment probe runs
- **THEN** the stage becomes `needs_user` with code `CREDENTIALS_MISSING` whose `retryAction` includes `bili23 --no-color login qr`
