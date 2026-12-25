# Proposal

## Why

用户创建任务后，任务列表只显示 `BV1pGCHzdErG（environment）`，无法区分视频；同时环境检查阶段会长时间停在「执行中」，表面上像卡死，实际是 worker 作业没有超时和启动失败兜底，且本机 B 站配置未登录时也没有及时给出可操作的登录指引。两处都直接损害「失败可见」与可辨识任务列表的基本体验。

## Classification

- **Type**: feature（含缺陷修复）
- **Level**: L3（C3/R3）：跨 renderer、主进程、worker 与 `task.json` 契约，涉及阶段状态与任务锁释放，且要修改已有正式规格中的行为。

## What Changes

1. 任务列表使用 `task.source.title` 显示视频标题；创建时标题尚未解析，显示 BV 号（可带分 P）；`link` 阶段成功写入标题后，列表自动刷新显示标题，标题过长时截断且不破坏布局。
2. 主进程 `runJob` 为每个 `utilityProcess` 阶段作业加上启动失败与超时兜底：fork 抛错、worker 无响应超过时限时，返回稳定的 `WORKER_TIMEOUT` / `WORKER_CRASHED` 错误，结束该阶段、释放 `task.lock` 与编排通道，使失败可见且可重试。
3. 环境检查的凭据预检在缺少 `cookie.json`（以及 `config.json` 缺失导致 WBI key 不可用）时，给出明确、可执行的 B 站登录与配置指引（`bili23 --no-color login qr`），并保持 `needs_user` 与 `CREDENTIALS_MISSING` 语义；不改变「不读取、不保存、不导出 Cookie」的信任边界。

## Existing Behavior To Preserve

- 任务创建本身不做任何外部调用，`task.json` 契约与 `schemaVersion: 1` 不变，`TaskSummary` 已含 `title` 字段，IPC 通道名称与 origin 校验不变。
- 阶段状态语义不变：`running` 只表示外部进程或 `utilityProcess` 在执行；等待登录仍为 `needs_user`；失败/取消仍释放 `task.lock` 并停在失败阶段，不自动续跑。
- 凭据信任边界不变：`bili23` 调用方式、退出码映射、stderr 脱敏、不读 Cookie 内容均保持原样。
- 任务级恢复、产物哈希校验、去重与浏览器工作区行为不变。

## Acceptance Criteria

1. 创建任务时列表显示 BV 号与分 P（`BV号 · P<n>`），不出现空白标题；`link` 阶段成功写入标题后，无需重启应用即可在列表中看到视频标题。
2. 历史任务中已写入标题的，重启应用后仍显示标题；标题为空的旧任务继续回退显示 BV 号。
3. `utilityProcess.fork` / `child.postMessage` 抛错或短阶段 worker（`environment`、`link`、`probe-short-link`、`subtitle`、`package`）在 60s 内未返回 `done` 事件时，阶段在有限时间内变为 `failed` 并带稳定错误码（`WORKER_CRASHED` / `WORKER_TIMEOUT`）与重试动作，`task.lock` 被删除，后续重试可以启动，不会永久停在 `running`；`material` 下载阶段不设超时以免误杀长视频下载，但 fork/postMessage 抛错仍立即失败。
4. 正常作业在超时前返回结果时，行为与现有流程完全一致；取消阶段仍立即生效。
5. 本机缺少 `cookie.json` 或 `bili23` 配置文件时，环境检查在有限时间内分别给出 `CREDENTIALS_MISSING`（`needs_user: true`）或 `CONFIG_ERROR`（`needs_user: false`，阶段 `failed`）的稳定错误码，以及包含 `bili23 --no-color login qr` 的登录指引；应用不读取或保存 Cookie 内容。
6. 全量测试、lint、typecheck 通过，且新增测试覆盖标题回填、worker 超时/启动失败与登录指引三条路径。

## Capabilities

### New Capabilities

- `task-title-and-worker-timeout`: 让任务列表以视频标题标识已解析任务，并保证阶段作业在 worker 无响应或启动失败时有界失败、可释放锁并给出 B 站登录指引。

### Modified Capabilities

- `local-task-workspace`: 修改 `Task list is persisted and ordered` 的任务列表展示要求（标题优先、BV 回退、解析后刷新）。
- `bili23-download`: 修改 `Environment probe records version and credential precheck` 与 `Stage failures are visible, bounded, and retryable in session`（登录/配置指引、worker 超时有界失败）。

## Impact

- 直接触及 `src/renderer/task-panel.ts`、`src/renderer/styles.css`、`src/main/stage-job-runner.ts`（新增）、`src/main/index.ts`、`src/external/bili23-client.ts`、`src/shared/download-contracts.ts` 与对应测试。
- `tasks:list`/`tasks:create` 返回结构不变（复用既有 `title` 字段）；`task.json` 契约不变。
- 外部依赖 `bili23` 3.0.0 的调用命令与退出码不变；本机 B 站侧需要用户手动扫码登录生成 `cookie.json`，应用只提示，不代登录。
