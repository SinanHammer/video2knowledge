# proxy-config Specification

## Purpose

系统允许配置 HTTP/HTTPS 代理，仅应用于素材下载链路（bili-material-client.ts），其余外部请求直连

## Requirements

### Requirement: Proxy config for material download
系统 SHALL 允许配置 HTTP/HTTPS 代理（`proxy`），**仅应用于素材下载链路（`bili-material-client.ts`）**，其余外部请求直连。

#### Scenario: Proxy used for material download
- **WHEN** `settings.proxy = 'http://127.0.0.1:7890'`，触发素材下载
- **THEN** `bili-material-client.ts` 的 HTTP/HTTPS 请求走代理，抓包可验证 `CONNECT` 或代理头

#### Scenario: Proxy priority over env var
- **WHEN** `settings.proxy` 非空，环境变量 `HTTP_PROXY` 也设置
- **THEN** 素材下载使用 Settings 代理，忽略环境变量

#### Scenario: Empty proxy falls back to env var
- **WHEN** `settings.proxy = ''`，环境变量 `HTTP_PROXY` 设置
- **THEN** 素材下载使用环境变量代理

#### Scenario: No proxy direct connection
- **WHEN** `settings.proxy = ''` 且无环境变量代理
- **THEN** 素材下载直连

#### Scenario: UI indicates scope limitation
- **WHEN** 用户在设置面板进阶页查看代理字段
- **THEN** 字段下方显示灰字「仅对素材下载生效，其余请求直连」
