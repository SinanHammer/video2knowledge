# Spec Delta

## ADDED Requirements

### Requirement: Custom ffmpeg path
系统 SHALL 允许指定 ffmpeg 可执行文件路径（`ffmpegPath`），素材下载合并阶段调用指定路径。

#### Scenario: Custom ffmpeg path used
- **WHEN** `settings.ffmpegPath = 'D:\\Tools\\ffmpeg.exe'`，触发素材下载合并
- **THEN** `bili-material-client.ts` 调用 `D:\\Tools\\ffmpeg.exe` 而非 PATH 查找

#### Scenario: Empty falls back to PATH
- **WHEN** `settings.ffmpegPath = ''`
- **THEN** 素材下载合并回退 `PATH` 查找 `ffmpeg`

### Requirement: Custom bili23 command
系统 SHALL 允许指定 bili23 完整命令字符串（`bili23Command`，可含参数），环境检查/登录阶段调用指定命令。

#### Scenario: Custom bili23 command used
- **WHEN** `settings.bili23Command = 'bili23 --no-color'`，触发环境检查
- **THEN** `bili23-client.ts` 以 `shell: true` 执行 `bili23 --no-color --version` 等

#### Scenario: Empty falls back to PATH
- **WHEN** `settings.bili23Command = ''`
- **THEN** 环境检查/登录回退 `PATH` 查找 `bili23`

## MODIFIED Requirements

### Modified: bili23-download 环境检查命令
**原需求**：硬编码 `'bili23'`
**变更为**：读取 `settings.bili23Command`，空则回退 PATH

### Modified: bili-material-download ffmpeg 调用
**原需求**：硬编码 `'ffmpeg'`
**变更为**：读取 `settings.ffmpegPath`，空则回退 PATH