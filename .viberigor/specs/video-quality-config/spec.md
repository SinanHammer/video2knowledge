# video-quality-config Specification

## Purpose

系统允许配置默认视频下载质量（1080P/720P/480P/360P/源画质（需大会员，值=0）），环境检查阶段自动写入 bili23 配置；选源画质下载失败给出 VIDEO_QUALITY_UNAVAILABLE 错误提示

## Requirements

### Requirement: Default video quality config
系统 SHALL 允许配置默认视频下载质量（`videoQualityId`），环境检查阶段自动写入 bili23 `video_quality_id` 配置。

#### Scenario: Environment probe writes video_quality_id
- **WHEN** 环境检查阶段运行，`settings.videoQualityId` 为有效值（80/74/64/32/0），且 bili23 config 缺失 `video_quality_id`
- **THEN** `bili23-client.ts` 调用 `bili23 config set video_quality_id <value>` 写入配置

#### Scenario: Environment probe skips when config exists
- **WHEN** 环境检查阶段运行，bili23 config 已有 `video_quality_id`
- **THEN** 不覆盖现有值，保留用户手动设置

#### Scenario: Source quality option available
- **WHEN** 用户在设置面板选择「源画质（需大会员）」
- **THEN** `videoQualityId` 存储为 `0`，环境检查写入 `0`

### Requirement: Source quality unavailable error
下载链路 SHALL 在源画质（`video_quality_id=0`）不可用时给出明确错误码 `VIDEO_QUALITY_UNAVAILABLE`。

#### Scenario: Download fails due to source quality unavailable
- **WHEN** 选择源画质下载，bili23 返回源画质不可用（需大会员/视频不支持）
- **THEN** 素材阶段失败，错误码 `VIDEO_QUALITY_UNAVAILABLE`，提示「需大会员或视频不支持源画质，请降级」
