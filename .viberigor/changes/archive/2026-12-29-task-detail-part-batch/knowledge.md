---
modules: [local-task-workspace, bilibili-metadata, ipc, task-store, renderer]
tags: [video-parts, batch-create, metadata-pages, ipc, windows-rename, task-queue]
problem_type: 架构
---

# 经验记录：任务详情分 P 列表与批量创建

## 现象

多 P 视频的任务详情「视频信息」卡只展示元数据，看不到同一视频其他分 P，也不能从详情打开已有分 P 任务、创建单个缺失分 P 或勾选多个缺失分 P 批量创建；用户只能回到顶部新建任务表单重新输入链接并逐个创建。实现过程中还暴露出并发创建与阶段写入重叠时的 Windows 瞬态 `rename` 失败：`kept concurrent single and batch submissions for the same parts idempotent` 偶发只启动了 1 条处理链。

## 根因

- 任务按 `BV + p` 独立建目录和记录，但 `fetch-metadata` 只缓存视频级字段，没有缓存目标视频自身的 `pages[]`；任务详情因此没有可渲染的分 P 数据，也没有从详情发起分 P 创建的固定 IPC 通道。
- 元数据与 `link` 阶段都会写 `source.title`，而 `updateTask` 合并时磁盘非空优先；若元数据补取用 `data.title` 回填多 P 任务的 `source.title`，会挡住 `link` 阶段写入分 P 标题。
- `TaskStore.createTask` 的「查重 → 建目录 → 写 `task.json`」原先未按实例串行，并发批量/单建同一分 P 可能重复创建或留下写失败目录。
- Windows 上并发 `createTask` 的 `listTasks` 读取 `task.json` 与 `markRunning` 的 `updateTask` 原子 `fs.rename` 重叠会抛 `EPERM: operation not permitted, rename '...task.json.<uuid>.tmp' -> '...task.json'`；`runFrom().catch` 吞错导致单通道队列链停止。

## 失败的尝试

无已验证失败的实现尝试；设计阶段否决并记录在 `design.md` 的备选方案：为分 P 单独新增网络接口或 worker 作业（与 `probe-parts`/`fetch-metadata` 重复且多一条匿名访问路径）、把批量创建做成跨任务并行队列或批量阶段控制（超出确认范围）、在渲染层用本地状态推断已有任务（无法与任务列表精确 `canonicalUrl` 对齐）、让元数据成功始终回填标题（破坏多 P 分 P 标题语义）。

## 有效的方案

- **共用解析与缓存**：`src/external/bilibili-view-parts.ts` 提供 `view` 分 P 共用解析与硬校验（`bvid`、`pages`、`page`/`cid`、正有限时长、空白 `part` 回退 `data.title`、按 `page` 升序、忽略 `ugc_season`）；`fetch-metadata` 成功写入克隆的 `metadata.pages`，失败保留旧字段与旧 `pages`；元数据成功仅在 `pages.length === 1` 且 `source.title` 空白时回填标题。
- **详情分 P 列表与刷新合并**：多 P 详情信息卡按 `episodeNumber` 升序渲染分 P 列表（单 P 隐藏），标记当前/已有任务/可创建；缺有效 `pages` 且非失败状态时打开详情自动补取一次，渲染层按任务保存 `partFetch` 与自动尝试标记，失败/空结果落失败+重试态且不自动重试。同任务刷新固定顺序：移除待执行后台项 → 合并到在途项 → 合并到已排队项 → 新手动项插队首。
- **批量创建固定通道与幂等**：新增 `tasks:createParts(bvid, episodeNumbers)` 与 preload 窄方法 `createParts`，校验 BVID、非空且无重复正安全整数分 P，按升序经 `createLocalTaskParts` 逐项调用 `TaskStore.createTask`，返回逐项 `created`/`reused`/`failed`（失败项与 `ok:false` 的 `message` 必填），单项失败继续其余项；所有创建入口仅 `created:true` 时启动单通道处理链，复用不写盘、不改 `source.input`、不入队。
- **存储层串行与清理**：`TaskStore.createTask` 实例级创建队列串行「查重 → 建目录 → 写盘」，写 `task.json` 失败尽力清理本次新建目录。
- **瞬态 rename 重试**：`TaskStore.writeTask` 对 `EPERM`/`EBUSY`/`EACCES` 按 `[10,25,50,100]` ms 有限重试，最终失败清理临时文件并重抛，无 `code` 错误立即失败；不改变对外契约。
- **界面状态归属**：渲染层按任务隔离分 P 选择、批量提交状态与逐项结果，提交期间轮询重建不丢选择、不重复提交，切换任务清空并丢弃迟到响应；部分失败保留失败项可只重试失败项。

## 验证证据

- 规格一致性第 1 轮 0 CRITICAL / 0 WARNING（任务 8/8、需求 11/11、场景 53/53、设计决定 6/6）；独立代码审查第 1/2 轮 0 CRITICAL / 0 WARNING，SUGGESTION 已处理，第 3 轮复查 0/0/0，详见 `verification.md` 的「审查」表。
- 最终回归（`c93c46b`）：`npm test -- --maxWorkers=1 --testTimeout=30000` → 50 文件全部通过，809 通过、3 跳过、0 失败；`npm run lint`、`npm run typecheck`、`npm run make` 退出 0；定向集成 6 文件 179 通过、兼容性 4 文件 31 通过、安全/锁 3 文件 48 通过；`out/video2knowledge-win32-x64/resources/app.asar` 扫描 `secret-cookie` 0 匹配。
- 瞬态 rename 修复（`7c45c55`）：`task-store.test.ts` 25 通过（含 mock 前两次 `EPERM` 的有限重试用例）；`task-orchestration.test.ts -t "keeps concurrent single and batch submissions"` 连续 30 次 `FAILS=0`。
- 关键新增测试：`tests/integration/task-detail-parts-flow.test.ts`（详情补取、单建/批量/复用/单项失败、单通道串行）、`tests/unit/renderer-task-panel.test.ts`（分 P 列表/状态、自动补取、批量选择/提交/部分失败/任务切换隔离）、`tests/unit/bili-metadata-client.test.ts` 与 `tests/integration/task-orchestration.test.ts`（`pages` 校验/克隆/失败保留/刷新合并）、`tests/integration/ipc-security.test.ts`（`tasks:createParts` 白名单/origin/参数/逐项摘要）、`tests/unit/task-store.test.ts`（并发创建串行、写失败清理、瞬态 rename 重试）。

## 预防

- 共用匿名 `view` 解析时保持硬校验边界只在 `bvid`/`pages`，其余元数据字段宽容降级；多 P 任务标题仍只由 `link` 阶段写入。
- 任务创建与批量操作统一经 `TaskStore.createTask` 串行，任何入口在 `created:false` 时不得写盘、改 `source.input` 或再次入队。
- Windows 下原子写 `rename` 可能因并发读取遇瞬态锁，写盘封装保留有限重试与临时文件清理；队列链的 `catch` 不应吞掉可重试写入失败。
- 新增本地 IPC 同步更新固定通道白名单、preload 精确方法表、远端 sender 拒绝与外部边界测试；返回失败项必须带稳定错误码与必填 `message`。
- 渲染层异步提交用任务 ID 与 token 隔离迟到响应，轮询重建时保留提交中的选择，失败项单独保留供重试。
