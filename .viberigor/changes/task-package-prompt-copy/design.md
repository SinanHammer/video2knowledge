# Design: task-package-prompt-copy

## Context

- 任务包目录结构固定（`src/shared/evidence-contracts.ts` 的 `PACKAGE_FILE_NAMES` + `evidence/CHUNK-*.md`），由 `buildPackage` 写出；`evidence.json` 含 `chunks`（id/startSeconds/endSeconds/cueIds）。
- 用户痛点：把 instructions + template + 分块手工拼 5 条消息太繁琐；确认采用「一键复制提示词」，站点无关。
- 现有模式：IPC 通道在 `src/main/ipc.ts` 集中注册（`trusted` + `withRootGuard` 模式）；preload 白名单暴露；渲染面板各自管理 DOM。

## Goals / Non-Goals

- Goals：一条自包含提示词一键到剪贴板；分块进度标记；站点无关；稳定错误码；不碰远端 DOM。
- Non-Goals：自动填输入框、自动发送、结果自动回收、跨会话记住已复制状态。

## Impact Analysis

- 新增两条只读/写剪贴板 IPC 通道，preload 增加两个方法——增量公共契约，不破坏既有通道。
- `task-panel.ts` 签名增加可选第三参（hooks），仅 `app.ts` 调用点变化；既有测试用两参调用不受影响。
- `browser-panel.ts` 新增区块与 API 方法；`ApplicationApi` 为交叉类型，方法增量兼容。

## Decisions

- **D1 拼装放主进程**：`loadPackagePrompt(packageDir, chunkIndex)` 直接读盘（与用户实际任务包一致，重启/重生成后自动跟随），`composePackagePrompt` 为纯函数便于单测。放弃：渲染层经 `tasks:get` 读文件（渲染层无文件权限）、用 `PACKAGE_RULES_MIRROR` 常量（可能与盘上旧版本任务包不一致）。
- **D2 提示词结构**：`处理规则` → `输出模板` → `视频信息`（source.json 摘要）→ `本块字幕证据（第 N/M 块 CHUNK-ID）`。一条消息自包含，AI 无需追问即可按模板输出。
- **D3 剪贴板走主进程**：Electron `clipboard.writeText`，经 `IpcDependencies.clipboard` 注入（可测、无 Electron 依赖），受信 origin 校验与 1 MB 上限。放弃 `navigator.clipboard`（file:// 下权限/安全上下文不可靠）。
- **D4 跨面板协调**：`task-prompt-coordinator.ts` 提供 `{ get, set, subscribe }` 最小协调器；`app.ts` 创建实例分别传给两个面板；`set` 值未变化时不通知。放弃：browser 面板自行轮询任务列表（多余 IPC 与竞态）。
- **D5 分块数来源**：任务面板从 `artifacts`（`kind=package && lifecycle=current` 且路径匹配 `package/evidence/CHUNK-*.md`）计算，与既有「任务包：…N 分块」显示同一口径（提取 `packageChunkCount` 助手复用）。
- **D6 错误码**：`INVALID_TASK_ID`、`INVALID_CHUNK`、`TASK_NOT_FOUND`、`CHUNK_OUT_OF_RANGE`、`PACKAGE_UNREADABLE`、`ROOT_UNAVAILABLE`、`CLIPBOARD_INVALID`、`CLIPBOARD_TOO_LARGE`、`CLIPBOARD_UNAVAILABLE`；全部为新增稳定码，不复用下载/证据码。
- **D7 复制状态**：仅会话内存（`Set<number>`），切换任务重置；不持久化（用户重发无副作用）。

## Compatibility

- `task.json`、既有 IPC 通道、浏览器面板行为均不变；旧任务（有任务包）即刻可用。
- preload 新方法对旧 renderer 无影响；renderer 新 API 调用对旧 preload 会是 `undefined`——同包一起发布，不处理跨版本组合。

## Regression Scope

- 单测：`package-prompt`（compose/load/错误码）、`task-prompt-coordinator`、`renderer-browser-panel`（新区块交互）、`renderer-task-panel`（回调通知）。
- 集成：ipc-security 或新增集成用例覆盖 `packagePrompt:get` 与 `clipboard:write` 的受信校验、参数校验与成功路径。
- 全量 `npx vitest run`、`npm run lint`、`npm run typecheck`、`npm run make`。

## Rollback

- 单 revert 即可；无数据/契约迁移，提示词区为纯 UI 增量。

## Risks / Trade-offs

- DeepSeek 单条消息长度限制（约 6 万字）：单块 ~2 万字符在限制内；若未来超限，用户可仍用原手工方式，无新增失败模式。
- 剪贴板被其他程序覆盖：复制后立即提示 ✓，属系统固有行为，不做轮询校验。
