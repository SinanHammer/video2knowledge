# Proposal

## Why

任务包生成后，「浏览器人工处理」阶段要求用户手工打开 `package/` 目录，把 `instructions.md` + `output-template.md` + 分块字幕逐个拼进网页 AI（DeepSeek/元宝/自定义站点）。用户确认痛点：手工拼 5 条消息太繁琐，希望「一键导入」。

用户在本次会话明确了形态与范围：

- 选择「一键复制提示词」：应用把处理规则 + 输出模板 + 视频信息 + 当前分块字幕拼成一条自包含提示词，一键复制到剪贴板；用户在浏览器里粘贴发送。**不自动操作网页 DOM、不自动发送**（保持 PRD 非目标与人工边界）。
- 提示词区固定显示在浏览器面板，与打开的是预设站点（DeepSeek/元宝）还是自定义站点无关——剪贴板粘贴对任何 AI 站点通用。

## Classification

- **Type**: feature（新增浏览器面板「任务包提示词」区 + 两条本地 IPC 通道）
- **Level**: L2（C2/R2）。纯增量：新增渲染区与只读 IPC 通道，不改 task.json 契约、不改既有通道语义、不改人工处理边界。

## What Changes

1. 新增 `src/main/package-prompt.ts`：从任务目录 `package/` 读取 `evidence.json`、`instructions.md`、`output-template.md`、`source.json` 与目标 `evidence/CHUNK-*.md`，拼装一条完整提示词；提供分块范围校验与稳定错误码。
2. `src/main/ipc.ts` 新增两条受信 IPC 通道：
   - `packagePrompt:get`（taskId, chunkIndex）→ `{ ok, prompt, chunkId, chunkCount }`；错误码 `INVALID_TASK_ID`/`INVALID_CHUNK`/`TASK_NOT_FOUND`/`CHUNK_OUT_OF_RANGE`/`PACKAGE_UNREADABLE`/`ROOT_UNAVAILABLE`。
   - `clipboard:write`（text）→ 写系统剪贴板；错误码 `CLIPBOARD_INVALID`/`CLIPBOARD_TOO_LARGE`/`CLIPBOARD_UNAVAILABLE`；大小上限 1 MB。
3. `src/preload/index.ts` 暴露 `getPackagePrompt`、`copyToClipboard`。
4. 渲染层：
   - 新增 `src/renderer/task-prompt-coordinator.ts`：跨面板共享「当前打开任务 + 分块数」的最小协调器。
   - `task-panel.ts` 增加可选 `onActiveTaskChange` 回调（openTask 与详情加载后通知，含分块数）。
   - `browser-panel.ts` 在状态行下方新增「任务包提示词」区：分块按钮「复制第 N 块」、复制成功 ✓ 标记（会话内状态，切任务重置）、区块级错误提示；无任务/无任务包时显示占位说明。
5. 规格同步：`browser-workspace` spec 新增任务包提示词需求；PRD R8 补充「应用拼装并复制提示词」；架构接口契约补两条通道。

## Existing Behavior To Preserve

- 人工处理阶段仍是用户亲自粘贴与发送；应用不执行 `executeJavaScript`、不注入输入框、不自动发送。
- 任务包目录与 `task.json` 契约不变；`packagePrompt:get` 只读。
- 浏览器面板既有入口/自定义站点/档案清除行为不变；提示词区不依赖具体站点。
- 字幕等不可信数据只作为文本复制，不自动执行其中内容。

## Acceptance Criteria

1. 打开任意站点（预设或自定义）时浏览器面板显示「任务包提示词」区；当前任务有任务包时列出全部分块按钮。
2. 点击分块按钮后系统剪贴板内容等于「处理规则 + 输出模板 + 视频信息 + 该分块字幕」，按钮出现 ✓；分块序号越界或缺文件显示稳定错误码。
3. 未打开任务或任务无任务包时显示占位说明，不渲染按钮。
4. 非受信 origin 调用两条新通道返回 `UNTRUSTED_SENDER`。
5. 单测 + 全量测试 + lint + typecheck + make 通过。

## Capabilities

### Modified Capabilities

- `browser-workspace`: 新增「任务包提示词一键复制」需求（渠道信任边界、分块按钮、剪贴板写入、错误码）。

## Impact

- 新文件：`src/main/package-prompt.ts`、`src/renderer/task-prompt-coordinator.ts`、对应单测。
- 修改：`src/main/ipc.ts`、`src/main/index.ts`、`src/preload/index.ts`、`src/renderer/app.ts`、`src/renderer/task-panel.ts`、`src/renderer/browser-panel.ts`。
- 主进程新增依赖注入 `clipboard`（Electron 内置模块），只在受信通道内写剪贴板。
