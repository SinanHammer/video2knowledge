# ui-state-persistence Specification

## Purpose

系统自动持久化侧栏折叠状态与窗口几何信息，重启自动恢复；窗口超出可视区时自动回退默认

## Requirements

### Requirement: Persist sidebar collapsed state
系统 SHALL 在 `persistUiState=true` 时持久化侧栏折叠状态（`sidebarCollapsed`），重启自动恢复。

#### Scenario: Sidebar collapse persists
- **WHEN** `persistUiState=true`，用户折叠侧栏，关闭应用重启
- **THEN** 启动时侧栏保持折叠状态

#### Scenario: Disabled skips persistence
- **WHEN** `persistUiState=false`，用户折叠侧栏，关闭应用重启
- **THEN** 启动时侧栏展开（默认 `false`）

### Requirement: Persist window bounds with multi-monitor safety
系统 SHALL 在 `persistUiState=true` 时持久化窗口几何信息（`windowBounds: {x,y,width,height}`），重启自动恢复；**窗口超出可视区时自动回退默认**。

#### Scenario: Window bounds persist and restore
- **WHEN** `persistUiState=true`，用户移动/缩放窗口，关闭应用重启
- **THEN** 启动时窗口位置/大小恢复至关闭前状态

#### Scenario: Out-of-bounds window falls back to default
- **WHEN** `persistUiState=true`，保存的 `windowBounds` 不在任一显示器 `workArea` 内（如拔掉副屏、分辨率降低）
- **THEN** 启动时忽略保存的 bounds，使用 Electron 默认居中位置/大小

#### Scenario: Disabled skips persistence
- **WHEN** `persistUiState=false`
- **THEN** 不读写 `windowBounds`，每次启动用 Electron 默认

#### Scenario: Debounced write on resize/move
- **WHEN** 窗口发生 `resize`/`move` 事件
- **THEN** 防抖 300ms 后写入 `settings.json`，避免频繁 IO
