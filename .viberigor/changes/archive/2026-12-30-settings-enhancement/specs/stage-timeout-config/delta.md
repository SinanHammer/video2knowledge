# Spec Delta

## ADDED Requirements

### Requirement: Configurable stage timeout
系统 SHALL 允许配置 Worker 阶段超时时间（`stageTimeoutMs`，毫秒，≥5000），覆盖环境变量与硬编码默认值。

#### Scenario: Settings timeout takes highest priority
- **WHEN** `settings.stageTimeoutMs = 120000`，环境变量 `VIDEO2KNOWLEDGE_STAGE_TIMEOUT_MS=60000`
- **THEN** `stage-job-runner.ts` 使用 `120000ms` 作为 `fallbackTimeoutMs`

#### Scenario: Falls back to env var when undefined
- **WHEN** `settings.stageTimeoutMs = undefined`，环境变量 `VIDEO2KNOWLEDGE_STAGE_TIMEOUT_MS=90000`
- **THEN** 使用 `90000ms`

#### Scenario: Falls back to hardcoded default
- **WHEN** `settings.stageTimeoutMs = undefined` 且无环境变量
- **THEN** 使用 `60000ms`（`DEFAULT_TIMEOUT_MS`）

#### Scenario: Minimum 5000ms enforced
- **WHEN** 用户在设置面板输入 `3000`
- **THEN** 面板拒绝并提示「最小 5000ms」或自动修正为 `5000`

## MODIFIED Requirements

### Modified: stage-job-runner 超时优先级
**原需求**：仅读环境变量 `VIDEO2KNOWLEDGE_STAGE_TIMEOUT_MS` 覆盖 60000ms
**变更为**：优先级 Settings > 环境变量 > 硬编码默认值

#### Scenario: Request-level timeout still highest
- **WHEN** 单次作业指定 `timeoutMs` 参数
- **THEN** 使用请求级 `timeoutMs`，忽略 Settings/环境变量/默认值