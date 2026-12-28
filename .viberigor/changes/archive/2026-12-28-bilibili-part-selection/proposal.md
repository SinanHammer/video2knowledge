# Proposal

## Why

当前应用只按 URL 的 `p` 参数处理单个目标分 P：BV 号或不带 `p` 的 URL 一律按第 1 P 创建任务，界面没有分 P 列表，用户无法在创建前看到或选择多 P 视频的其他分 P。同时 `source.title` 固定取视频级 `data.title`，同一多 P 视频的不同分 P 任务在列表和详情中标题完全相同，只能靠 `BV · P<n>` 区分。

参考 Bili23-Downloader 的分 P 处理：解析 `pages[]` 的分 P 序号、分 P 标题 `part`、时长和 `cid`，多 P 时提供「序号 / 标题 / 时长」列表让用户选择，并用分 P 标题标识分 P、视频标题作为父标题。本次在不引入合集展开、批量勾选或任务队列的前提下，补齐这一选择入口和标题语义。

## Classification

- **Type**: feature
- **Level**: L3（C3/R3：新增任务创建前的匿名分 P 预查分支和待选择结果的固定 IPC 契约，改变任务来源标题字段语义及任务面板的创建状态，跨 external/shared/main/pipeline/renderer；需阶段 2 工程评审、阶段 4 检查点与阶段 5 独立审查）

## What Changes

1. **无显式 `p` 的输入在创建前匿名预查目标视频分 P**
   - 触发范围：BV 号、完整视频 URL、`b23.tv` 短链；短链自身和重定向后的 URL 都没有 `p` 时也先预查。带显式 `p` 的输入（URL 的 `p`、短链自身 `p`、短链重定向 URL 的 `p`）保持现状，直接创建对应分 P，不展示列表；短链的现有 HTTPS 重定向与校验规则不变。
   - 预查只调用一次匿名 `GET https://api.bilibili.com/x/web-interface/view?bvid=<BVID>`，读取目标视频自己的 `pages[]`：`pages.length > 1` 时返回待选择结果且不创建任务目录或记录；`pages.length === 1` 时直接按 `p=1` 创建；预查失败时返回错误且不创建任务。
   - 只列目标视频自己的分 P，不展开 `ugc_season` 合集内的其他 BV；不使用预查结果自动创建多个任务。
2. **新增分 P 列表与单选创建交互**
   - 列表按 `page` 升序，每行显示分 P 序号、分 P 标题（`page.part` 去首尾空白，为空时回退视频标题 `data.title`）、时长、是否已有任务；「已有任务」按当前任务列表的 `canonicalUrl` 精确匹配判断，不额外请求网络。
   - 单选一行后点「创建任务」才创建对应分 P 任务，另有「取消」不创建任何任务；已有任务的分 P 可选中，确认后按现有同 URL 去重返回已有任务（`created=false`）并打开，不新建目录。加载、提交中、错误、取消后的具体界面状态在阶段 2 设计。
   - 不做多选、批量建任务、队列、自动选择或合集展开；URL 带不存在 `p` 的输入仍按现有 `link` 阶段返回 `EPISODE_NOT_FOUND`。
3. **Bili23 风格的任务标题语义**
   - 多 P 视频（`pages.length > 1`）的目标分 P 写入 `source.title = page.part.trim()`，去空白后为空时回退视频标题 `data.title`；单 P 视频保持 `source.title = data.title`。
   - 新增兼容的可选字段 `source.videoTitle` 保存视频级 `data.title`（单 P 多 P 的新任务在 `link` 成功时都写入）；`schemaVersion` 保持 `1`，不迁移存量任务。旧任务缺少 `source.videoTitle` 时，展示与任务包回退用 `source.title`。
   - 任务列表、详情、任务包 `source.json` 和页面提示词以 `source.title` 作为任务标题，并在有多 P/父标题时补充展示视频标题 `source.videoTitle`；具体字段、文本格式与旧任务包兼容口径在阶段 2 细化、阶段 3 写进规格与测试。
4. **范围与文档同步**
   - 更新 PRD 的 MVP 范围、核心需求 R1/R2 和关键流程，将「无显式 `p` 时手动选择单个分 P」纳入支持，同时保留不支持自动选择、批量、合集和队列的边界；同步架构文档、项目规则与相关正式规格。阶段 2 再核实是否触及 `subtitle-evidence-package`、`task-title-and-worker-timeout` 等相邻能力。

## Existing Behavior To Preserve

- 带显式 `p` 的 BV 号/完整 URL 本地规范化、不提前联网创建；短链的 HTTPS 重定向白名单、最多 5 跳、45 秒总 deadline、匿名请求及分 P 优先级（短链自身 `p` > 重定向 URL `p` > 无）不变；`source.input` 保留用户原始输入。
- 规范 URL 格式 `https://www.bilibili.com/video/<BVID>?p=<N>`、同 URL 去重、七阶段初始记录、`schemaVersion: 1`、任务目录结构不变。
- 预查与 `link` 请求都不读取/不发送 Cookie、不调用 `bili23`、不读写 `bili23` 配置或 WBI key，沿用固定 `User-Agent`/`Referer`/`Accept`、现有代理与超时能力；预查和 `link` 失败不写入部分元数据、不创建任务目录或记录。
- `link` 阶段的响应校验、目标分 P 定位、`EPISODE_NOT_FOUND`/`LINK_PARSE_FAILED`/`NETWORK_ERROR` 映射、成功后元数据排队与自动链继续运行保持不变；`material`、`subtitle`、`package`、`manual`、`result` 阶段行为与产物校验保持不变。
- 单 P 视频的现有创建、解析和标题显示不变；旧任务（无 `source.videoTitle`）可正常读取、列表、详情、任务包和校验，不自动改写既有任务目录；旧任务手动重试处于 `pending`/`failed`/`needs_user` 的 `link` 时补写缺失的 `source.videoTitle`，已有非空 `source.title` 按现有合并规则保留。
- 任务列表轮询、搜索/筛选/分组、重命名/删除、元数据补全与信息卡、任务包提示词复制、错误展示与重试入口不变；元数据抓取仍不覆盖已有非空 `source.title`。
- 不做多选、批量任务、队列、自动选择、合集跨 BV 选择或存量任务迁移；不修改用户已有任务现场目录。

## Acceptance Criteria

1. **预查触发与创建结果**：无显式 `p` 的 BV 号、完整 URL、`b23.tv` 短链（短链及重定向均无 `p`）在创建前匿名调用 `view`；响应 `pages.length > 1` 时返回分 P 待选择结果且不产生任务目录或记录；`pages.length === 1` 时直接创建 `?p=1` 任务；带显式 `p` 的输入直接创建对应任务且不展示列表；选中的分 P 创建后 `source.input` 保持用户原始输入。
2. **预查校验与错误**：预查要求 `code === 0`、`data` 为对象、`data.bvid` 与请求严格一致、`data.title` 去空白非空、`data.pages` 为非空对象数组、每页 `page` 为正整数且唯一、`cid` 为正安全整数、`duration` 为有限正数（缺失回退有限正数 `data.duration`）；网络/超时/代理失败映射 `NETWORK_ERROR`，其余非法响应映射 `LINK_PARSE_FAILED`；失败不创建任务、不自动重试、不写部分元数据。
3. **分 P 列表与交互**：列表只包含目标视频自身的 `pages[]`，按 `page` 升序显示序号、`page.part` 标题（去空白，空回退 `data.title`）、时长和「已有任务」标记；已有任务按当前列表的 `canonicalUrl` 精确匹配且不发起额外网络请求；单选后点「创建任务」仅创建所选分 P，点「取消」不创建任务；已有任务的分 P 可选中并返回 `created=false` 的已有任务，不新建目录；界面不提供多选、批量创建或自动创建。
4. **标题语义与兼容**：多 P 目标分 P 的 `source.title` 为去空白后的 `page.part`，为空时回退 `data.title`；`source.videoTitle` 保存视频级 `data.title`；单 P 的新任务 `source.title` 和 `source.videoTitle` 都为 `data.title`；`schemaVersion` 仍为 1；`link` 失败时不部分改写标题字段；请求不存在的 `p` 仍返回 `EPISODE_NOT_FOUND`。
5. **展示、任务包与旧数据**：任务列表和详情能区分多 P 任务的分 P 标题并显示父视频标题，旧任务无 `source.videoTitle` 时回退 `source.title` 且展示不变；任务包 `source.json` 和页面提示词保留任务标题及视频标题信息，旧任务包仍可读取和校验；重命名不改 `source.title` 与 `source.videoTitle`。
6. **界面状态**：分 P 列表加载中、选中、提交中、创建失败和取消后均有确定可见状态；错误显示在现有任务错误区域且不留下半创建任务；分 P 标题按纯文本渲染，不执行或解释为 HTML。
7. **边界与安全**：预查与 `link` 请求不携带 Cookie、不读取 `bili23` 配置，验证产物与日志中 Cookie 值扫描 0 匹配；不展开合集、不批量创建、不改动已有任务现场目录。
8. **规格与文档**：阶段 6 同步相关正式规格（至少 `local-task-workspace`、`bili23-download`，以及阶段 2 核实受影响的 `subtitle-evidence-package`/`task-title-and-worker-timeout`），更新 PRD、架构文档与项目规则，使「无显式 `p` 手动单选分 P」和支持边界一致，仓库中不再保留「无 `p` 一律直接按第 1 P 创建」的过时描述。
9. **质量与回归**：新增测试先失败后通过；阶段 5 记录 `npm run lint`、`npm run typecheck`、全量 `npm test -- --maxWorkers=1 --testTimeout=30000`（基线已知计时失败单独复跑说明）和 `npm run make` 的实际结果；外部链接客户端、任务创建/编排、IPC、任务面板、任务包提示词与旧任务兼容相关用例全部回归。
10. **真实接口核对**：用真实匿名 `view` 接口核对至少一个多 P 视频的 `pages[].page`、`part`、`duration` 形状与预查解析结果一致（不打印 Cookie 值）；验证过程不改动已有任务目录。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `local-task-workspace`:
  - 修改需求 `Supported video identifiers are normalized locally`（无显式 `p` 时先匿名预查分 P，单 P 自动按 `p=1`、多 P 进入待选择；显式 `p` 保持本地直接规范化）。
  - 修改需求 `Unsupported or ambiguous inputs are rejected`（补充分 P 预查失败与错误映射且不创建任务）。
  - 修改需求 `Task scaffold performs no external work`（允许无显式 `p` 输入的创建前匿名分 P 预查，仍不调用 `bili23`、不读 Cookie、不处理字幕/任务包）。
  - 修改需求 `Task list displays the parsed video title`（多 P 任务使用分 P 标题并按需补充父视频标题；旧任务回退兼容）。
  - 修改需求 `Task detail shows task name and metadata card`（详情补充父视频标题展示及旧任务回退）。
  - 新增需求 `Multi-part videos require explicit part selection`（分 P 列表内容、单选创建/取消、已有任务标记与复用）。
- `bili23-download`:
  - 修改需求 `Link stage persists metadata or fails without partial writes`（多 P `source.title` 取 `page.part`、空回退 `data.title`，新增 `source.videoTitle` 保存视频级 `data.title`；单 P 保持任务标题为 `data.title`；校验与错误映射保持不变）。
  - 修改需求 `Short stage worker jobs time out with a stable error code`（短阶段作业清单加入新预查作业 `probe-parts`，超时返回 `WORKER_TIMEOUT` 且不创建任务）。
- `subtitle-evidence-package`:
  - 新增需求 `Task package and prompt preserve parent video title`（任务包 `source.json` 与页面提示词保留 `source.title` 任务标题并补充父视频标题，旧任务包无该字段仍可读取和校验）。
- `task-title-and-worker-timeout`:
  - 修改需求 `Task list displays video title when available`（与 `local-task-workspace` 的标题显示口径对齐，避免两份正式规格对多 P 标题描述冲突）。
  - 修改需求 `Stage worker jobs are bounded against hangs and fork failures`（短作业清单加入 `probe-parts`）。
- `browser-workspace`:
  - 修改需求 `Package prompts are composed locally and copied to the clipboard`（页面提示词的视频元信息摘要补充父视频标题行，旧任务包提示词不变）。

## Impact

- 直接修改（阶段 2 细化）：
  - `src/external/bili-link-client.ts`：新增/扩展匿名 `view` 分 P 预查解析（返回目标视频分 P 列表、标题与校验结果），`parseVideoLink` 返回分 P 标题与视频标题供 `link` 落盘。
  - `src/shared/task-schema.ts`、`src/shared/task-contracts.ts`、`src/shared/download-contracts.ts`：`source.videoTitle` 可选字段与 `TaskSummary` 透出；分 P 待选择结果/创建入参契约；沿用既有错误码。
  - `src/preload/index.ts`、`src/main/ipc.ts`、`src/main/task-orchestration.ts`：`tasks:create`（或等价新增 IPC）区分待选择分 P 与直接创建，预查在创建前完成，选中后按 `?p=N` 创建并保留原始输入，已有任务复用与失败不落盘。
  - `src/worker/stage-worker.ts`：如果预查经 worker 执行则复用异步作业/超时机制，或由主进程经既有客户端调用（阶段 2 选择）；`link` 结果透传标题字段。
  - `src/renderer/task-panel.ts`、`src/renderer/styles.css`：分 P 列表、单选、创建/取消、已有任务标记、分 P 标题与父视频标题展示及状态处理；保留既有 `data-testid` 与操作。
  - `src/pipeline/evidence-package.ts`、`src/shared/evidence-contracts.ts`、`src/main/package-prompt.ts`：任务包来源元数据与提示词补充视频标题，兼容旧任务包校验。
  - 测试：external 链接客户端、IPC/task orchestration/task store、stage worker、evidence package、package prompt、renderer task panel 及端到端任务创建流程。
- 规格与文档：阶段 6 同步上述能力正式规格、PRD MVP 范围与 R1/R2、`architecture.md` 中任务创建/链接解析/任务数据模型/接口契约/术语、`rules/project.md` 中 `view`/任务创建现行规则；按需更新 `domain-model.md`。`roadmap.md` 视 MVP 范围措辞决定是否同步。
- 外部接口与依赖：复用现有匿名 `GET x/web-interface/view`（不新增第三方依赖，不改变 Cookie 信任边界）；短链仍走现有 HTTPS 重定向。
- 存量数据：`task.json` 的 `schemaVersion` 保持 `1`，仅新增可选 `source.videoTitle`；旧任务不自动迁移，旧任务包可继续读取/验证；新建多 P 任务的 `source.title` 语义由视频标题变为分 P 标题（已确认的预期变化），单 P 任务不变。
- 行为变化：无显式 `p` 的 BV/完整 URL 从「不联网直接创建 P1」变为「先匿名预查，多 P 等用户选择、单 P 创建 P1」；带显式 `p` 仍直接创建。

**阶段 1 已确认取舍（2026-12-28）**
- 无显式 `p` 的所有输入统一先查分 P；显式 `p`（含短链重定向 URL 的 `p`）直接创建。
- 只列目标视频自己的 `pages[]`，不展开 `ugc_season` 合集。
- 单选后点「创建任务」；已有任务标记且可选中复用；不批量、不自动、不队列。
- 多 P 任务采用 Bili23 风格标题：`source.title` 取 `page.part`，视频标题存入 `source.videoTitle`；空分 P 标题回退视频标题；旧任务兼容不迁移。
- 预查沿用匿名 `view` 校验与错误映射，不读 Cookie、不自动重试、失败不建任务。
