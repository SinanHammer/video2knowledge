# Knowledge: 任务产物清理与自动删除视频

## 变更概述
- **旧 attempt 清理**：`material` 重试成功后，删除同一任务 `source/` 下除当前 attempt 外的所有旧 `attempt-NNN` 目录，并从 `task.json.artifacts` 移除指向这些目录的记录。失败/取消不清理。
- **自动删除视频**：新增 `settings.autoDeleteVideo`（默认关闭），开启后 `results:validateAndComplete` 校验成功时在同一 lane、同一次 `updateTask` 前删除当前 attempt 视频，`paths.video=null`、artifact 标 `deleted`。
- **结果按钮统一**：按钮文案统一为「任务完成」，失败在按钮旁醒目显示错误，成功显示完成状态。

---

## 关键设计决策

### D1: 旧 attempt 清理时机与范围
- **时机**：`applyOutcomeSerial` 中 `material` 成功分支，`promoteArtifacts`/`resetDownstreamStages` 后、同一次 `updateTask` 前。
- **范围**：仅清理 `source/attempt-*` 目录与对应 artifact 记录。保留当前 attempt、非 attempt 产物（package、notes、result 等）。
- **实现**：
  - 从 artifacts 扫描：正则 `/^source\/(attempt-\d+)(?:\/|$)/` 提取目录名（覆盖文件级记录、目录本体记录）。
  - 从磁盘扫描：`fs.readdir(source, {withFileTypes:true})` 过滤目录名匹配 `/^attempt-\d+$/`。
  - 去重、排除当前 `currentDir`，逐个 `fs.rm(absolute, {recursive:true, force:true})`。
  - 成功或目录不存在 → 记入 `removed`；失败 → 保留目录与记录。
  - 清理后过滤 `task.artifacts` 移除 `removed` 目录的记录。
- **边界**：失败/取消分支完全不调用清理；清理失败不阻塞阶段成功；`nextAttemptNumber` 继续从 `stage.attempt` 递增。

### D2: 自动删除视频合并写盘
- **时机**：`validateAndComplete` `outcome.valid` 分支，`try { await updateTask(task) }` 之前。
- **实现**：
  - 提取 `resolveCurrentAttemptVideo` / `removeCurrentAttemptVideo` 私有辅助（不获 lane、不写盘，仅改内存 `task`）。
  - `isAutoDeleteVideoEnabled()` 读设置（未注入/读取失败视为关闭）。
  - 启用时调用 `removeCurrentAttemptVideo`：
    - `'invalid'`/`'failed'` → 跳过，task 不变。
    - `'deleted'` → task 带 `paths.video=null`、artifact `deleted`。
  - 同一次 `updateTask` 落盘完成态与删除态。
  - `updateTask` 失败 → `restoreFiles`（不恢复视频）、返回 `RESULT_WRITE_FAILED`。
- **取舍**：合并写盘保证「校验成功」与「任务持久化」原子一致，避免中间态；删除失败不阻塞完成。

### D3: 设置存储与 IPC
- `AppSettings.autoDeleteVideo: boolean`，`schemaVersion: 1` 不变。
- `normalizeSettings` 显式解构 `autoDeleteVideo`，非布尔归一 `false`，避免落入未知字段重复。
- `SettingsStore.setAutoDeleteVideo(enabled)` 复用 `readWritableSettings`/`writeAtomic`，返回 `{ok:true, value: AppSettings}` 与 `settings:get` 对齐。
- IPC `settings:setAutoDeleteVideo` 仅本地受信 origin，非布尔返回 `INVALID_SETTING_VALUE`。
- Preload 新增 `setAutoDeleteVideo(enabled)` 窄方法。

### D4: 顶栏设置菜单
- 复用登录面板下拉样式：容器 `position: relative`，面板 `position: absolute; right:0; top:calc(100%+8px); width:min(360px,calc(100vw-24px)); max-height:calc(100vh-80px); overflow:auto; z-index:40`。
- 仅 `settings.ok` 正常路径挂载到 `app-nav-actions`（与 `loginContainer` 并列）；恢复态走原 `renderSettingsPanel`。
- 状态机：关闭/打开/保存中/成功/失败，Esc 关闭回焦触发按钮，无模态遮罩。

### D5: 结果面板反馈
- 按钮文案统一「任务完成」。
- 模块级 `resultFeedback = new Map<taskId, {code, message}>` 跨渲染持久化，`openTask` 切换时清除旧 task。
- `callResultAction` 失败时写入 Map 并 `rerenderCurrentDetail`。
- `renderResultDetail` 读取 Map 决定渲染按钮旁错误容器。
- 成功态清空 Map，渲染成功反馈容器（含完成状态、最终笔记、校验摘要）。
- 去重：服务端错误与本地反馈同码用服务端节点，不同码显示本地反馈。

### D6: 兼容与回退
- `settings.json` 新字段为附加字段，旧版本透传未知字段，不自动删视频。
- `task.json` 无 schema 变更，旧版本可读已删视频任务（`paths.video=null`/`deleted`）。
- 已清理的旧 attempt、已自动删除的视频不可恢复（符合用户确认的删除行为）。

---

## 实现细节与坑点

### 1. Artifact 路径格式与正则
- `promoteArtifacts` 写入 `source/${dir}/${fileName}`（如 `source/attempt-001/video.mp4`）。
- 旧 `current` 目录本体记录为 `source/attempt-NNN`（无斜杠）。
- 统一正则 `/^source\/(attempt-\d+)(?:\/|$)/` 覆盖所有形态。

### 2. `nextAttemptNumber` 扫描逻辑
- 同时扫描 `stage.attempt`、artifacts（`ATTEMPT_PATH_PATTERN = /^source\/attempt-(\d+)\//`）、磁盘目录。
- 清理后旧 attempt artifact 记录被移除，磁盘目录也删，自然递增无跳号。

### 3. `removeCurrentAttemptVideo` 复用
- `deleteVideo` 与自动删除共用路径校验/删除/记录更新语义。
- `deleteVideo` 保留自身 lane/错误码/更新 task 行为。

### 4. `validateAndComplete` 回滚不恢复视频
- 自动删除在 `updateTask` 前改内存 task，同一次写盘。
- 写盘失败回滚（`restoreFiles`）不恢复已删除视频文件，返回 `RESULT_WRITE_FAILED`。

### 5. `normalizeSettings` 显式解构
- 必须显式解构 `autoDeleteVideo`，否则落入 `...unknown` 导致重复键或类型收窄。

### 6. 测试 Mock 同步
- 所有 `getSettings` mock 需包含 `autoDeleteVideo: false`。
- 所有 `SettingsApi` mock 需实现 `setAutoDeleteVideo`。
- `renderer-task-panel.test.ts` 8 处、`renderer-browser-panel.test.ts` 1 处。

### 7. Windows 构建 EBUSY
- 环境锁定 `out` 目录，非代码问题。需手动清理或等待锁释放。

---

## 相关文件清单

### 核心实现
- `src/shared/settings-schema.ts` — `AppSettings.autoDeleteVideo`
- `src/pipeline/settings-store.ts` — `normalizeSettings`、`saveTaskRoot`、`setAutoDeleteVideo`
- `src/main/ipc.ts` — `settings:setAutoDeleteVideo` 通道
- `src/preload/index.ts` — `setAutoDeleteVideo` preload 方法
- `src/main/index.ts` — 注入 `loadSettings` 到 `TaskOrchestration`
- `src/main/task-orchestration.ts` — 旧 attempt 清理、视频删除辅助、自动删除集成
- `src/renderer/settings-panel.ts` — `SettingsApi.setAutoDeleteVideo`
- `src/renderer/settings-menu.ts` — 设置菜单组件（新增）
- `src/renderer/app.ts` — 挂载设置菜单
- `src/renderer/task-panel.ts` — 结果按钮/反馈渲染
- `src/renderer/styles.css` — 设置菜单/反馈样式

### 测试
- `tests/integration/settings-store.test.ts` — 归一化、持久化、错误码
- `tests/integration/ipc-security.test.ts` — 通道白名单、preload 键、参数校验
- `tests/integration/task-orchestration.test.ts` — 旧 attempt 清理、自动删除、retry 语义
- `tests/integration/task-recovery-flow.test.ts` — 手动/自动删除、旧 attempt 清理
- `tests/integration/result-validation-flow.test.ts` — 结果校验、自动删除集成
- `tests/unit/renderer-task-panel.test.ts` — 结果面板按钮/反馈、mock 同步
- `tests/unit/renderer-browser-panel.test.ts` — mock 同步
- `tests/unit/renderer-settings-menu.test.ts` — 设置菜单 UI（新增）

### 规格同步
- `.viberigor/specs/bili23-download/spec.md` — 重试成功清理旧 attempt
- `.viberigor/specs/task-recovery/spec.md` — 自动删除语义、旧 attempt 清理、恢复 UI
- `.viberigor/specs/application-settings/spec.md` — `autoDeleteVideo` 字段、IPC/preload、UI 场景
- `.viberigor/specs/result-validation/spec.md` — 按钮文案、反馈、自动删除集成

---

## 验收检查清单
- [x] 旧 attempt 清理：成功后旧目录删除、当前保留、记录移除；失败/取消不清理
- [x] 自动删除开关：默认关闭、顶栏设置菜单、原子持久化、损坏/未来版本保护
- [x] 自动删除执行：开启后校验成功同一次 updateTask 前删除、失败不阻塞完成、已删/关闭/读取失败跳过
- [x] 结果按钮：统一「任务完成」、失败按钮旁醒目、成功显示完成状态、草稿保留
- [x] 规格同步：四份 spec 与实现一致
- [x] 测试全过：894 passed / 3 skipped
- [x] Lint/Typecheck 通过
- [ ] 构建通过（环境 EBUSY 待解决）