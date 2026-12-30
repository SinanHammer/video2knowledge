# Spec Delta

## ADDED Requirements

### Requirement: Default subtitle language for new tasks
系统 SHALL 允许配置默认字幕语言偏好（`defaultSubtitleLanguage`），新建任务时自动填充 `subtitlePreferredLanguage`。

#### Scenario: New task inherits global default
- **WHEN** 用户设置 `defaultSubtitleLanguage = 'zh'`，随后创建新任务
- **THEN** `task.json` 的 `subtitlePreferredLanguage` 初值为 `'zh'`

#### Scenario: Task-level override takes precedence
- **WHEN** 任务已有 `subtitlePreferredLanguage`（非空），全局默认变更
- **THEN** 该任务字幕语言不受影响，任务详情仍可单独修改

#### Scenario: Auto default behavior
- **WHEN** `defaultSubtitleLanguage = 'auto'`（默认）
- **THEN** 字幕选择规则：中文人工 → 中文 AI → 指定语言（现有逻辑不变）

## MODIFIED Requirements

（现有 `task-recovery`/`subtitle-processor` 能力无正式规格冲突，本变更仅在任务创建时注入默认值）