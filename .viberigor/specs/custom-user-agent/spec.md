# custom-user-agent Specification

## Purpose

系统允许配置自定义 User-Agent 字符串，仅应用于素材下载链路（bili-material-client.ts），其余外部请求用默认 Chrome UA

## Requirements

### Requirement: Custom User-Agent for material download
系统 SHALL 允许配置自定义 User-Agent 字符串（`customUserAgent`），**仅应用于素材下载链路（`bili-material-client.ts`）**，其余外部请求用默认 Chrome UA。

#### Scenario: Custom UA used for material download
- **WHEN** `settings.customUserAgent = 'MyCustomUA/1.0'`，触发素材下载
- **THEN** `bili-material-client.ts` 的 HTTP 请求头 `User-Agent: MyCustomUA/1.0`

#### Scenario: Empty falls back to default
- **WHEN** `settings.customUserAgent = ''`
- **THEN** 素材下载使用默认 Chrome UA（`DEFAULT_USER_AGENT`）

#### Scenario: UI indicates scope limitation
- **WHEN** 用户在设置面板进阶页查看 UA 字段
- **THEN** 字段下方显示灰字「仅对素材下载生效，其余请求直连」
