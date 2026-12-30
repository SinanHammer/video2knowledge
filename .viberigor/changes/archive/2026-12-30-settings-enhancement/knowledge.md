---
modules: [src/pipeline/settings-store.ts, src/renderer/settings-panel.ts, src/main/index.ts, src/external/bili23-client.ts, src/external/bili-material-client.ts, src/main/stage-job-runner.ts]
tags: [settings, 并发写入, 重置为默认, 部分更新, 视频质量, UI状态持久化, 外部边界]
problem_type: 架构
---

# 经验记录：settings-enhancement

## 现象

1. 设置面板「重置本页为默认」/「全部重置为默认」点击后，`settings.json` 中的值没有恢复默认。
2. 集成测试连续触发多次 `settings:update` 时，后一次写入被前一次覆盖，出现部分字段丢失。
3. 修改 `videoQualityId` 后重新执行环境检查，已存在的 bili23 `config.json` 仍然保留旧质量值。
4. `src/main/task-orchestration.ts` 中出现 `bili23` 字面量会触发 `external-boundary.test.ts` 的外部边界约束失败。

## 根因

1. `PAGE_DEFAULTS.general` 混入了受保护字段 `autoDeleteVideo`；`SettingsStore.updateSettings` 只接受 10 个新增设置字段，拒绝受保护字段（返回 `INVALID_SETTING_VALUE`），导致整次重置失败。
2. `SettingsStore.updateSettings` 的 `readWritableSettings` + `writeAtomic` 未串行化；Windows 下并发的原子 rename 会竞争，旧快照覆盖新快照（甚至报 `EPERM`）。
3. `Bili23Client.probeEnvironment` 仅在 config 缺失 `video_quality_id` 时执行 `config set`，修改设置后无法生效。
4. 编排层契约命名为 `bili23Command` 时会在源码中出现被边界测试禁止的字面量。

## 失败的尝试

- 只调整集成测试等待时间（`vi.waitFor` / `setTimeout`）：无法修复并发写丢失与重置字段被拒，问题稳定复现。
- 将重置的受保护字段保留在 `PAGE_DEFAULTS` 里并期望 `updateSettings` 忽略它：与 `updateSettings` 的严格校验冲突。

## 有效的方案

1. `PAGE_DEFAULTS` / `ALL_DEFAULTS` 只包含 `updateSettings` 接受的设置字段；`autoDeleteVideo` 保留专用 IPC `settings:setAutoDeleteVideo` 与 `setAutoDeleteVideo` API。
2. `SettingsStore` 增加 `enqueueWrite` 串行队列，所有 `updateSettings` 排队执行，读-改-写成为一个原子临界区；`updateSettings` 增加白名单校验拒绝未知键。
3. `Bili23Client` 在显式传入 `videoQualityId` 时始终执行 `config set video_quality_id <value>`；未显式传入时保留现有 config。
4. 契约字段命名为 `command`，由 `SettingsStore` 以外层中性访问器提供，编排层不出现 `bili23` 字面量。

## 验证证据

- `npx vitest run tests/integration/settings-flow.test.ts`：7/7 通过，含并发重置、质量写入、超时、UI 状态、旧配置升级。
- `npm run typecheck && npm run lint && npm test`：58 文件 926 通过 / 3 跳过 / 0 失败。

## 预防

- 给 `SettingsStore.updateSettings` 的字段白名单与 `PAGE_DEFAULTS` 加交叉校验测试，防止重置默认值混入受保护字段。
- 所有「读-改-写」原子文件更新都要串行化；不要依赖多次 `writeAtomic` 的并发安全性。
- 修改外部工具配置类设置时，确认「已有配置文件」场景也会被更新，而不只是首次初始化。
