# bilibili-video-metadata Specification

## Purpose

以匿名方式读取 B 站公开视频元数据，落地分区层级、标签、UP 主、发布时间、时长、统计与简介，并通过内置 `tid_v2` 映射把分区 ID 转成中文主分区/子分区，供任务工作区展示、搜索和按分区整理。

## Requirements

### Requirement: Public metadata is fetched anonymously
The system SHALL fetch video metadata for a task's BV identifier using only anonymous public JSON requests without sending cookies or login credentials, retrieving zone identifiers, title, description, publication time, duration, uploader, view/like/danmaku stats and archive tags.

#### Scenario: Successful metadata fetch
- **GIVEN** a task with a valid BV identifier
- **WHEN** the public `view` and archive-tag interfaces return successful responses
- **THEN** the normalized metadata contains `tid`, `tid_v2`, title, description, publication time, duration, uploader, stats and tags
- **AND** the outbound requests carry no `Cookie` header

#### Scenario: Metadata request fails
- **GIVEN** either public interface times out, returns a non-success HTTP status, invalid JSON, or a non-zero JSON code
- **WHEN** metadata is fetched for a task
- **THEN** the attempt fails with `METADATA_FETCH_FAILED`
- **AND** no task stage status is changed

### Requirement: Zone identifiers resolve through the bundled tid_v2 map
The system SHALL resolve `tid_v2` to Chinese main-category and sub-category names using the bundled `tid_v2` snapshot, SHALL ignore empty `tname`/`tname_v2` strings from the interface, and MUST use `未分类` (with no sub-category) for a missing, unknown, or malformed `tid_v2`.

#### Scenario: Known tid_v2 resolves
- **GIVEN** a video whose `view` response has a `tid_v2` present in the bundled map
- **WHEN** the metadata is normalized
- **THEN** `mainCategory` and `subCategory` equal the mapped Chinese names for that `tid_v2`

#### Scenario: Unknown or missing tid_v2 degrades to uncategorized
- **GIVEN** a video whose `tid_v2` is absent or not present in the bundled map
- **WHEN** the metadata is normalized
- **THEN** `mainCategory` is `未分类` and `subCategory` is null

### Requirement: Metadata is cached in task.json and failures preserve cache
The system SHALL persist metadata in the task record's optional `metadata` field, and a failed fetch MUST record `status: 'failed'`, `lastAttemptAt`, and `errorCode` without altering task stages or discarding previously cached metadata fields or `fetchedAt`.

#### Scenario: Successful metadata is persisted
- **GIVEN** a task without metadata
- **WHEN** metadata is fetched successfully
- **THEN** `task.json` stores `metadata.status: 'ok'`, `fetchedAt`, `lastAttemptAt`, `errorCode: null` and the normalized fields
- **AND** reloading the task returns the same metadata

#### Scenario: First fetch fails
- **GIVEN** a task without metadata
- **WHEN** its first metadata fetch fails
- **THEN** `metadata.status` is `failed`, `lastAttemptAt` and `errorCode` are set, `fetchedAt` is null, `mainCategory` is `未分类`
- **AND** all seven stages remain unchanged

#### Scenario: Manual refresh fails after a previous success
- **GIVEN** a task with cached successful metadata
- **WHEN** a manual refresh fails
- **THEN** `metadata.status` becomes `failed` with a new `lastAttemptAt`
- **AND** the previously cached fields and `fetchedAt` remain available

### Requirement: Legacy task records remain readable without metadata
The system MUST read `task.json` records with `schemaVersion: 1` that have no `metadata` field, treat them as never fetched, preserve unknown top-level fields, and MUST NOT require a migration step.

#### Scenario: Legacy task loads
- **GIVEN** a `schemaVersion: 1` task file without `displayName` or `metadata`
- **WHEN** the task is loaded and summarized
- **THEN** the task is valid and its summary omits `displayName` and `metadata`
- **AND** unrelated unknown top-level fields remain in the record when written back
