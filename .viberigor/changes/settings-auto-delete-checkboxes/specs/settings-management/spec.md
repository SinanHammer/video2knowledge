# Spec Delta

## MODIFIED Requirements

### Requirement: Auto-delete by product type (settings panel UI)
设置面板「常规」页 SHALL 提供「处理完成后自动删除」复选框组：4 个复选框（视频/字幕/任务包/最终笔记，纵向排列，勾选状态直接可见），分别映射 `autoDeleteVideo`/`autoDeleteSubtitles`/`autoDeletePackage`/`autoDeleteFinalNote` 四个布尔字段（默认全部关闭）；勾选状态变更即通过 `settings:setAutoDeleteSettings` 持久化全部四字段取值；保存失败显示错误且不改文件。各字段含义、IPC 与编排删除行为以 [application-settings](../application-settings/spec.md) 为准。

#### Scenario: Checkbox group reflects current settings
- **GIVEN** Settings loaded with `autoDeleteVideo: true`, `autoDeleteSubtitles: false`, `autoDeletePackage: true`, `autoDeleteFinalNote: false`
- **WHEN** 用户打开设置面板「常规」页
- **THEN** 「视频」和「任务包」复选框处于勾选状态，「字幕」和「最终笔记」复选框未勾选

#### Scenario: Toggling a checkbox updates settings
- **GIVEN** Settings loaded
- **WHEN** 用户切换四个复选框中任意一个的勾选状态
- **THEN** `settings:setAutoDeleteSettings` called with the latest four boolean values（当前 4 个复选框的全量取值）, returns `{ok:true, value}`, UI shows 已保存, `settings.json` written atomically

#### Scenario: Auto-delete controls not shown in recovery states
- **GIVEN** Settings load status `corrupt`/`future-version`/`missing`/`root-unavailable`
- **WHEN** `renderApplication` called
- **THEN** `renderSettingsPanel` shown for recovery, no settings panel with the auto-delete controls rendered
