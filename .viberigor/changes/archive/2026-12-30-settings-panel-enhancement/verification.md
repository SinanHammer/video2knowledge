# Verification

## 阶段 4 任务验证

- T1.1–T1.3（Schema/normalize/saveTaskRoot）：`tests/unit/settings-schema.test.ts`、`tests/integration/settings-store.test.ts` 覆盖 4 字段布尔解析、缺失默认 `false`、`saveTaskRoot` 保留；提交 `d6e22ee`。
- T2.1–T2.4（Store/IPC/preload/拒绝列表）：`setAutoDeleteSettings` 部分更新、原子写入、未传字段保持原值；`settings:setAutoDeleteSettings` IPC 校验（对象、白名单键、布尔）；preload narrow 方法；`updateSettings` 对 4 个 autoDelete 字段走专用方法拒绝；`tests/integration/settings-store.test.ts`、`settings-flow.test.ts`、`ipc-security.test.ts`、`tests/unit/preload` 相关用例全部通过。
- T3.1–T3.4（渲染层）：任务根目录字段（常规页顶部 +「选择」按钮调 `chooseTaskRoot` 成功刷新）、自动删除多选下拉（四选项映射 4 字段、change 事件调 `setAutoDeleteSettings`）、`.settings-switch-field` flex 布局修复、`SettingsApi` 接口扩展；`tests/unit/renderer-settings-panel.test.ts` 6 用例通过。
- T5.1–T5.2：全量回归 58 文件 930 通过 / 3 跳过 / 0 失败；lint/typecheck/make 退出 0（上个会话完成）。
- T6.1–T6.2：见阶段 6。

## 阶段 5 审查与回归（2026-12-30）

- 独立审查子 agent 因模型限流不可用（"The request rate limit has been exceeded"），按执行段 41 先例降级为主执行者自查（通读 schema/store/IPC/preload/panel/styles/task-orchestration 及全部相关测试与 tasks.md/design.md 逐条对照）。
- **发现 C1（CRITICAL）**：`tasks.md` T4.1 的三个 `isAutoDelete*Enabled()` 方法未实现（提交 `d6e22ee` 未触碰 `task-orchestration.ts`），编排层只有「视频」删除接线；勾选字幕/任务包/最终笔记仅持久化设置、校验后不删任何产物，与 delta spec（"controls whether the corresponding product type is automatically deleted when `results:validateAndComplete` succeeds"）和 UI helper 文案不符。WARNING/SUGGESTION：无（IPC 白名单、源校验、布尔校验、原子写入、旧 settings.json 兼容均具备测试）。
- **用户裁决（2026-12-30）**：选择「补齐删除实现」。
- **修复（提交 `8eae2bf`）**：
  - `src/main/task-orchestration.ts`：`isAutoDeleteFieldEnabled(field)` 通用私有方法 + 4 个显式 reader（`isAutoDeleteVideoEnabled` 保留）；新增 `resolveTaskRelativeFile`（遍历防护）与 `removeCurrentAttemptSubtitles` / `removeCurrentAttemptPackage` / `removeCurrentAttemptFinalNote`（镜像 `removeCurrentAttemptVideo`：best-effort，删后置空 paths/结构体、current artifact 置 `deleted`，不调用 updateTask；字幕用 paths.subtitle+current subtitle artifacts 定位、任务包递归删 `package` 目录并重置 `package.evidenceSha256/generatedAt`、最终笔记删 `notes/final.md` 且永不动用户草稿 `result/user-result.md`）；`validateAndComplete` 成功分支按 4 个开关逐一执行删除。
  - `tests/integration/result-validation-flow.test.ts`：新增 2 用例（先红后绿）——四开关全开时四类产物文件删除、paths/subtitle 结构体置空、current artifacts 无 video/subtitle/package/final-note、用户草稿保留；仅开视频时其余三类文件与路径保留、video artifact 置 `deleted`。
- **验证证据**：
  - 红灯：新增用例实现前失败（字幕/任务包/最终笔记未被删除，`expected true to be false`）；实现后 15/15 通过。
  - 定向：`npx vitest run tests/integration/result-validation-flow.test.ts --testTimeout=30000` 1 文件 15 通过。
  - 全量：`npm test -- --run --maxWorkers=1 --testTimeout=30000` 58 文件 932 通过 / 3 跳过 / 0 失败（114s）。
  - `npm run typecheck`、`npx eslint`（targets）退出 0；`task-lock.test.ts` R2 基线已知偶发失败本轮未复现（单独复跑 14/14 通过，确认为抖动非回归）。
- 剩余任务：T6.1/T6.2（规格与 PRD/架构同步）在阶段 6 完成；`npm run make` 与基线刷新在阶段 7 执行。

## 阶段 6 验证（2026-12-30）

- 正式规格同步：
  - `.viberigor/specs/application-settings/spec.md`：「Auto-delete video setting」需求整块替换为「Auto-delete settings by product type」——4 独立布尔、`settings:setAutoDeleteSettings(partial)` 契约（部分更新/未知键拒绝/非布尔拒绝）、`settings:update` 拒绝 4 字段、多选下拉入口、legacy `settings:setAutoDeleteVideo` 保留兼容；场景含默认全关、部分更新保字段、非法值拒绝、**校验成功仅删启用类型**（新增，反映 8eae2bf 接线）、删除失败保留产物（best-effort）、legacy 可用、恢复态不出面板。
  - `.viberigor/specs/settings-management/spec.md`：「Settings management UI entry and panel」补 3 场景（任务根目录字段展示/选择/失败）；新增「Switch field layout」（hint 右对齐）与「Auto-delete by product type (settings panel UI)」（多选下拉展示/修改/恢复态）两个需求。
- 文档回写：
  - `prd.md`：新增 R16（设置面板与按产物类型自动删除），来源 `settings-panel-enhancement` 并链接两份正式规格，补记 `settings-enhancement`、`task-cleanup-auto-delete-video` 既有来源；「主要状态」补「自动删除生效」条目。
  - `architecture.md`「IPC：本地界面到主进程」：补 `settings:update(partial)`、`settings:setAutoDeleteVideo(enabled)`（legacy）、`settings:setAutoDeleteSettings(partial)` 三条固定通道契约（含校验与错误码）。
  - `manifest.json`：重记 `architecture.md` 哈希（rules/AGENTS 等 hash 复核未变）。
- 规格同步自检：delta→正式规格逐场景对照无遗漏；无遗留「待同步」标记。

## 阶段 7 验证（2026-12-30）

- `knowledge.md` 已写（核心经验：枚举型开关扩展须验证每项行为有实际挂接、验收避免只验方法存在、删除类开关须同步清空 paths/结构体与 artifact lifecycle；独立审查子 agent 第二次因模型限流失败，降级主执行者自查）。
- 需求目录经 `git mv` 逐文件归档至 `.viberigor/changes/archive/2026-12-30-settings-panel-enhancement/`（git 历史保留）。
- `baseline.md` 刷新为基于 `a0bb737`：全量 `npm test -- --maxWorkers=1 --testTimeout=30000` 58 文件 932 通过/3 跳过/0 失败（114.08s）；`npm run typecheck` 退出 0；`npm run make` 退出 0（离线 Electron 缓存，zip 打包成功）；manifest verify `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` 13 项全部 `ok`。
- 执行段 43 关闭；归属提交：阶段 4 `d6e22ee`/`6a15335`，阶段 5 `8eae2bf`，阶段 6 `a0bb737`，阶段 7 归档与执行记录见本次提交。
