# Spec Delta

## MODIFIED Requirements

### Requirement: Task root is validated on save and startup
The application MUST validate that the configured task root exists and remains writable, and MUST preserve the last known-good settings when validation fails. While the configured task root is unavailable, task channels (`tasks:list`, `tasks:get`, `tasks:create`, `tasks:retry`, `tasks:cancelStage`, `tasks:deleteVideo`, `results:*`) MUST return `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` and the task panel MUST show a recoverable root-unavailable state while keeping the last loaded task list; application startup MUST skip task normalization instead of failing or creating another root.

#### Scenario: Configured directory is unavailable
- **GIVEN** settings contain an existing task root path
- **WHEN** that directory no longer exists or is not writable at startup
- **THEN** the application shows a recoverable root-unavailable state
- **AND** it does not silently create a different task root

#### Scenario: Task channels agree with settings on an unavailable root
- **GIVEN** the configured task root directory was deleted and `settings:get` reports `ROOT_UNAVAILABLE`
- **WHEN** the task panel requests `tasks:list` or another task channel
- **THEN** the channel returns `{ ok: false, code: 'ROOT_UNAVAILABLE', message }` and the panel shows the root-unavailable state with a task-root selection control instead of an empty list
