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
| 2.2 | `npx vitest run tests/integration --testTimeout=30000`；`npm run typecheck` | 12 文件 191 passed / 3 skipped（194）；typecheck exit 0 | 新增 `task-orchestration.test.ts` 预查/选中创建/link 写入/包校验用例；实现先于测试更新落地（本轮补充测试时已无“先失败”观察，旧无 `p` 用例的期望已按新契约改写）。覆盖：无 `p` BV/完整 URL/短链单 P 自动 `?p=1` 且预查发生在建记录前、多 P 返回 `selection` 不落盘不启链、显式 `p` 不预查、根不可用 `ROOT_UNAVAILABLE` 且不发预查、`NETWORK_ERROR`/`LINK_PARSE_FAILED`/`WORKER_TIMEOUT`/崩溃不重试不落盘、18 种非法 `probe-parts` outcome → `LINK_PARSE_FAILED`、`createLocalTaskPart` 非短链本地创建/短链经 `probe-short-link(episodeSpecified:true)`/非法 episode→`INVALID_EPISODE`/已有任务 `created=false` 不改 `task.json`、link 写 `title`+`videoTitle` 失败不写、旧任务重试保留磁盘非空 `source.title` 只补 `videoTitle`、元数据刷新与重命名保留 `videoTitle`、`verifyPackageIntegrity` 接受缺失/字符串并拒绝非字符串。同步 6 个集成测试 runner 响应 `probe-parts` |

## 规格一致性

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|

## QA

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|

## 未覆盖的范围

## 交付

变更说明：

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | | |
| PR | | |
| 合并 | | |
| 发布 | | |
| 发布后验证 | | |
