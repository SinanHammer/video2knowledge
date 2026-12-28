# 验证记录：B 站分 P 选择列表

任务起点提交：a1457e9

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/canonical-url.test.ts --testTimeout=30000`；`npm run typecheck` | 29 passed（29）；typecheck exit 0 | 实现前新增 11 个 `analyzeVideoInput` 用例均失败（`analyzeVideoInput is not a function`）；实现后全部通过，既有 `canonicalizeVideoInput` 18 项保持通过 |
| 1.2 | `npx vitest run tests/unit/task-schema.test.ts --testTimeout=30000`；`npm run typecheck` | 5 passed（5）；typecheck 在 1.4 夹具同步后 exit 0 | 新增 `toTaskSummary` 透出 `videoTitle` 用例，实现前失败（返回摘要缺 `videoTitle`）；“空白 `videoTitle` 省略”为约束测试，实现前已通过（未看到它失败）；`schemaVersion:1` 与 `PACKAGE_RULES_VERSION='1.1.0'` 保持不变；`TaskStore.createTask` 返回收窄为 `TaskStoreCreateResult`，`ipc.ts` 透传 `selection` |
| 1.3 | `npx vitest run tests/unit/bili-link-client.test.ts --testTimeout=30000`；`npx vitest run tests/unit/stage-worker.test.ts --testTimeout=30000` | 64 passed（64）；25 passed（25） | 新增用例先于实现落地，加载/断言因缺少 `inspectVideoParts`/`inspectShortLink` 等导出而失败，实现后通过。覆盖匿名 `view` 严格校验、`pages` 排序与时长回退、`part` 空回退 `data.title`、错误映射、短链显式/无 `p`/单 P、45 秒/5 跳/主机白名单与 `probe-parts` 专用 catch（网络/代理→`NETWORK_ERROR`，其余→`LINK_PARSE_FAILED`，不落 `SUBTITLE_UNREADABLE`） |
| 1.4 | `npx vitest run tests/unit/stage-job-runner.test.ts --testTimeout=30000`；`npm run typecheck` | 16 passed（16）；typecheck exit 0 | 新增 `probe-parts` 60 秒超时返回 `WORKER_TIMEOUT` 与 fork/postMessage 失败返回 `WORKER_CRASHED` 用例；因默认超时已覆盖，未看到这两项失败（实现未改动 `stage-job-runner.ts`）。同步 5 个集成测试/夹具的 `metadata.videoTitle`，新增 `tests/helpers/direct-create.ts` 收窄直接创建返回值以收敛联合类型 |
| 1.5 | `npm run typecheck`；`npx vitest run tests/unit/bili-link-client.test.ts tests/unit/stage-worker.test.ts tests/unit/stage-job-runner.test.ts tests/unit/task-schema.test.ts --testTimeout=30000` | typecheck exit 0；4 文件 110 passed（110） | 检查点 1 汇总。预查请求样例：BVID 作业 `{ jobId, kind:'probe-parts', sourceType:'bvid', bvid:'BV12345678901' }`，短链作业 `{ jobId, kind:'probe-parts', sourceType:'short-link', source }`；客户端实际发 `GET https://api.bilibili.com/x/web-interface/view?bvid=...`（15 秒超时、匿名头、无 Cookie）。结果样例：`{ ok:true, mode:'parts', bvid, videoTitle:'  多 P 视频  ', pages:[{ episodeNumber:1, title:'第一讲', durationSeconds:100 }, { episodeNumber:2, title:'  多 P 视频  ', durationSeconds:500 }] }`、单 P `{ ok:true, mode:'single', bvid, episodeNumber:1 }`、短链带 `p` 为 `mode:'explicit'`。标题规则样例：多 P 目标页 `part='  第一讲  '` → `title='第一讲'`、`videoTitle='多 P 视频'`；`part='   '` 或非字符串 → `title='多 P 视频'`；单 P `title='多 P 视频'`、`videoTitle='多 P 视频'`（`bili-link-client.test.ts` 132/175/207 行用例） |
| 2.1 | `npx vitest run tests/integration/task-store.test.ts --testTimeout=30000`；`npm run typecheck` | 21 passed（21）；typecheck exit 0 | 先写失败测试：`ensureTaskRootAvailable` 只读检查（可用根不建/不改文件，缺失根抛 `RootUnavailableError`）、`createTask(input, now, target)` 以 target 去重/ID/规范引用并保留原 `input`（`created=false` 不写盘不改 `task.json`、短链原输入保留）、`videoTitle` 合并磁盘非空优先/空白可补写/空值省略。实现前 4 项失败（缺方法/缺 target 支持/`videoTitle` 未合并），实现后 21 项全部通过；既有不传 target 行为不变 |
| 2.5 | `npm run typecheck`；`npx vitest run tests/integration/task-orchestration.test.ts tests/integration/ipc-security.test.ts tests/integration/task-store.test.ts tests/unit/evidence-package.test.ts tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts --testTimeout=30000 --maxWorkers=1` | typecheck exit 0；6 文件 127 passed（127） | 检查点 2 汇总：编排/预查/选中创建/link 标题写入/包校验（2.2）、IPC 通道与 preload（2.3）、`source.json` 与提示词旧包兼容（2.4）定向测试与 typecheck 均通过。首次并发运行曾遇到既有 `queues metadata after link succeeds` 的 `waitFor` 2 秒超时（单测重跑及随后串行全组通过，判定为定时敏感抖动，未改断言） |
| 2.4 | `npx vitest run tests/unit/evidence-package.test.ts tests/unit/package-prompt.test.ts tests/unit/task-prompt-coordinator.test.ts --testTimeout=30000`；`npm run typecheck` | 3 文件 18 passed（18）；typecheck exit 0 | 实现先于新增测试落地（本轮未观察到先失败）；测试覆盖：有非空 `source.videoTitle` 时 `source.json` 原样写入（不 trim）、缺失/纯空白省略该键、`evidenceSha256` 不因 `videoTitle` 变化、`PACKAGE_RULES_VERSION` 保持 `1.1.0`；提示词仅在 `videoTitle` 去空白非空且不同于 `title` 时追加 `- 视频标题：<原文>`，缺失/空白/相同（含两侧空白）时保持旧摘要逐字不变 |
| 2.3 | `npx vitest run tests/integration/ipc-security.test.ts --testTimeout=30000`；`npm run typecheck` | 21 passed（21）；typecheck exit 0 | 新增 `tasks:createPart` 通道与 preload `createPart`；测试覆盖：通道白名单含 `tasks:createPart`、preload 方法表含 `createPart` 且调用参数为 `('tasks:createPart', source, episodeNumber)`、远程 sender 返回 `UNTRUSTED_SENDER`、非字符串 source 返回 `INVALID_SOURCE`、非法 episode（0/-1/1.5/NaN/Infinity/超出安全整数/字符串）返回 `INVALID_EPISODE` 且不触发作业、合法创建返回摘要且重复调用 `created:false`、`TASK_DIRECTORY_FAILED` 与根目录消失均归一 `ROOT_UNAVAILABLE` 且不重建目录；`tasks:create` 多 P selection 原样透传且不创建任务 |
| 3.1 | `npx vitest run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts --testTimeout=30000`；`npm run typecheck` | 2 文件 99 passed（99）；typecheck exit 0 | 先写失败测试，首次运行“分 P 选择”9 项失败（`probing` 未禁表单、面板未渲染等）；实现后 1 项失败（`refreshList` 后已有任务标记未重绘），在 `renderTasks()` 补 `renderPartPanel()` 后通过。覆盖：probing 禁用表单/按钮且无取消、重复提交忽略、按 `page` 升序单选列表（`part-option-<p>` 同 `name`）、`P<n>`/纯文本分 P 标题/时长、按当前 `tasks[].canonicalUrl` 精确匹配 `part-existing-<p>`、刷新列表保留已选行与 `sourceSnapshot` 且更新已有标记、未选禁用创建、取消不调用 `createPart`、提交中禁用并显示「创建中…」、失败显示 `${code}: ${message}` 保留选择重试、`created=false` 时即使当前打开其他任务也打开返回任务、直接创建成功/失败同样打开返回任务、`ROOT_UNAVAILABLE` 恢复根目录提示并重置 idle、`createPart` 调用参数为原始快照与选中序号。同步 `panelApi`/`withBrowserApi` 与 `renderer-browser-panel.test.ts` 的 `createPart`/`videoTitle` 夹具 |
| 3.2 | `npx vitest run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts --testTimeout=30000`；`npm run typecheck` | 2 文件 99 passed（99）；typecheck exit 0 | 测试与 3.1 一并先于实现写入（首次运行新增 9 项用例失败，含父标题行缺失）；覆盖：列表主标签为分 P 标题、`videoTitle` 非空且不同于 `task.title` 时追加 `task-item-video-title` 纯文本行（超长截断并保留完整 `title` 属性）、相同/空白/旧任务缺失不新增 DOM；详情 `task-detail-video-title` 显示 `视频：<videoTitle>`，优先 `detail.source.videoTitle` 再回退 `summary.videoTitle`，与任务标题相同或旧任务不显示；轮询刷新摘要后 `summarySignature` 变化触发活动详情重载；HTML 注入样例均作为纯文本渲染；`styles.css` 补充分 P 面板/radio 行/已有标记/父标题紧凑样式，radio 为原生可键盘操作控件 |
| 3.3 | `npx vitest run tests/unit/renderer-task-panel.test.ts tests/unit/renderer-browser-panel.test.ts tests/unit/renderer-login-panel.test.ts --testTimeout=30000`；`npm run typecheck` | 3 文件 107 passed（107）；typecheck exit 0 | 检查点 3 汇总：分 P 选择状态机、父标题展示/样式与全部 renderer 回归测试通过，typecheck 无错误；进入阶段 5 完整回归、真实接口核对、回退兼容、规格一致性检查与独立审查 |
| 2.2 | `npx vitest run tests/integration --testTimeout=30000`；`npm run typecheck` | 12 文件 191 passed / 3 skipped（194）；typecheck exit 0 | 新增 `task-orchestration.test.ts` 预查/选中创建/link 写入/包校验用例；实现先于测试更新落地（本轮补充测试时已无“先失败”观察，旧无 `p` 用例的期望已按新契约改写）。覆盖：无 `p` BV/完整 URL/短链单 P 自动 `?p=1` 且预查发生在建记录前、多 P 返回 `selection` 不落盘不启链、显式 `p` 不预查、根不可用 `ROOT_UNAVAILABLE` 且不发预查、`NETWORK_ERROR`/`LINK_PARSE_FAILED`/`WORKER_TIMEOUT`/崩溃不重试不落盘、17 种非法 `probe-parts` outcome → `LINK_PARSE_FAILED`、`createLocalTaskPart` 非短链本地创建/短链经 `probe-short-link(episodeSpecified:true)`/非法 episode→`INVALID_EPISODE`/已有任务 `created=false` 不改 `task.json`、link 写 `title`+`videoTitle` 失败不写、旧任务重试保留磁盘非空 `source.title` 只补 `videoTitle`、元数据刷新与重命名保留 `videoTitle`、`verifyPackageIntegrity` 接受缺失/字符串并拒绝非字符串。同步 6 个集成测试 runner 响应 `probe-parts` |

## 规格一致性

检查时间：2026-12-28　轮次：第 1 轮
改动范围：a1457e9..5826bdb，共 36 个文件（另含审查修复提交）
检查方式：按规格一致性检查逐条对照（独立只读子 agent 阅读源码与测试断言，不运行测试）

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 13 | 13 | 0 | 0 | 0 |
| 需求（新增、修改） | 12 | 12 | 0 | 0 | 0 |
| 需求（删除） | 0 | 0 | 不适用 | 无删除小节 | 0 |
| 需求（改名） | 0 | 0 | 不适用 | 无改名小节 | 0 |
| 场景 | 65 | 65 | 0 | 0 | 0 |
| 设计决定 | 16 | 16 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

注：需求为新增 2 条（`local-task-workspace` 1、`subtitle-evidence-package` 1）、修改 10 条；场景共 65 个（`local-task-workspace` 33、`bili23-download` 12、`subtitle-evidence-package` 5、`task-title-and-worker-timeout` 8、`browser-workspace` 7）；设计决定按 Decisions 8 条、Compatibility 6 条、Rollback 2 条计 16 条。

### CRITICAL

无

### WARNING

无

### SUGGESTION

- **S1** 任务 2.2 验证记录备注写的非法 `probe-parts` outcome 数量与测试实际不一致
  - 位置：`.viberigor/changes/bilibili-part-selection/verification.md` 任务 2.2 备注写“18 种非法 `probe-parts` outcome”；`tests/integration/task-orchestration.test.ts` 的 `invalidOutcomes` 实际为 17 项。
  - 修法：把“18 种”改为“17 种”。
  - 处理：已改正为“17 种”（仅验证记录计数笔误，不影响任务完成与通过记录）。
- **S2** 设计决定 D2（`tasks:createPart` 非法 `episodeNumber` 返回 `INVALID_EPISODE`）在编排层错误结果中回退为“未知错误。”
  - 位置：`src/main/task-orchestration.ts` 的 `createLocalTaskPart` 调用 `createErrorResult('INVALID_EPISODE')`，共享错误表无该码而返回 `message: '未知错误。'`；对外 IPC 在 `src/main/ipc.ts` 已先行拦截并返回“分 P 序号必须是大于 0 的整数。”，端到端行为不受影响。
  - 修法：在 `createLocalTaskPart` 直接返回与 `ipc.ts` 一致的 `{ ok: false, code: 'INVALID_EPISODE', message: '分 P 序号必须是大于 0 的整数。' }`，并在编排测试断言该消息。
  - 处理：已修复（提交见下），`task-orchestration` 定向测试通过。

### 未核实

无

### 结论

没有 CRITICAL；WARNING 0 个，SUGGESTION 2 个（均已处理）。本检查未运行测试，验收证据见本文件后续各节。

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`；`npm run typecheck` | 均退出 0，无输出 | 0 | 0 |
| 单元与集成全量 | `npm test -- --maxWorkers=1 --testTimeout=30000`（S2 修复后最终运行） | 49 个文件全部通过，706 通过、3 跳过（共 709），退出 0，耗时 98.28s | 0 | 0（基线已知 `tests/unit/task-lock.test.ts` 计时敏感用例本轮通过；此前 2.5 观察到的 `task-orchestration` 并发 `waitFor` 抖动在单文件受负载运行时偶现一次、单测复跑与串行全量均通过，判为既有定时敏感） |
| 兼容性回归 | 全量测试中 `bili-link-client`、`stage-worker`、`stage-job-runner`、`task-orchestration`、`task-store`、`ipc-security`、`external-boundary`、`evidence-package`、`package-prompt`、`task-prompt-coordinator`、`renderer-task-panel`、`renderer-browser-panel`、`renderer-login-panel`、`subtitle-package-flow` 及既有单测全部通过；`git diff --stat a1457e9..HEAD` | 既有显式 `p` 本地创建、短链优先级/重定向校验、七阶段与产物校验、旧任务包校验/提示词、旧任务读取与展示用例保持通过 | 0 | 0 |
| 端到端与构建 | `npm run make`；真实匿名 `view` 核对；真实 `BiliLinkClient` 临时 live 冒烟 | `npm run make` 退出 0（vite 构建与 zip 打包成功，产物 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`）；真实 `view` 与 `inspectVideoParts` 解析一致（见 QA）；live 冒烟 2 项通过后删除临时用例 | 0 | 0 |
| 回退兼容验证（Rollback） | 当前代码生成含 `videoTitle` 的新 `task.json`/新任务包与无字段旧夹具；临时 worktree 检出任务起点 `a1457e9` 运行只读验证脚本 | 当前代码：新旧夹具 `verifyPackageIntegrity` 均 `{ok:true,cueIds:['T01-000001']}`，新包 `source.json` 含 `videoTitle`、提示词含 `- 视频标题：父视频标题`，旧包无该行；`a1457e9` 旧代码：新旧夹具均校验通过、`TaskStore.listTasks`/`getTask` 读取成功且标题仍为“第一讲”、旧包提示词与当前代码逐字一致，新包提示词被旧代码忽略 `videoTitle`（无该行）；验证后临时 worktree 已移除，脚本与夹具留存在 `C:\Users\ThinkPad\AppData\Local\Temp\opencode\rollback-fixtures` | 0 | 0 |
| 性能与安全 | 全量测试含 `external-boundary`、`ipc-security`、`bili-link-client` 匿名/Cookie 断言；工作区与 `Temp/opencode` Cookie 字段值扫描 | 安全边界用例通过；从本机 `cookie.json` 读取 4 个字段值（不在输出打印），扫描 2273 个文件匹配数 0；预查/链接请求仅固定匿名头、无 Cookie 单测覆盖 | 0 | 0（无独立性能验收线，本次无新增性能要求；`probe-parts` 沿用 60 秒作业上限、短链 45 秒 deadline、单请求 15 秒超时有测试覆盖） |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range a1457e9..HEAD` | 退出 0，无输出 | 0 | 0 |

没有运行的类别说明：无独立性能基准/验收线，按既有测试套件回归；真实桌面 GUI 路径没有桌面自动化工具，见“未覆盖的范围”。首次 `npm run lint` 发现的纯 Prettier 格式问题与测试 `prefer-const` 已用 `npx eslint . --fix` 修复并单独提交（`5826bdb`），随后重新运行 lint、typecheck、全量测试通过。

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| 独立规格一致性检查（范围 `a1457e9..5826bdb`）结论：CRITICAL 0、WARNING 0、SUGGESTION 2（S1 验证记录计数笔误、S2 编排层非法 `INVALID_EPISODE` 消息回退为“未知错误。”），任务 13/13、需求 12/12、场景 65/65、设计决定 16/16 | 独立只读子 agent（新上下文，按 `vr-spec-verify`） | 已处理；详见“规格一致性”一节 |
| S1：任务 2.2 备注“18 种非法 outcome”与测试实际 17 项不符 | 独立规格一致性检查 / 独立代码审查（两处均提出） | 已核实 `tests/integration/task-orchestration.test.ts` 的 `invalidOutcomes` 为 17 项，已将 `verification.md` 备注与验收条件证据改为 17 种；仅记录笔误，不影响代码与测试 |
| S2：`createLocalTaskPart` 对非法 `episodeNumber` 调用 `createErrorResult('INVALID_EPISODE')` 返回 `message: '未知错误。'`（经 IPC 端到端路径已被 `ipc.ts` 先行拦截，仅直接调用编排层受影响） | 独立规格一致性检查 / 独立代码审查（两处均提出） | 已核实；`src/main/task-orchestration.ts` 的 `createLocalTaskPart` 改为直接返回与 `ipc.ts` 一致的 `{ ok: false, code: 'INVALID_EPISODE', message: '分 P 序号必须是大于 0 的整数。' }`，`tests/integration/task-orchestration.test.ts` 断言完整结果；定向复跑该用例通过、`npm run lint`/`npm run typecheck` 退出 0、最终全量 49 文件 706 通过/3 跳过；提交见阶段 5 修复提交 |
| 独立只读代码审查（范围 `a1457e9..5826bdb`）结论：CRITICAL 0、WARNING 0、SUGGESTION 2（S1、S2，同上） | 独立只读子 agent（新上下文，按 `vr-code-review`） | 无 CRITICAL/WARNING 需回退阶段；2 条 SUGGESTION 均已按上两行修复/更正并复跑验证 |

## QA

- **真实匿名 `view` 接口**：用 `curl.exe`（固定匿名 UA/Referer/Accept，无 Cookie）请求 `https://api.bilibili.com/x/web-interface/view?bvid=<BVID>`，对比临时 live Vitest（调用真实 `BiliLinkClient.inspectVideoParts`，不打印 Cookie，跑完删除）：
  - `BV1fE411q7Wz`：`code=0`、标题「《葫芦丝零基础入门课堂》免费教程分p观看更新到15次课《桥边姑娘和三吐》」、`pages` 15 项（`page=1`/`part`「葫芦丝入门第一课认识葫芦丝和低音567到中音1的吹奏指法练习」/`duration=1386` 等）；`inspectVideoParts` 返回 `mode:'parts'`、`videoTitle` 相同、15 页逐项 `{episodeNumber,title,durationSeconds}` 与原始 `pages[]` 按 `page` 升序映射完全相等（2 项 live 断言通过）。
  - `BV1LpD3YsETa`：`code=0`、标题「【教学】b站视频 手机怎么分集分p ?」、`pages` 2 项（`page=1` duration 106、`page=2` duration 31）；`inspectVideoParts` 返回 2 页且逐项相等。
  - 说明：Node 原生 `fetch` 匿名请求部分 BVID 返回 HTTP 412（风控），改用与客户端一致的 Node `https`/curl 请求头后 HTTP 200/code=0；未打印 Cookie。
- **现场保护**：预查与真实接口核对均不触碰已有任务目录，未写入 `bili23` 配置或 `cookie.json`；回退验证夹具位于仓库外临时目录。
- **Cookie 泄漏检查**：从本机 `cookie.json` 读取 `SESSDATA`/`bili_jct`/`DedeUserID`/`DedeUserID__ckMd5` 4 个字段值（未打印），扫描工作区（排除 `.git`/`node_modules`/`out`/`release`）与 `C:\Users\ThinkPad\AppData\Local\Temp\opencode` 共 2273 个文件，匹配数 0。
- **真实桌面 GUI**：本环境没有桌面 GUI 自动化工具，未做真实桌面窗口逐项走查；分 P 面板/键盘交互由 jsdom 渲染测试覆盖，人工验收由用户在本地执行。

## 验收条件

对应 `proposal.md` 的验收条件，逐条给出证据。

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| 1 预查触发与创建结果 | `tests/integration/task-orchestration.test.ts` 无显式 `p` 的 BV/完整 URL/短链预查（多 P 返回 `selection` 不建目录不启链、单 P 直接创建 `?p=1`、显式 `p` 不预查、`source.input` 保留原文）；`tests/unit/canonical-url.test.ts` `analyzeVideoInput` 显式/无显式判定 | 通过 |
| 2 预查校验与错误 | `tests/unit/bili-link-client.test.ts` 匿名 `view` 全量校验（`code`/`data`/`bvid`/`title`/`pages`/`page` 唯一正整数/`cid`/`duration` 回退/`part` 空回退）与 `NETWORK_ERROR`/`LINK_PARSE_FAILED` 映射；`tests/unit/stage-worker.test.ts` `probe-parts` 专用 catch 不落 `SUBTITLE_UNREADABLE`；编排测试 17 种非法 outcome 映射 `LINK_PARSE_FAILED` 且失败无目录/不重试/不写部分元数据 | 通过 |
| 3 分 P 列表与交互 | `tests/unit/renderer-task-panel.test.ts` 分 P 选择用例（`part-selection`、按 `page` 升序 radio、`part-existing-<p>` 精确匹配当前 `canonicalUrl` 不额外请求、未选禁用创建、选中调用 `createPart`、取消不调用、`created=false` 打开已有任务且不改文件、无多选/批量控件）；`tests/integration/task-orchestration.test.ts` `createLocalTaskPart` 保留原输入与复用不写盘 | 通过 |
| 4 标题语义与兼容 | `tests/unit/bili-link-client.test.ts` 多 P `part.trim()`/空回退 `data.title`、单 P `data.title`、`videoTitle` 返回；`tests/integration/task-orchestration.test.ts` link 写入 `source.title`/`source.videoTitle`、失败不写、旧任务重试保留已有非空标题；`EPISODE_NOT_FOUND` 保持；`schemaVersion` 1 | 通过 |
| 5 展示、任务包与旧数据 | `tests/unit/renderer-task-panel.test.ts` 列表 `task-item-video-title`/详情 `task-detail-video-title`（`视频：<videoTitle>`）、旧任务无新增行、轮询刷新；`tests/unit/evidence-package.test.ts` `source.json` 可选 `videoTitle`/指纹不含该字段/旧包兼容；`tests/unit/package-prompt.test.ts` `- 视频标题：` 条件与旧包逐字不变；回退验证旧代码读取新夹具通过 | 通过 |
| 6 界面状态 | `tests/unit/renderer-task-panel.test.ts` probing 禁用表单且无取消、selecting 可取消、submitting 禁用且显示「创建中…」、失败 `${code}: ${message}` 保留重试、`ROOT_UNAVAILABLE` 走根目录恢复、标题 HTML 注入按纯文本渲染 | 通过 |
| 7 边界与安全 | 全量安全边界用例通过；预查/link 请求匿名头无 Cookie 单测；Cookie 扫描 2273 文件 0 匹配；无合集展开/批量/自动创建路径（设计 Non-Goals 与测试断言） | 通过 |
| 8 规格与文档 | 阶段 5 规格一致性检查 12/12 需求、65/65 场景通过；阶段 6 同步 5 份正式规格并通过自检脚本（5/5 `OK`、重跑 `already-synced`）、回写 PRD/架构/规则/领域模型/README 并执行过时描述扫描无残留，详见“交付” | 通过 |
| 9 质量与回归 | lint/typecheck 退出 0；全量 49 文件 706 通过、3 跳过、0 失败；`npm run make` 退出 0；提交信息检查退出 0；上述定向回归全部通过 | 通过 |
| 10 真实接口核对 | 见 QA：`BV1fE411q7Wz` 15 页与 `BV1LpD3YsETa` 2 页真实匿名 `view` 与 `inspectVideoParts` 解析逐项一致，未打印 Cookie、未改已有任务目录 | 通过 |

## 未覆盖的范围

- 真实桌面 GUI 逐项人工走查未自动化（本环境无桌面 GUI 工具）；由 jsdom 渲染测试、IPC/编排集成测试与 `npm run make` 构建通过覆盖，桌面端实际交互待用户本地确认。
- 真实 B 站视频的“选择分 P 后完整下载/字幕/任务包”端到端联网链路未执行（会写入本地任务目录）；预查与 link 解析已用真实匿名接口核对，其余由集成测试夹具覆盖。
- 基线已知 `tests/unit/task-lock.test.ts` 计时敏感用例本轮全量通过；`task-orchestration` 并发 `waitFor` 抖动在单文件受负载运行时再次出现一次，单测复跑通过，未改断言。

## 交付

变更说明：

- **改了什么**：无显式 `p` 的 BV 号、完整视频 URL 与 `b23.tv` 短链在创建任务前经 `probe-parts` worker 作业匿名预查目标视频自身 `pages[]`（不读/不发 Cookie，失败不建任务、不自动重试）：单 P 直接按 `p=1` 创建，多 P 返回待选择列表（序号、分 P 标题、时长、已有任务标记）由渲染层内联单选，选中后经固定 IPC `tasks:createPart(source, episodeNumber)` 无状态创建/复用，取消不创建；显式 `p`（含短链自身 `p` 优先于重定向 URL `p`）保持直接创建、不提前预查。多 P 新任务 `link` 成功时 `source.title` 取目标页 `part.trim()`（空/缺失/非字符串回退 `data.title`）、`source.videoTitle` 保存视频级 `data.title`，列表/详情在父标题不同于任务标题时展示父视频标题；任务包 `source.json` 可选写入 `videoTitle` 且不参与 `evidenceSha256`，提示词仅在 `videoTitle` 去空白非空且不同于 `title` 时追加 `- 视频标题：` 行，旧任务包与旧任务兼容不迁移。
- **对使用有什么影响**：输入多 P 视频链接（不带 `p`）时会先看到分 P 列表，需要单选后点「创建任务」才会创建对应分 P 任务；已在任务列表中的分 P 会标「已有任务」，选中后打开已有任务而不改写其文件；多 P 任务名称使用分 P 标题，列表与详情保留并显示父视频标题；旧任务保持原有标题与提示词不变，可选在升级后手动重试 `link` 补 `videoTitle`（保留已有非空 `source.title`）。
- **升级时要注意什么**：无需迁移存量数据，`task.json` 与任务包 `source.json` 的新字段均为可选，`schemaVersion` 保持 `1`、`PACKAGE_RULES_VERSION` 保持 `1.1.0`；不展开合集、不自动多选或批量创建；无显式 `p` 的创建前预查依赖匿名 `view` 接口可访问，失败会显示链接/网络错误且不创建任务目录。

规格同步报告（阶段 6，能力 `local-task-workspace`、`bili23-download`、`subtitle-evidence-package`、`task-title-and-worker-timeout`、`browser-workspace`）：

- 一、门禁前要用户处理的：无（无阻塞能力、无新建 `TBD` Purpose、无退役能力）。
- 二、本次同步明细：
  - `.viberigor/specs/local-task-workspace/spec.md`：结果「合并」。新增需求 1 条：`Multi-part videos require explicit part selection`；修改需求 5 条：`Supported video identifiers are normalized locally`（原 `BV identifier without episode` 场景被有意改写为单 P 预查后 `p=1` 与多 P 待选择两个场景）、`Unsupported or ambiguous inputs are rejected`、`Task scaffold performs no external work`、`Task list displays the parsed video title`、`Task detail shows task name and metadata card`；无删除、无改名。
  - `.viberigor/specs/bili23-download/spec.md`：结果「合并」。修改需求 2 条：`Link stage persists metadata or fails without partial writes`、`Short stage worker jobs time out with a stable error code`；无新增、删除、改名。
  - `.viberigor/specs/subtitle-evidence-package/spec.md`：结果「合并」。新增需求 1 条：`Task package and prompt preserve parent video title`；无修改、删除、改名。
  - `.viberigor/specs/task-title-and-worker-timeout/spec.md`：结果「合并」。修改需求 2 条：`Task list displays video title when available`、`Stage worker jobs are bounded against hangs and fork failures`；无新增、删除、改名。
  - `.viberigor/specs/browser-workspace/spec.md`：结果「合并」。修改需求 1 条：`Package prompts are composed locally and copied to the clipboard`；无新增、删除、改名。
  - 自检通过：5 份正式规格均无 `## ADDED/MODIFIED/REMOVED/RENAMED Requirements` 标题、无同名需求重复、每条需求有 SHALL/MUST 与场景；同步脚本重跑均为 `already-synced`。文档回写已完成：PRD 更新 MVP 范围、R1/R2、界面状态与核心流程，R1/R2 来源列追加 `bilibili-part-selection`；`architecture.md` 更新模块表、新建任务数据流、列表/详情父标题、源链接规范化、匿名 `view`/`probe-parts` 规则、`task.json`/`TaskSummary` 字段与合并规则、`source.json`、IPC/preload 契约、实体与兼容约束；`rules/project.md` 更新链接解析/预查、任务 IPC 白名单与任务包规则；`domain-model.md` 更新「目标分 P」并新增「待选择分 P」「视频标题」；`README.md` 更新任务管理、链接解析、提示词与稳定性说明。过时描述扫描（`rg` 覆盖 `.viberigor/artifacts`、`.viberigor/rules`、`.viberigor/specs`、`README.md`、`docs`）未残留「无 `p` 一律直接按第 1 P 创建 / 不联网直接创建 / 默认 `p=1`」等旧口径（`docs/方案-视频知识速览.md` 为立项输入且已表述为「用户确认要哪几集」，未改；`roadmap.md` 仅记录首版历史拆分）。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已同步 | 5 份正式规格（`local-task-workspace` 新增 1/修改 5、`bili23-download` 修改 2、`subtitle-evidence-package` 新增 1、`task-title-and-worker-timeout` 修改 2、`browser-workspace` 修改 1）；PRD/架构/规则/领域模型/README 已回写并扫描过时描述；提交见阶段 6 提交 |
| PR | 未做 | 未获用户当次明确同意推送或开 PR；改动以本地 `main` 提交保存 |
| 合并 | 未做 | 沿用现有 `main` 分支本地提交，无 PR 合并步骤；用户未要求推送、合并 |
| 发布 | 未做 | 未获用户当次明确同意发布；`npm run make` 仅作构建验证，产物未发布 |
| 发布后验证 | 未做 | 未发布 |

本任务记下的范围外问题：`I-003` 仍为待提交，留待用户决定提交/暂缓/放弃。
