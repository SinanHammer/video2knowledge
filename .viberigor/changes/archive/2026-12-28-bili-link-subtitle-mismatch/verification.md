# 验证记录：bili-link-subtitle-mismatch

任务起点提交：448c3a3

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/bili23-client.test.ts tests/unit/download-contracts.test.ts`；`npm run typecheck`；`npm run lint` | 2 文件 45 通过；typecheck/lint 退出 0 | 先写测试并见 5 项失败（合集选错 BV/标题、缺失输入 BV 未失败、非法字段错归 EPISODE_NOT_FOUND、短链多 BV 未失败、LINK_PARSE_FAILED 文案未含合集与完整链接）；实现共享 BVID 提取与按 BVID 匹配后通过。约束类既有 4 项（多 P p=2、短链单 BV number 匹配、越界、非合集顶层标题）先写时通过，备注确认无实现前失败。CP1 按用户授权自动确认。 |
| 2.1 | `npx vitest run tests/unit/bili-material-client.test.ts tests/unit/download-contracts.test.ts`；`npm run lint`；`npm run typecheck` | 2 文件 29 通过；lint/typecheck 退出 0 | 先写测试并见 9 项失败（7 项旧接口桩/无校验、2 项错误表/文案缺失）；实现共享 BVID 提取、WBI `player/wbi/v2` 请求与 `cid`/`bvid` 身份校验、`view` 可选 `bvid` 校验、错误码映射和 `SUBTITLE_MISMATCH` 后通过；旧接口不再请求，Cookie 仅发 API 主机。 |
| 2.2 | `npx vitest run tests/unit/bili-material-client.test.ts`；`npm run lint`；`npm run typecheck` | 23 通过；lint/typecheck 退出 0 | 先写测试并见 6 项失败（时长过短/过长、双轨第二轨失败、非法/空字幕体、非法轨道名/URL、字幕 CDN 网络失败）；实现 cue 提取/生成拆分、时长区间校验、全轨先校验后统一写盘与错误映射后通过。CP2 按用户授权自动确认。 |
| 3.1 | `npx vitest run tests/unit/stage-worker.test.ts tests/integration/task-orchestration.test.ts tests/unit/download-contracts.test.ts`；`npm test -- --maxWorkers=1 --testTimeout=30000`；`npm run lint`；`npm run typecheck` | 目标 3 文件 82 通过；全量 48 文件 595 通过 / 3 跳过；lint/typecheck 退出 0 | 补充 worker `SUBTITLE_MISMATCH` 失败事件与 `artifacts: []` 断言、编排 material 失败后阶段 `failed`/保留错误码/自动链不启动 `subtitle`/`package`/package 未生成或更新的断言；现有错误传播实现已满足，无生产代码改动。首次并行跑目标测试时既有元数据排队用例 `queues metadata after link succeeds...` 在 2s `waitFor` 超时，单独重跑与顺序重跑通过，记为环境波动。 |
| 4.1 | `git diff --check`；人工对照 `design.md` 与 `specs/bili23-download/spec.md` | 无输出；两份文档描述一致 | 已同步 `architecture.md` 与 `rules/project.md`：WBI 签名 `x/player/wbi/v2`、`data.cid`/`data.bvid` 严格校验、逐轨内容与时长校验、全轨通过后统一写 `.srt`/`video.nfo`、`SUBTITLE_MISMATCH` 失败语义；未改正式规格（阶段 6 同步）。 |

## 规格一致性

检查时间：2026-12-28　轮次：第 2 轮（W1 修复后复核）
改动范围：448c3a3..HEAD，共 14 个文件（第 1 轮范围为 448c3a3..6fb5730，第 1 轮 W1 已在阶段 5 修复）
检查方式：按规格一致性检查逐条对照

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 5 | 5 | 0 | 0 | 0 |
| 需求（新增、修改） | 3 | 3 | 0 | 0 | 0 |
| 需求（删除） | 0 | 0 | 0 | 0 | 0 |
| 需求（改名） | 0 | 0 | 0 | 0 | 0 |
| 场景 | 22 | 22 | 0 | 0 | 0 |
| 设计决定 | 7 | 7 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

### CRITICAL

无

### WARNING

无（第 1 轮 W1：播放器响应 `code=0` 但缺少 `data` 或 `data.cid` 时错误返回 `DOWNLOAD_FAILED`；本轮已在 `src/external/bili-material-client.ts:764-767` 统一改为 `SUBTITLE_MISMATCH`，并补充 `tests/unit/bili-material-client.test.ts` 的 `data: null` 与 `cid: null` 用例，修复提交 `dd6dbf8`。）

### SUGGESTION

无

### 未核实

无

### 结论

没有 CRITICAL；WARNING 0 个，SUGGESTION 0 个。本检查未运行测试，验收证据见本文件后续各节。

## 回归验证

失败项逐个对照测试基线，标明是新增还是历史遗留。

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`；`npm run typecheck` | 均退出 0，无输出 | 0 | 0 |
| 单元 | `npx vitest run tests/unit/bili-material-client.test.ts`；`npm test -- --maxWorkers=1 --testTimeout=30000` | material 25 通过；全量 48 文件中 47 通过（596 通过、3 跳过），仅 `tests/unit/task-lock.test.ts` 1 项失败，退出 1 | 0 | 1：`tests/unit/task-lock.test.ts` "re-reads a corrupt lock once…" `expected 'corrupt' to be 'occupied'`，与 `baseline.md` 已知计时敏感项相同（本任务未改该测试/实现；修复前全量曾 595 通过/3 跳过） |
| 集成 | `npm test -- --maxWorkers=1 --testTimeout=30000`（含 `tests/integration/*`）；`npx vitest run tests/unit/stage-worker.test.ts tests/integration/task-orchestration.test.ts tests/unit/download-contracts.test.ts` | 集成与目标用例包含于回归；`task-orchestration` 51 项含新增 `SUBTITLE_MISMATCH` 停链用例通过；`portable-package` 3 项默认跳过 | 0 | 同全量已知 `task-lock` 项（不在集成文件） |
| 兼容性回归 | 全量测试中 `bili23-client`、`bili-material-client`、`download-contracts`、stage-worker 与编排既有用例；`git diff 448c3a3..HEAD` | 既有单 P/多 P/短链单 BV/非合集标题、DASH/备份回退/ffmpeg/NFO、Cookie 边界与错误码映射用例保持通过；字段契约未变 | 0 | 0 |
| 端到端 | `npm run make`；真实 `bili23 --no-color parse "https://www.bilibili.com/video/BV1QnPszSEq5?p=1" --json`；真实 `nav`/`view`/`player/wbi/v2` 形状核对（不打印 Cookie） | `npm run make` 退出 0（zip 打包成功）；真实 CLI 返回 12 集合集、目标 `BV1QnPszSEq5` 位于 `number=11`、`duration=1684`、`cid=36496805631`；真实 `view` 返回 `bvid` 与 `pages[0]` 符合设计；真实 `player/wbi/v2` 被 B 站风控 HTTP 412 拦截，未取得字幕字段形状 | 0 | 0 |
| 性能与安全 | 全量测试含安全边界与资源校验用例；工作区与临时目录 Cookie 值扫描；问题现场目录前后快照比对 | 安全与资源用例通过；4 个 Cookie 字段值在工作区/临时目录均 0 匹配；问题现场 11 个文件大小与 SHA-256 前后完全一致 | 0 | 0（无独立性能验收线，本次无新增性能要求） |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 448c3a3..HEAD` | 退出 0，无输出（含阶段 5 修复提交 `dd6dbf8` 及本轮提交） | 0 | 0 |

没有运行的类别说明：性能无独立基准/验收线，按既有测试套件回归；真实桌面 GUI 路径没有自动化工具，见“未覆盖的范围”。

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| [SUGGESTION][引入] `src/external/bili-material-client.ts:776` 字幕轨道列表中的非对象元素会被 `filter(isRecord)` 直接过滤掉，`subtitles: [null]` 会被当成 0 条轨道成功返回，不符合“不静默跳过/内容不可信即失败”的目标；依据：产物未覆盖（design D4 只规定 `subtitles` 必须为数组，未规定非对象元素） | 子 agent 第 1 轮 #1 | 不处理：该分支不在已确认的规格/设计中，修复会新增对外失败行为；保持本次范围不变，已记入“未覆盖的范围”作为已知限制 |
| [SUGGESTION][引入] `tests/unit/bili-material-client.test.ts:574` 缺少 `view` 响应缺失 `bvid` 或 `bvid` 非字符串时“不新增失败、继续成功”的回归测试，`viewBvid: null` 测试桩未被使用；依据：design D4（`viewData.bvid` 缺失时不新增失败以保持兼容） | 子 agent 第 1 轮 #2 | 成立；已补充 `accepts a view response without bvid when player identity matches` 回归测试，material 单测 25 项通过（提交见本轮审查修复提交） |

门禁提示：CRITICAL 0 条、WARNING 0 条、SUGGESTION 2 条；无未处理 CRITICAL/WARNING。

## QA

- **真实 CLI 契约**：运行 `C:\Users\ThinkPad\.workbuddy\binaries\python\versions\3.14.3\Scripts\bili23.exe --no-color parse "https://www.bilibili.com/video/BV1QnPszSEq5?p=1" --json`，退出 0；顶层 `title="古墓.风水"`、`uploader=""`，共 12 集、12 个不同 BVID，目标 `BV1QnPszSEq5` 为 `number=11`、标题「秦始皇真的是暴君吗？…」、`duration=1684`、`cid=36496805631`，与测试夹具一致，证明修复后按输入 BVID 选择目标与标题的输入事实仍成立。
- **真实 B 站响应形状核对（D7/S9）**：用本机 `cookie.json`（脚本不打印 Cookie 值）向 `api.bilibili.com/x/web-interface/nav`、`x/web-interface/wbi/view?bvid=BV1QnPszSEq5`、`x/player/wbi/v2?bvid=BV1QnPszSEq5&cid=36496805631`（均 WBI 签名）各请求一次。结果：`nav` HTTP 200、`code=0`、`isLogin=true`、`hasWbiImg=true`；`view` HTTP 200、`code=0`、`data` 为对象、`data.bvid` 为字符串且等于目标、`pages` 1 项且命中 `page=1`/`cid=36496805631`/`duration` 为数字；`player/wbi/v2` HTTP 412、`code=-412`、无 `data`。因此真实登录态字幕获取未验证（B 站风控拦截，未观察到与设计不符的字段形状），也没有伪造字幕字段通过；`-412` 在实现中按非鉴权非 0 映射为 `DOWNLOAD_FAILED`。
- **现场保护（AC10）**：问题任务目录 `C:\Users\ThinkPad\Desktop\20261228T013816-BV1QnPszSEq5-p1` 改动前快照 11 个文件（含 `video.mp4` SHA-256 `258b6371…`、`ai-zh.srt` `2c2c2710…`、`video.nfo` `bfe0d010…`、`task.json` `f021b61d…`、`package/evidence.json` `77de4d7c…`），阶段 5 重新生成同格式快照并用 `Compare-Object` 比对无差异，文件数与每个文件大小/哈希均一致。
- **Cookie 泄漏检查（AC10）**：从本机 `cookie.json` 读取 4 个 Cookie 字段值但不在命令输出中打印；扫描工作区（排除 `.git`/`node_modules`/`out`）及临时目录，匹配数为 0；本需求产物与日志中无 Cookie 值。
- **真实桌面 GUI**：本环境没有桌面 GUI 自动化工具，未做真实桌面窗口逐项走查；本变更只触及 external 层与共享错误表，UI 展示由既有编排/工作台测试覆盖，人工验收由用户在本地执行。

## 验收条件

对应 `proposal.md` 的验收条件，逐条给出证据。

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| 1 合集场景按输入 BVID 选目标、取目标标题 | `tests/unit/bili23-client.test.ts` · `selects a collection target by input BVID instead of global episode number` 通过（返回 `BV1QnPszSEq5`/目标标题/1684/`episodeNumber=1`）；真实 `bili23 parse` 返回相同合集事实 | 通过 |
| 2 多 P、越界、缺 BV、非法字段 | `selects the requested part among multiple episodes...`、`rejects a part number beyond a single matched episode...`、`fails with LINK_PARSE_FAILED when no parsed episode matches...`、`fails with LINK_PARSE_FAILED when the matched episode has invalid fields` 通过 | 通过 |
| 3 短链探测 | `fails with LINK_PARSE_FAILED when a short link resolves to a collection...`（重试文案含完整视频链接）、`keeps number-based matching for a short link resolving to a single BVID` 通过；既有 `returns the mapped error and creates no task directory when the probe fails` 通过 | 通过 |
| 4 WBI 字幕接口与 Cookie 边界 | `downloads the target episode video/audio, merges...` 断言 `/x/player/wbi/v2?` 带 `wts`/`w_rid`/`bvid`/`cid`、未请求 `/x/player/v2?`、媒体与字幕 CDN 不带 Cookie，通过；`bili-material-client` 全部 25 项通过 | 通过 |
| 5 身份校验（cid/bvid 缺失/不符、view bvid 不匹配） | `rejects a player response whose cid differs...`、`rejects a player response whose bvid is missing or differs...`、`rejects a player response whose identity data or cid is missing`、`fails early with DOWNLOAD_FAILED when the view response bvid differs...` 均通过并断言无 `.srt`/`.nfo`（view 不匹配时无 `video.mp4`）；`accepts a view response without bvid...` 保护兼容分支 | 通过 |
| 6 时长校验与正常字幕写出 | `rejects a subtitle whose last cue ends far before...`、`rejects a subtitle whose last cue ends more than 60 seconds after...` 均返回 `SUBTITLE_MISMATCH` 且无 `.srt`/`.nfo`；`writes a valid subtitle for a 60 second target and an NFO` 通过 | 通过 |
| 7 错误表与失败传播 | `download-contracts.test.ts` · `defines SUBTITLE_MISMATCH...` 通过；`stage-worker.test.ts` · `publishes SUBTITLE_MISMATCH with no artifacts...` 通过；`task-orchestration.test.ts` · `fails material on SUBTITLE_MISMATCH, stops the chain before subtitle/package, and leaves package untouched` 通过 | 通过 |
| 8 无字幕成功与鉴权/网络失败 | `succeeds without subtitles when no subtitle track exists`、`succeeds without subtitle files when the player subtitle field is null or absent`、`maps player authentication error codes...`、`maps player API network failure...`、`maps subtitle CDN network failure...` 通过 | 通过 |
| 9 回归与质量 | 任务验证记录先失败后通过（1.1/2.1/2.2 未实现前失败，3.1 补齐断言）；`npm run lint`/`npm run typecheck` 退出 0；material 25 项通过；全量 596 通过、3 跳过、1 项基线已知 `task-lock` 计时敏感失败（非新增） | 通过（仅基线已知历史遗留 1 项） |
| 10 安全与现场保护 | 问题现场目录 11 文件前后快照完全一致；仓库/临时目录 4 个 Cookie 字段值扫描均 0 匹配；本需求产物与日志无 Cookie 值 | 通过 |

## 未覆盖的范围

- 真实登录态字幕获取与字幕字段形状未验证：`player/wbi/v2` 在当前环境被 B 站风控返回 HTTP 412 / `code=-412`，未取得 `data.bvid`/`data.cid` 与字幕轨道；仅 `view` 响应的字段形状在真实接口核对通过。按设计 S9 如实记录，不伪造通过。
- 字幕校验失败时，已合并的 `video.mp4` 留在失败 attempt 目录，不登记为 `current`；写盘 I/O 失败时可能残留部分 `.srt` 文件，同样不登记为 `current`，重试使用新 attempt 目录（design D5 Risks）。
- 合集解析顶层 `uploader` 为空时本次不补齐 `task.source.uploader`；`video.nfo` 使用 `view.owner.name`，`package/source.json` 的 `uploader` 仍可能为空（design D2 Risks）。
- 审查 SUGGESTION #1 未处理：`data.subtitle.subtitles` 数组中的非对象元素会被 `filter(isRecord)` 忽略（例如 `subtitles: [null]` 会当作 0 轨成功）；该行为不在已确认规格中，暂作为已知限制，后续如需要另开变更。
- 真实桌面窗口逐项走查与人工验收未自动化（本环境无桌面 GUI 工具）；`npm run make` 打包通过，但桌面端路径仍待用户本地确认。
- 全量回归中 `tests/unit/task-lock.test.ts` 的已知计时敏感用例重复失败，属基线已知历史遗留，本次未修改该模块；本任务相关新增与既有测试均通过。

## 交付

变更说明：

- **改了什么**：链接解析在合集结果中按输入 URL 的 BVID 定位目标条目，合集标题取目标条目标题；无 BVID 可提取的短链解析到多个 BV 时返回 `LINK_PARSE_FAILED` 而不再猜测第 1 集。字幕获取改用 WBI 签名的 `x/player/wbi/v2`，校验返回的 `data.cid`/`data.bvid` 与字幕时间轴是否匹配目标视频；新增共享错误码 `SUBTITLE_MISMATCH`，校验失败不再静默写出字幕或标记成功。
- **对使用有什么影响**：合集视频不再把第 1 集的元数据或合集的顶层标题写入任务；短链指向合集时需改用含 BVID 的完整视频链接。字幕接口返回不相干或时长不符的字幕时，`material` 阶段会失败并停在下载阶段，需检查登录状态后重试，不再把错配字幕带进任务包。无字幕轨道时 `material` 仍成功，`subtitle`/`package` 阶段行为不变。
- **升级时要注意什么**：无需迁移存量数据；已经生成的问题任务包不会被自动修复或删除，需用户自行核对后删除并重建。字幕请求依赖 B 站登录态与当前 WBI key；若 `player/wbi/v2` 返回鉴权错误会提示 `CREDENTIALS_REQUIRED`，网络错误提示 `NETWORK_ERROR`。Cookie 仅在外部层用于向 `api.bilibili.com` 认证，不写入日志或产物。

规格同步报告（阶段 6，能力 `bili23-download`）：

- 一、门禁前要用户处理的：无（无阻塞能力、无新建 `TBD` Purpose、无退役能力）。
- 二、本次同步明细：正式规格 `.viberigor/specs/bili23-download/spec.md`，结果“合并”。修改需求 3 条：`WBI keys are refreshed before parse and for material download`（补充字幕 player-info 也走 WBI 签名，三个 API 请求均带 `wts`/`w_rid`，字幕请求带 `bvid`/`cid`）；`Link stage persists metadata or fails without partial writes`（按输入 BVID 过滤与分 P 下标、合集标题取目标条目、无输入 BVID 且多 BV 时失败、短链单 BV 保持 `entry.number`、`LINK_PARSE_FAILED` 指引）；`Material downloader fetches the target episode into an isolated attempt directory`（`x/player/wbi/v2`、view 返回不同 BVID 提前失败、播放器身份与字幕 body/时长校验返回 `SUBTITLE_MISMATCH`、全轨先校验后写盘、鉴权/网络错误映射）。无新增、删除、改名需求；被忽略的规格变更 Purpose 无。自检通过：正式规格无变更小节标题、无同名需求重复、3 条修改块的所有场景均保留并有 WHEN/THEN，其余 7 条需求与顺序未变；规格变更与审查记录的实际交付一致。PRD 已在同一次提交更新 R1、R4、R11 的“来源”列为 `bili-link-subtitle-mismatch`（未新增或改动 MVP 范围）。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已同步 | `.viberigor/specs/bili23-download/spec.md` 合并 3 条修改需求，无新增/删除/改名；PRD R1/R4/R11 来源已回写。 |
| PR | 未做 | 未获用户当次明确同意推送或开 PR；改动以本地 `main` 提交保存。 |
| 合并 | 未做 | 沿用现有 `main` 分支本地提交，无 PR 合并步骤；用户未要求推送、合并。 |
| 发布 | 未做 | 未获用户当次明确同意发布；`npm run make` 仅作构建验证，产物未发布。 |
| 发布后验证 | 未做 | 未发布。 |

本任务未新记范围外问题。既有待提交条目 `I-002`、`I-003` 保留在 `.viberigor/issues.md`，状态仍为“待提交”；因推送/PR 未获用户当次明确同意且提交位置未设置，未执行问题跟踪系统提交步骤，去向为留待用户后续决定“提交/暂缓/放弃”。
