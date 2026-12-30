# Spec Delta

## MODIFIED Requirements

### Requirement: Task list supports local search, filters, and flat display
The application SHALL filter the loaded task list locally by a case-insensitive search over title, custom display name, BV identifier, uploader, tags, and category names, and SHALL combine it with main-category, sub-category, and aggregate status filters. Matching tasks SHALL be displayed as a single flat list in `createdAt` descending order with no main-category grouping or collapsible group headers; clearing all conditions SHALL restore every task in the same order.

#### Scenario: Search matches metadata fields case-insensitively
- **GIVEN** loaded tasks with titles, display names, uploaders, tags, and category names
- **WHEN** the user enters a mixed-case query
- **THEN** the list shows exactly the tasks whose title, display name, BV identifier, uploader, tag, or category name matches case-insensitively
- **AND** no network or IPC request is made for the filter operation

#### Scenario: Combined filters narrow the list
- **GIVEN** tasks across multiple main categories and aggregate statuses
- **WHEN** the user selects a main category, a linked sub-category, and a task status
- **THEN** only tasks matching all three conditions and the search query are shown
- **AND** choosing a main category updates the available sub-category options

#### Scenario: Tasks are displayed flat without grouping
- **GIVEN** tasks with known main categories and tasks without metadata
- **WHEN** the list renders
- **THEN** all matching tasks are rendered directly in the task list in `createdAt` descending order
- **AND** no category group headers or collapsible group containers exist

#### Scenario: Clearing filters restores all tasks
- **GIVEN** active search text and category/status filters
- **WHEN** the user clears all conditions
- **THEN** all loaded tasks are shown again in `createdAt` descending order with no filter applied

## RENAMED Requirements

- FROM: `### Requirement: Task list supports local search, filters, and category grouping`
- TO: `### Requirement: Task list supports local search, filters, and flat display`
