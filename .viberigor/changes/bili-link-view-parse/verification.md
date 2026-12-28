# 验证记录：bili-link-view-parse

任务起点提交：0804656

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/bili-link-client.test.ts tests/unit/bili-login-client.test.ts tests/unit/download-contracts.test.ts`；`npm run typecheck`；`npm run lint` | 3 文件 58 通过；typecheck 退出 0；lint 退出 0 | 新增 `BiliLinkClient`（匿名 view + b23.tv HTTPS 重定向，含 45 秒总 deadline 与 5 跳限制）、`requestJson` 返回 `location`、更新 `LINK_PARSE_FAILED` 文案与 `probe-short-link` 可选 `episodeSpecified`；覆盖 AC1–AC6 相关单测；提交 `4987906` |
| 1.2 | `npx vitest run tests/unit/bili23-client.test.ts tests/unit/stage-worker.test.ts tests/integration/task-orchestration.test.ts tests/integration/external-boundary.test.ts tests/unit/stage-job-runner.test.ts`；`npm run typecheck`；`npm run lint` | 5 文件 113 通过；typecheck 退出 0；lint 退出 0 | 删除 `Bili23Client.parseLink`/`syncWbiKeys` 与 WBI 同步依赖；worker 的 link/probe-short-link 改接 `BiliLinkClient`，`StageWorkerClient` 增加 `probeShortLink`；编排层透传 `episodeSpecified` 并使用探测返回的 `episodeNumber` 拼规范 URL；测试先失败后修复通过；提交 `5b7d852`（检查点 2） |
| 1.3 | `rg -n "parseLink\|bili23 parse\|同步 WBI\|b23\\.tv.*bili23\|WBI key sync" src .viberigor/artifacts/project/architecture/architecture.md .viberigor/rules/project.md .viberigor/specs`；`npm run typecheck`；`npm run lint`；`node .agents/skills/vr-onboard/scripts/manifest.mjs record/verify` | `src`、架构与规则无旧的 link/短链/WBI 同步约定（命中项均为同时提及 `b23.tv`/`bili23` 的新约定表述；`.viberigor/specs` 的旧需求留阶段 6 同步）；typecheck/lint 退出 0；manifest 13/13 `ok` | 更新 `architecture.md` 技术栈、下载适配职责/符号、新建任务与规范化数据流、`bili23` 命令行契约、不保证范围及测试策略，明确 material 阶段 WBI/Cookie 边界与 link/短链错误语义；更新 `rules/project.md` 外部接口约束并重记两项受管哈希；提交 `18cb362` |
| 2.1 | `npx vitest run tests/unit/bili-link-client.test.ts tests/unit/stage-worker.test.ts tests/integration/task-orchestration.test.ts tests/integration/external-boundary.test.ts`；真实匿名 `view` 请求与 `b23.tv` 重定向；临时 live Vitest 冒烟（跑完删除，未入库）；`rg -n "parseLink\|bili23[^\n]*parse\|parse[^\n]*bili23\|probe-short-link" src` | 定向 4 文件 111 通过；真实接口均 HTTP 200、业务码 0 且字段合法：`BV1E7wtzaEdq` 单 P 1951s（cid 36694721904，无 ugc_season）、`BV1KSKwzJEEV` 2021s（view `pages` 长度 1、有 ugc_season）、`BV1QnPszSEq5` 1684s（view `pages` 长度 1、有 ugc_season）；真实 `b23.tv/BV1E7wtzaEdq` 302 到完整视频 URL，`b23.tv/BV1KSKwzJEEV?p=1` 302 到无 `p` 的完整视频 URL；live `BiliLinkClient.parseVideoLink`/`probeShortLink` 2 用例通过；源码检索无 `parseLink`/link 路径 `bili23 parse` 调用（仅保留 `probe-short-link` 作业与契约） | 真实匿名接口与短链冒烟通过（未打印 Cookie）；说明：`BV1KSKwzJEEV`/`BV1QnPszSEq5` 当前 `view` 均返回单 P `pages` 并带 `ugc_season`，其自身标题/UP 主/时长与解析结果一致 |

## 规格一致性

检查时间：2026-12-28　轮次：第 2 轮（W1 修复后复核）
改动范围：0804656..f7d32c5，共 19 个文件（第 1 轮范围为 0804656..669caa9，第 1 轮 W1 已在阶段 5 修复）
检查方式：按规格一致性检查逐条对照

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 4 | 4 | 0 | 0 | 0 |
| 需求（新增、修改） | 6 | 6 | 0 | 0 | 0 |
| 需求（删除） | 1 | 1 | 0 | 0 | 0 |
| 需求（改名） | 0 | 0 | 0 | 0 | 0 |
| 场景 | 20 | 20 | 0 | 0 | 0 |
| 设计决定 | 5 | 5 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

### CRITICAL

无

### WARNING

无（第 1 轮 W1：场景“Link stage does not touch WBI keys or bili23 config”缺少 link / probe 作业运行时直接证明不触碰 WBI 与 `config.json` 的测试；本轮已在 `tests/unit/stage-worker.test.ts` 增加两条通过真实 `BiliLinkClient`（桩 HTTP）运行 `link` 与 `probe-short-link` 作业的用例，断言只请求匿名 `view`/短链地址、请求头无 Cookie、临时 `config.json` 内容前后不变，定向 21 项通过，修复提交 `f7d32c5`。）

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
| 单元 | `npm test -- --maxWorkers=1 --testTimeout=30000` | 49 个文件中 48 通过，618 通过、3 跳过、1 失败（共 622），退出 1 | 0 | 1：`tests/unit/task-lock.test.ts` · "re-reads a corrupt lock once so a lock completed by a concurrent writer is not deleted (R2)" `expected 'corrupt' to be 'occupied'`，与 baseline.md 已知计时敏感项一致，本任务未改动该测试或 `src/main/task-lock.ts`；单文件复跑仍出现同一断言失败 |
| 集成 | `npm test -- --maxWorkers=1 --testTimeout=30000`（含 `tests/integration/*`）；`npx vitest run tests/unit/stage-worker.test.ts` | 集成用例全部包含于全量回归并通过；`stage-worker` 21 项通过（含新增两条真实 `BiliLinkClient` 作业用例）；`task-orchestration`、`external-boundary` 短链/边界用例通过 | 0 | 同全量已知 `task-lock` 项（不在集成文件） |
| 兼容性回归 | 全量测试中 `bili23-client`、`bili-material-client`、`download-contracts`、`bili-login-client`、stage-worker、`task-orchestration`、`local-scaffold-flow` 与 `external-boundary` 既有用例；`git diff 0804656..f7d32c5` | 既有 environment 配置初始化/版本/凭据检查/产物快照校验、material 下载与字幕校验、短链显式 `p`、多 P/越界/身份字段错误、错误码映射与重试用例保持通过；`bili23-client` 仅删除 `parseLink`/`syncWbiKeys` 相关旧用例并保留其余 | 0 | 0 |
| 端到端 | `npm run make`；真实匿名 `view` 与 `b23.tv` 302 核对（不打印 Cookie）；离线使用本机 Electron 缓存 | `npm run make` 退出 0（vite 构建与 zip 打包成功）；真实接口 HTTP 200/code=0：`BV1E7wtzaEdq` 单 P 1951s、`BV1KSKwzJEEV` 2021s（`pages` 长度 1、有 `ugc_season`）、`BV1QnPszSEq5` 1684s（`pages` 长度 1、有 `ugc_season`）；真实 `b23.tv/BV1E7wtzaEdq` 302 到 `https://www.bilibili.com/video/BV1E7wtzaEdq`，`b23.tv/BV1KSKwzJEEV?p=1` 302 到不带 `p` 的完整视频 URL | 0 | 0 |
| 性能与安全 | 全量测试含 `external-boundary`、`ipc-security` 等安全边界用例；工作区与 `Temp/opencode` 中 Cookie 字段值扫描；`link` / 短链作业测试断言请求头无 Cookie | 安全边界用例通过；从本机 `cookie.json` 读取 4 个字段值但不在输出打印，扫描 879 个文件匹配数 0；新增两条 worker 真实客户端用例断言 `view`/短链请求均无 `Cookie` 请求头且临时 `config.json` 内容前后一致；`probeEnvironment` 仅判 `cookie.json` 存在性 | 0 | 0（无独立性能验收线，本次无新增性能要求；短链总 deadline 45 秒与 view 15 秒超时有单测覆盖） |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 0804656..HEAD` | 退出 0，无输出（含阶段 5 修复提交 `f7d32c5`） | 0 | 0 |

没有运行的类别说明：无独立性能基准/验收线，按既有测试套件回归；真实桌面 GUI 路径没有自动化工具，见“未覆盖的范围”。审查修复 `459e711` 后复跑 `bili-link-client.test.ts` 30 项通过、`npm run typecheck`/`npm run lint` 退出 0；阶段 6 期间再次全量运行仍为 49 文件 618 通过、3 跳过、1 项 baseline 已知 `task-lock` 失败。

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| [WARNING][存量] `README.md:38-39`（以及 `.viberigor/artifacts/project/product/prd.md:26,98`、`docs/方案-视频知识速览.md:32,47`）仍把「调用 `bili23 --version`、`config path`、`parse --json`」「解析前刷新 WBI key」「依赖外部 `bili23` CLI 完成环境检查、登录与解析」写成现行行为，与本变更的提交行为不一致；README 不在任务 1.3 的 Files 或验收条件 7 的同步清单里，按验收条件 7「仓库检索不再有『link 阶段调用 bili23 parse』『短链探测走 bili23 parse』的现行约定」目前仍不成立，阶段 6 同步规格/PRD 时应把 README 和方案文档一并更新；依据：proposal 验收条件 7、规则 `rules/project.md` 外部 `bili23` 约束 | 子 agent 第 1 轮 #1 | 成立；已在阶段 6 提交 `730e527` 更新 `README.md`、`docs/方案-视频知识速览.md`、PRD MVP 范围/约束与 R1 来源，并同步两份正式规格；仓库检索 `bili23 parse`/`parse --json` 仅剩否定表述与测试名称，无现行调用约定 |
| [SUGGESTION][引入] `src/external/bili-link-client.ts:219-224` `probeShortLink` 对初始 source 只校验 `https:` 和 `hostname === b23.tv`，未校验端口为空/443 与无 userinfo，直接调用 `probeShortLink`（含 worker `probe-short-link` 作业入口）时 `https://b23.tv:8443/...` 或 `https://user@b23.tv/...` 仍会发起请求，与设计决策 3「每一跳……必须仍为 HTTPS、端口为空或 443、且不带 userinfo」及 `rules/project.md:53` 描述不完全一致；主进程编排路径因 `SHORT_LINK_PATTERN` 已拦截，属纵深防御缺口，建议对初始 URL 也复用 `isAllowedRedirectHop` 并补一条单测；依据：design.md Decisions #3、规则 `rules/project.md` 外部接口约束 | 子 agent 第 1 轮 #2 | 成立；已先写失败测试再对初始 URL 复用 `isAllowedRedirectHop`，补充端口 `:8443` 与 userinfo 不发起请求的断言，`bili-link-client.test.ts` 30 项通过、typecheck/lint 退出 0（提交 `459e711`） |
| [无新问题] 第 2 轮复查 `f7d32c5..9f62d1e`：上一轮 #1 已由 `730e527` 解决（README/PRD/方案/正式规格/`I-002` 与规格变更一致）、#2 已由 `459e711` 解决（初始 URL 复用 `isAllowedRedirectHop` 并有拒绝测试），修复未引入新问题 | 子 agent 第 2 轮 #1 | 已关闭，无需处理 |

门禁提示：第 1 轮 CRITICAL 0 条、WARNING 1 条、SUGGESTION 1 条（均已处理）；第 2 轮复查 CRITICAL 0 条、WARNING 0 条、SUGGESTION 0 条；无未处理 CRITICAL/WARNING。

## QA

- **真实匿名 `view` 接口**：用 Node `fetch` 匿名请求 `https://api.bilibili.com/x/web-interface/view?bvid=<BVID>`（仅固定 UA/Referer/Accept，无 Cookie），结果均 HTTP 200、`code=0`：
  - `BV1E7wtzaEdq`：`data.bvid` 一致、标题「从 LLM 到 Agent Skill，一期视频带你打通底层逻辑！」、`owner.name="马克的技术工作坊"`、`duration=1951`、`pages` 长度 1（`page=1`、`cid=36694721904`、`duration=1951`）、无 `ugc_season`。
  - `BV1KSKwzJEEV`：`data.bvid` 一致、标题「从0开始“做”一个Agent！【n8n草履虫教程】」、`owner.name="秋芝2046"`、`duration=2021`、`pages` 长度 1（`page=1`、`cid=30599154822`、`duration=2021`）、有 `ugc_season`。
  - `BV1QnPszSEq5`：`data.bvid` 一致、标题「秦始皇真的是暴君吗？湖北千年古墓挖出秦始皇统一六国的真相！」、`owner.name="脑洞乌托邦"`、`duration=1684`、`pages` 长度 1（`page=1`、`cid=36496805631`、`duration=1684`）、有 `ugc_season`。
- **真实 `b23.tv` 短链**：匿名 `fetch`（`redirect: 'manual'`）请求 `https://b23.tv/BV1E7wtzaEdq` 返回 302、`Location: https://www.bilibili.com/video/BV1E7wtzaEdq`；`https://b23.tv/BV1KSKwzJEEV?p=1` 返回 302、`Location: https://www.bilibili.com/video/BV1KSKwzJEEV`（无 `p`，按短链显式 `p=1` 取分 P）。
- **真实客户端冒烟**（任务 2.1）：临时 live Vitest 用例用真实 `BiliLinkClient` 解析上述视频与 `b23.tv` 短链通过，跑完删除未入库；未打印 Cookie。
- **现场保护（AC10）**：检查 `C:\Users\ThinkPad\Desktop` 下无 `20261228*` 目录（用户现场目录当前不存在，本任务未创建、修改或删除任何桌面任务目录）；`bili23` 配置目录内 `config.json`/`cookie.json` 的 LastWriteTime 分别为 2026-12-25 23:23:55、2026-12-25 22:31:14，本次未写入。
- **Cookie 泄漏检查（AC10）**：从本机 `cookie.json` 读取 `SESSDATA`/`bili_jct`/`DedeUserID`/`DedeUserID__ckMd5` 4 个字段值（未在输出打印），扫描工作区（排除 `.git`/`node_modules`/`out`）与 `C:\Users\ThinkPad\AppData\Local\Temp\opencode` 共 879 个文件，匹配数 0。
- **真实桌面 GUI**：本环境没有桌面 GUI 自动化工具，未做真实桌面窗口逐项走查；本变更触及 external 层、worker 与主进程编排，由对应单测与集成测试覆盖，人工验收由用户在本地执行。

## 验收条件

对应 `proposal.md` 的验收条件，逐条给出证据。

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| 1 单 P 回归与不再调用 `bili23 parse` | `tests/unit/bili-link-client.test.ts` · `parses a single-page video anonymously with the view endpoint (AC1)` 断言 `bvid=BV1E7wtzaEdq`、标题、UP 主、1951、`episodeNumber=1` 且请求仅 `x/web-interface/view` 无 Cookie；`tests/unit/stage-worker.test.ts` · `runs a single-page link job through the real anonymous link client without touching bili23 config (AC1...)` 经真实客户端执行 `link` 作业、`config.json` 不变；源码检索无 `parseLink`/`bili23 parse` 链接调用 | 通过 |
| 2 多 P 与分 P 越界 | `selects the requested page by page number in a multi-part video (AC2)`（`p=2` 取 page 2 时长、标题为 `data.title`）；`returns EPISODE_NOT_FOUND when pages has no matching page, including p>1 on a single-page video (AC2)`；`fails with LINK_PARSE_FAILED on API errors, malformed payloads and HTTP errors (AC4)` 覆盖 `pages` 缺失/非数组/为空；`falls back to data.duration when the target page omits duration` | 通过 |
| 3 合集目标 | `uses the target video title for a collection member and ignores collection names (AC3)` 返回目标自身标题与时长，不含合集名；真实 `view` 对 `BV1QnPszSEq5` 返回目标自身标题与 1684s | 通过 |
| 4 身份与字段校验、失败不写部分元数据 | `bili-link-client.test.ts` 的 `fails with LINK_PARSE_FAILED on API errors, malformed payloads and HTTP errors (AC4)`、`maps network and timeout failures to NETWORK_ERROR (AC4)`、`maps risk-control or HTTP errors thrown by requestJson to LINK_PARSE_FAILED`；`stage-worker.test.ts` · `passes client failures through with the client error code (spec R2: Parse failure)`、`task-orchestration.test.ts` · `leaves metadata unwritten when the link stage fails (spec R2...)` | 通过 |
| 5 短链解析与分 P 优先级、失败不建任务 | `follows an HTTPS redirect to a video URL without Cookie and prefers explicit p (AC5)`、`uses the redirect URL p when the short link has no explicit p, otherwise defaults to 1 (AC5)`、`defaults episodeSpecified to true for legacy probe calls`、`rejects invalid p in the redirect URL with LINK_PARSE_FAILED (AC5)`、`resolves relative Location...`、`enforces the 45-second total deadline...`、`limits redirects to five hops (AC5)`、`rejects off-allowlist, non-HTTPS, missing-location and non-video redirects...`、`propagates view validation errors from the probe and maps network failures (AC5)`；`stage-worker.test.ts` · `runs a short-link probe through the real anonymous link client...`、`passes episodeSpecified=false...`；`task-orchestration.test.ts` · `probes b23.tv before creating a task...`、`uses the probe-resolved redirect episode when the short link has no p`、`returns the mapped error and creates no task directory when the probe fails`；真实 `b23.tv` 302 核对 | 通过 |
| 6 错误文案 | `tests/unit/download-contracts.test.ts` · `guides LINK_PARSE_FAILED retries without stale bili23 config advice (AC6)` 通过，文案不含 bili23 配置字样、`needsUser=false`；既有错误码映射用例通过 | 通过 |
| 7 文档与检查 | `architecture.md` 与 `rules/project.md` 已在任务 1.3 更新；阶段 6 提交 `730e527` 同步两份正式规格、PRD（R1 来源）与 README/方案文档，仓库检索仅剩否定表述与测试名称；`I-002` 已回写为已修复（`bili-link-view-parse`） | 通过 |
| 8 真实接口验证 | 见 QA：真实匿名 `view` 核对 `BV1E7wtzaEdq`/`BV1KSKwzJEEV`/`BV1QnPszSEq5` 字段，真实 `b23.tv` 短链 302 核对，任务 2.1 临时 live `BiliLinkClient` 冒烟通过；未打印 Cookie（注：`BV1KSKwzJEEV` 当前 `view` 返回 `pages` 长度 1 且带 `ugc_season`，并非多 P `pages`，多 P 分支由夹具单测覆盖） | 通过（附响应形状说明） |
| 9 质量与回归 | 新增测试先失败再通过（任务 1.1/1.2/2.1 记录）；`npm run lint`、`npm run typecheck` 退出 0；全量 49 文件 618 通过、3 跳过、1 项 baseline 已知 `task-lock` 计时敏感失败（非新增）；`npm run make` 退出 0；`external-boundary`、stage-worker、task-orchestration、local-scaffold-flow、bili23-client、download-contracts 全部回归 | 通过（仅基线已知历史遗留 1 项） |
| 10 安全与现场 | 仓库与临时目录 4 个 Cookie 字段值扫描 0 匹配；link/短链请求测试断言无 Cookie；桌面无 `20261228*` 现场目录被触碰，`bili23` 配置未写入 | 通过 |

## 未覆盖的范围

- 真实 `view` 未观察到多 P `pages`（`BV1KSKwzJEEV`/`BV1QnPszSEq5` 当前均返回单 P `pages` 并带 `ugc_season`），多 P 分支只由 `bili-link-client.test.ts` 夹具覆盖；真实合集内多 P 视频未做联网验证。
- 真实桌面窗口逐项走查与人工验收未自动化（本环境无桌面 GUI 工具）；`npm run make` 打包通过，桌面端路径待用户本地确认。
- 全量回归中 `tests/unit/task-lock.test.ts` 的已知计时敏感用例再次失败（全量与单文件复跑各一次），与 `baseline.md` 已知失败一致，本次未改动该模块。
- 用户现场目录 `C:\Users\ThinkPad\Desktop\20261228T082046-BV1E7wtzaEdq-p1` 当前在桌面不存在，未能做前后快照比对；本次未创建或改动任何桌面任务目录，`bili23` 配置目录时间戳保持原样。

## 交付

变更说明：

- **改了什么**：`link` 阶段和 `b23.tv` 短链探测不再调用 `bili23 parse`，改由新增的 `src/external/bili-link-client.ts` 匿名调用 B 站 `x/web-interface/view` 接口并经 HTTPS 重定向展开短链；`view` 响应校验 `code`/`data.bvid`/`title`/`pages`/目标 `cid` 与时长，按 `page === episodeNumber` 选目标分 P；短链限制 HTTPS、白名单主机、最多 5 跳与 45 秒总 deadline，分 P 优先级为短链显式 `p` > 重定向 URL 的 `p` > 1；错误映射为网络/超时 `NETWORK_ERROR`、非法链接/重定向/响应/API 错误 `LINK_PARSE_FAILED`、目标分 P 缺失 `EPISODE_NOT_FOUND`，并更新 `LINK_PARSE_FAILED` 文案移除 bili23 配置提示；`Bili23Client` 删除 `parseLink`/`syncWbiKeys`，只保留环境探测与产物工具方法，`material` 链路不变。
- **对使用有什么影响**：所有单 P 视频不再因 bili23 3.0.0 `parse` 崩溃而卡在 `link` 阶段；短链指向分 P 时若短链无显式 `p` 会采用重定向 URL 的 `p`；`link` 失败时的提示改为检查链接有效性与可访问性；`link`/短链探测不读取或发送 Cookie，也不再改写 `bili23 config.json` 的 WBI key。
- **升级时要注意什么**：无需迁移存量数据，`task.json` schema 不变；已失败的单 P 存量任务可在升级后手动重试 `link` 阶段；`bili23` CLI 仍是 `environment` 阶段依赖；`material` 阶段继续使用 `cookie.json` 与 WBI 签名获取素材。

规格同步报告（阶段 6，能力 `bili23-download`、`local-task-workspace`）：

- 一、门禁前要用户处理的：无（无阻塞能力、无新建 `TBD` Purpose、无退役能力）。
- 二、本次同步明细：
  - `.viberigor/specs/bili23-download/spec.md`：结果「合并」。删除需求 1 条：`WBI keys are refreshed before parse and for material download`（`link`/短链不再调用 `bili23 parse`，材料保留自身 WBI 获取与 config fallback）；新增需求 1 条：`Material download refreshes WBI keys and falls back to config`（含 material WBI 签名场景与 `Link stage does not touch WBI keys or bili23 config` 场景）；修改需求 2 条：`Link stage persists metadata or fails without partial writes`、`CLI exit codes map to stable error codes and next actions`。无改名。正式规格 Purpose 已直接更新以反映 `link` 改由应用内客户端完成；被忽略的规格变更 Purpose 无（规格变更未带 Purpose）。
  - `.viberigor/specs/local-task-workspace/spec.md`：结果「合并」。修改需求 3 条：`Supported video identifiers are normalized locally`、`Unsupported or ambiguous inputs are rejected`、`Task scaffold performs no external work`；无新增、删除、改名；规格变更未带 Purpose，无被忽略项。
  - 自检通过：两份正式规格均无 `## ADDED/MODIFIED/REMOVED/RENAMED Requirements` 标题、无同名需求重复、每条需求有 SHALL/MUST 与场景；规格变更中的增/改需求块与正式规格同名块逐字一致；删除的旧 WBI 需求不再存在；其余需求与顺序未变。PRD 已更新 MVP 范围与约束依赖描述，R1 来源列追加 `bili-link-view-parse`；README 与 `docs/方案-视频知识速览.md` 已移除旧 `bili23 parse` 现行约定；`I-002` 状态回写为已修复（`bili-link-view-parse`）。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已同步 | `.viberigor/specs/bili23-download/spec.md`（删除 1、新增 1、修改 2）与 `.viberigor/specs/local-task-workspace/spec.md`（修改 3）；PRD R1 来源与约束已回写；提交 `730e527` |
| PR | 未做 | 未获用户当次明确同意推送或开 PR；改动以本地 `main` 提交保存 |
| 合并 | 未做 | 沿用现有 `main` 分支本地提交，无 PR 合并步骤；用户未要求推送、合并 |
| 发布 | 未做 | 未获用户当次明确同意发布；`npm run make` 仅作构建验证，产物未发布 |
| 发布后验证 | 未做 | 未发布 |

本任务记下的范围外问题：`I-002` 已回写为已修复（`bili-link-view-parse`）；`I-003` 仍为待提交，留待用户决定提交/暂缓/放弃。
