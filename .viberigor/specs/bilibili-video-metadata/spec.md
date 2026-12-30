# bilibili-video-metadata Specification

## Purpose

以匿名方式读取 B 站公开视频元数据，落地分区层级、标签、UP 主、发布时间、时长、统计与简介，并通过内置 `tid_v2` 映射把分区 ID 转成中文主分区/子分区，供任务工作区展示、搜索和按分区筛选。

## Requirements

### Requirement: Public metadata is fetched anonymously
The system SHALL fetch video metadata for a task's BV identifier using only anonymous public JSON requests without sending cookies or login credentials, retrieving zone identifiers, title, description, publication time, duration, uploader, view/like/danmaku stats, archive tags, the target video's own `pages[]` part list ordered by ascending page with trimmed `part` (falling back to video `data.title`) and positive finite duration (falling back to `data.duration`), and the optional `ugc_season` collection from the same `view` response. The view response MUST have `code === 0`, object `data`, `data.bvid` matching the requested BVID, non-empty trimmed `data.title`, a non-empty object array `pages`, unique positive-integer page numbers, a positive safe-integer `cid` per page, and valid per-page duration; invalid part data MUST fail with `METADATA_FETCH_FAILED`. The collection SHALL be normalized to `null` when `ugc_season` is absent or `null`, and to an object with positive safe-integer `id`, non-empty trimmed `title`, and `sections` in response order, each with non-empty trimmed `title` and `episodes` in response order, each episode having a valid `bvid`, non-empty trimmed `title` (falling back to trimmed `arc.title`), positive-integer `page` from `page.page` defaulting to `1` only when `page` or `page.page` is missing or `null` (a present but non-positive-integer or non-safe-integer value makes the episode malformed and skipped, never coerced to `1`), and positive finite duration from `page.duration` falling back to `arc.duration`. Malformed collection sections or episodes MUST be skipped or degrade the collection to `null` without failing the metadata fetch. Missing or malformed optional metadata fields (`tid_v2`, stats, uploader, description, publication time, or zero/absent `duration` outside page-duration fallback) MUST continue to degrade to uncategorized, null, or default values rather than failing the fetch.

#### Scenario: Successful metadata fetch
- **GIVEN** a task with a valid BV identifier
- **WHEN** the public `view` and archive-tag interfaces return successful responses with valid pages and a collection
- **THEN** the normalized metadata contains `tid`, `tid_v2`, title, description, publication time, duration, uploader, stats, tags, `pages` with each page's episode number, title, and duration ordered by ascending episode number, and `collection` with the season id, title, sections, and episodes in response order
- **AND** each collection episode contains its `bvid`, `page` (defaulting to 1), trimmed title, and duration
- **AND** the outbound requests carry no `Cookie` header

#### Scenario: Metadata fetch without a collection
- **GIVEN** a view response with valid target `bvid` and valid pages but no `ugc_season` or `ugc_season: null`
- **WHEN** metadata is fetched successfully with tags
- **THEN** the normalized metadata still succeeds with `pages` and `collection: null`

#### Scenario: Malformed collection degrades without failing metadata
- **GIVEN** a view response with valid target `bvid` and valid pages whose `ugc_season` has malformed sections, malformed episodes, or invalid episode fields
- **WHEN** metadata is fetched successfully with tags
- **THEN** the metadata fetch still succeeds with `pages` and other metadata fields preserved
- **AND** malformed sections or episodes are skipped, and a collection with no valid sections becomes `null`

#### Scenario: Metadata request fails
- **GIVEN** either public interface times out, returns a non-success HTTP status, invalid JSON, or a non-zero JSON code, or the view response has a mismatched `bvid` or invalid `pages` data
- **WHEN** metadata is fetched for a task
- **THEN** the attempt fails with `METADATA_FETCH_FAILED`
- **AND** no task stage status is changed

#### Scenario: Optional metadata fields still degrade without failing
- **GIVEN** a view response with valid target `bvid` and valid pages but a missing or unknown `tid_v2`, missing or malformed stats, owner, description, or publication time, and `duration` of 0
- **WHEN** metadata is fetched successfully with tags
- **THEN** the normalized metadata still succeeds with `pages`, main category `未分类`, and null or default values for the missing fields
- **AND** the valid part list is preserved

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
The system SHALL persist metadata in the task record's optional `metadata` field, including optional `pages` and optional nullable `collection`, and a successful fetch MUST write the normalized fields, cloned part list, and cloned collection (`null` when the video has no collection). A failed fetch MUST record `status: 'failed'`, `lastAttemptAt`, and `errorCode` without altering task stages or discarding previously cached metadata fields, cached `pages`, cached `collection` (including `null`), or `fetchedAt`.

#### Scenario: Successful metadata is persisted
- **GIVEN** a task without metadata
- **WHEN** metadata is fetched successfully with pages and a collection
- **THEN** `task.json` stores `metadata.status: 'ok'`, `fetchedAt`, `lastAttemptAt`, `errorCode: null`, the normalized fields, the cloned `pages` list, and the cloned `collection`
- **AND** reloading the task returns the same metadata, pages, and collection

#### Scenario: Successful metadata without a collection is persisted as null
- **GIVEN** a task without metadata
- **WHEN** metadata is fetched successfully with pages and `collection: null`
- **THEN** `task.json` stores `metadata.status: 'ok'` and `metadata.collection: null`
- **AND** reloading the task returns `collection: null`

#### Scenario: First fetch fails
- **GIVEN** a task without metadata
- **WHEN** its first metadata fetch fails
- **THEN** `metadata.status` is `failed`, `lastAttemptAt` and `errorCode` are set, `fetchedAt` is null, `mainCategory` is `未分类`, and no `pages` or `collection` are cached
- **AND** all seven stages remain unchanged

#### Scenario: Manual refresh fails after a previous success
- **GIVEN** a task with cached successful metadata including `pages` and `collection`
- **WHEN** a manual refresh fails
- **THEN** `metadata.status` becomes `failed` with a new `lastAttemptAt`
- **AND** the previously cached fields, `pages`, `collection`, and `fetchedAt` remain available
- **AND** all seven stages remain unchanged

### Requirement: Legacy task records remain readable without metadata
The system MUST read `schemaVersion: 1` records with no metadata or with metadata lacking `pages` or `collection`, treat missing metadata as never fetched, keep valid cached metadata readable, preserve unknown top-level fields, and MUST NOT require a migration step. Refreshing such a task through the normal metadata path SHALL persist `pages` and `collection` (or `null` when no collection) without rewriting unrelated fields or changing task stages.

#### Scenario: Legacy task loads
- **GIVEN** a `schemaVersion: 1` task file without `displayName` or `metadata`
- **WHEN** the task is loaded and summarized
- **THEN** the task is valid and its summary omits `displayName` and `metadata`
- **AND** unrelated unknown top-level fields remain in the record when written back

#### Scenario: Legacy metadata without pages or collection stays readable and can be refreshed
- **GIVEN** a `schemaVersion: 1` task file whose cached `metadata.status` is `ok` or `failed` but has no `pages` or no `collection`
- **WHEN** the task is loaded and summarized
- **THEN** the task is valid and retains its existing metadata fields without failing or migrating
- **AND** after a successful refresh through the normal metadata path, `metadata.pages` and `metadata.collection` are persisted, unrelated unknown top-level fields are preserved, and task stages are unchanged
