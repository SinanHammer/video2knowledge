---
modules: [shared, external, worker, pipeline, main, renderer]
tags: [bilibili, multi-part, probe-parts, selection, videoTitle, merge, schema-compat, anonymous-view]
problem_type: 架构
---

# 经验记录：bilibili-part-selection

## 现象

- 多 P 视频在旧实现中无显式 `p` 时直接本地按 `p=1` 创建任务，用户无法选择分 P；若只在 `link` 阶段发现多 P，任务目录和首阶段状态已经落盘，再让用户补选会产生清理与重入问题。
- 多 P 任务若仍以视频级 `data.title` 作为 `source.title`，任务列表无法区分同一视频的不同分 P；同时已有任务被复用（`created=false`）或旧任务重试 `link` 时，新写入的 `source.title`/`source.videoTitle` 可能覆盖磁盘上已有的非空标题或改写旧任务标题语义。
- 任务包新增 `videoTitle` 字段若参与指纹或无条件改提示词，会产生旧任务包重新生成、旧提示词变化等兼容回归。

## 根因

- 分 P 预查需要联网且应在创建任务目录之前完成，但不能让主进程或 renderer 直接访问网络或读取 Cookie；原有创建链路只区分「本地直建」与「短链预查后直建」，缺少「预查后待用户选择」这一无状态中间态。
- `new Date()` 等时间戳与阶段写回在并发场景下与重命名/元数据刷新并行，`TaskStore` 写回若只保留新任务对象会丢失磁盘已有字段；`source.title` 的权威来源应由 `link` 阶段写入，而不是由预查落盘。
- 持久契约遵循 `schemaVersion` 不升级、旧数据不迁移的兼容策略，新增字段必须可选、旧包校验与提示词逐字不变。

## 失败的尝试

- 曾考虑在 `link` 阶段失败后再让用户选择分 P：会留下已创建的任务目录/记录，且需要回滚阶段状态，未采用。
- 曾考虑把预查到的分 P 信息直接落盘到任务元数据：会让预查承担元数据写入职责，失败时产生部分写入风险，未采用。
- 在规格同步合并脚本中，旧正式规格场景 `BV identifier without episode` 被规格变更有意拆写为「单 P 预查后 `p=1`」与「多 P 待选择」；首次脚本把场景标题差异当作冲突误报，核对后重写合并逻辑（以规格变更内容为准逐块替换/追加）才正确合并。

## 有效的方案

- 新增 `probe-parts` worker 作业与 `inspectVideoParts`/`inspectShortLink`：无显式 `p` 的 BV/完整 URL/短链先做只读根目录可用性检查，再匿名调用 `view` 全量校验 `pages[]`（唯一正安全整数 `page`、正安全整数 `cid`、有限正 `duration` 优先页值仅 `undefined`/`null` 回退 `data.duration`、`part.trim()` 空/缺失/非字符串回退 `data.title`），单 P 返回 `single` 直接创建，多 P 返回 `MultiPartSelection` 不创建目录/记录，失败映射 `NETWORK_ERROR`/`LINK_PARSE_FAILED` 且不重试；worker 对 `probe-parts` 使用专用 catch，不落入 `SUBTITLE_UNREADABLE`。
- 渲染层 `createState: idle|probing|selecting|submitting` 管理预查与单选面板；提交走固定 IPC `tasks:createPart(source, episodeNumber)` 无状态创建，不在 IPC 中保存选择上下文；`TaskStore.createTask(input, now, target)` 以目标 `canonicalUrl` 去重，`created=false` 不写盘、不覆盖 `source.input`/`task.json`。
- `source.title`/`source.videoTitle` 仍由 `link` 阶段权威写入（多 P `part.trim()` 空回退 `data.title`、单 P `data.title`、`videoTitle = data.title`），`mergeConcurrentTaskFields` 对两字段都采用磁盘非空优先，旧任务重试只补缺失/空白 `videoTitle`；任务包 `source.json.videoTitle` 可选、不参与 `evidenceSha256`，提示词仅在两者去空白非空且不同时追加 `- 视频标题：` 行，`PACKAGE_RULES_VERSION` 保持 `1.1.0`。

## 验证证据

- 单元/集成：`bili-link-client` 64 项、`stage-worker` 25 项、`stage-job-runner` 16 项、`task-store` 21 项、`renderer-task-panel`/`renderer-browser-panel`/`renderer-login-panel` 107 项、`evidence-package`/`package-prompt`/`task-prompt-coordinator` 18 项、`ipc-security` 21 项、`task-orchestration` 等全量 49 文件 706 通过/3 跳过（阶段 5 最终全量，98.28s）。
- 真实匿名 `view`：`BV1fE411q7Wz`（15 pages）与 `BV1LpD3YsETa`（2 pages）的 `pages[]` 与 `inspectVideoParts` 解析逐项一致；未打印 Cookie、未改任务目录。
- 回退兼容：当前代码生成含/不含 `videoTitle` 的 `task.json` 与任务包夹具；临时 worktree 检出任务起点 `a1457e9` 验证旧代码可读新任务、校验新旧任务包，旧包提示词与当前代码逐字一致；临时 worktree 已清理。
- 安全：Cookie 四字段值扫描工作区与临时目录 2273 文件 0 匹配；预查/link 单测覆盖固定匿名头无 Cookie。

## 预防

- 需要联网的前置判断应在创建持久化任务之前以只读/无状态方式完成，结果仅通过固定窄通道传给界面，不在主进程保存跨请求选择状态。
- 新增可选持久字段时同步定义写回合并规则、指纹范围、提示词兼容与旧数据读取路径，并写回退验证（用旧提交读取新夹具）。
- 规格同步遇到旧场景被有意改写时，以规格变更块为准替换并保留人工核对记录，不按标题相似度猜测合并。
