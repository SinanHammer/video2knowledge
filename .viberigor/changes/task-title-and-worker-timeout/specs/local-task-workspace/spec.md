# Spec Delta

## ADDED Requirements

### Requirement: Task list displays the parsed video title
The application SHALL display each task in the task list using `source.title` once the `link` stage has populated it, and SHALL fall back to `BV号 · P<n>` (or `BV号` when no episode number is present) when the title is empty; a title longer than 60 Unicode code points SHALL be truncated with an ellipsis for display while the element's native tooltip preserves the complete title. The task list SHALL refresh while a stage is running so a newly parsed title appears without restarting the application.

#### Scenario: Title appears after link succeeds
- **GIVEN** a task created from a B站 video URL with an empty `source.title`
- **WHEN** the `link` stage succeeds and writes `source.title` into `task.json`
- **THEN** the task list shows the video title on the next poll without restarting the application

#### Scenario: Legacy task without title
- **GIVEN** an existing task whose `source.title` is empty
- **WHEN** the task list is rendered or reloaded
- **THEN** the item label contains the BV identifier and episode number and is never blank

#### Scenario: Long title in narrow sidebar
- **GIVEN** a task whose `source.title` exceeds 60 code points
- **WHEN** the task list is rendered
- **THEN** the visible label is truncated with an ellipsis on a single line, and the native tooltip contains the complete original title
