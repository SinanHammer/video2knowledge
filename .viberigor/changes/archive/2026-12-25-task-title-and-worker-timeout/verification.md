# Verification

## QA

阶段 5 QA（本机 Windows 11 / Node 22.23.3 / npm 10.9.9 / Electron 45.8.2）：

- 现场诊断：任务 `20261225T053421-BV1pGCHzdErG-p1` 的 `environment` 阶段 `running`（attempt 2，startedAt `06:31:39.214Z`，超过 11 分钟），`task.lock` `ownerPid 20912` 存活，进程树无 `bili23.exe` / `video2knowledge-stage-worker` 子进程；真机 `bili23 --version` 3.17s、`bili23 --no-color config path` 3.00s；本机 `C:\Users\ThinkPad\AppData\Local\Bili23-Downloader\Bili23-Downloader\` 缺 `config.json` 与 `cookie.json`；`bili23 --no-color parse <canonicalUrl> --json` 退出 4、stderr 末尾 `TypeError: unsupported operand type(s) for +: 'NoneType' and 'NoneType'`（WBI key 为 null）。
- 修复后行为：环境检查在两次 `bili23` 调用后即因 `config.json` 缺失返回 `CONFIG_ERROR` + `bili23 --no-color login qr` 指引（约 6s，而非永久 `running`）；短阶段 worker 挂起 60s 后返回 `WORKER_TIMEOUT` 并释放 `task.lock`；任务列表在 `link` 成功后下一轮轮询（1s）显示视频标题。
- 未做真实 GUI 验证（无自动化浏览器/GUI 工具）；标题展示与登录指引由 jsdom 渲染测试与真机命令输出分别覆盖，实际窗口像素仍待用户人工确认。

### 无障碍

任务项按钮保留完整标题的原生 `title` 提示，单行省略避免窄侧栏竖排；未新增需要键盘/读屏专门适配的交互控件。

## 任务验证

| 任务 | 测试先行（失败证据） | 实现后验证 |
|---|---|---|
| 1.1 任务列表标题展示、截断与轮询刷新 | 新增用例 `shows video title in the task list and refreshes it after link succeeds` 与 `shows an exact short title with full tooltip`；初版因假定时器未启动轮询而失败（`expected false to be true`） | `src/renderer/task-panel.ts` 补 `TaskSummary.title/episodeNumber`、`taskLabel`（60 码点截断 + 省略号 + `button.title` 完整标题）、轮询时 `refreshList()`；`src/renderer/styles.css` 单行省略；`npx vitest run tests/unit/renderer-task-panel.test.ts` 32/32 通过；`npm run typecheck` 退 0 |
| 2.1 抽取 `createStageJobRunner` 并加入超时/fork 兜底 | 新增 `tests/unit/stage-job-runner.test.ts` 11 个用例覆盖 fork 抛错、postMessage 抛错、短阶段超时、`probe-short-link` 超时、material 不超时、正常事件、退出宽限期、取消与非法超时覆盖 | `src/main/stage-job-runner.ts` + `src/main/index.ts` 调用替换；`src/shared/download-contracts.ts` 新增 `WORKER_TIMEOUT`；`npx vitest run tests/unit/stage-job-runner.test.ts` 11/11 通过；`npm run typecheck` 退 0 |
| 2.2 环境探测 config 存在性与登录指引 | `tests/unit/bili23-client.test.ts` 新增 `fails with CONFIG_ERROR and login guidance when config.json is missing`；`tests/unit/download-contracts.test.ts` 新增 `WORKER_TIMEOUT` 与 `CONFIG_ERROR.retryAction` 断言 | `src/external/bili23-client.ts` `probeEnvironment` 增加 `fileExists(configPath)`；`npx vitest run tests/unit/bili23-client.test.ts tests/unit/download-contracts.test.ts --testTimeout=20000` 34/34 通过；`npm run lint`、`npm run typecheck` 退 0 |
| 3.1 全量检查、规格同步与归档 | 并行高负载下 2 个集成用例触发 20s 超时（环境负载，非断言失败） | 串行重跑 `npx vitest run tests/integration/result-validation-flow.test.ts tests/integration/task-orchestration.test.ts --maxWorkers=1 --testTimeout=30000` 36/36 通过；`npm run lint`、`npm run typecheck` 退 0；`npm run make` 退 0；`& "D:\Git\bin\sh.exe" tools/check-commit-msg.sh --range 4655802..HEAD` 退 0；`node .agents/skills/vr-onboard/scripts/manifest.mjs verify` `All managed files match the manifest.` |

## 规格一致性

对照 `.viberigor/changes/task-title-and-worker-timeout/specs/` 三份规格变更与实现：

| 场景/需求 | 代码/测试落点 | 结论 |
|---|---|---|
| `local-task-workspace`: Task list displays the parsed video title（3 场景） | `src/renderer/task-panel.ts` `taskLabel`/`schedulePolling`/`renderTasks`；`tests/unit/renderer-task-panel.test.ts` 2 新增用例 | 一致 |
| `bili23-download`: Short stage worker jobs time out with a stable error code（3 场景） | `src/main/stage-job-runner.ts`、`src/main/index.ts`、`src/shared/download-contracts.ts`；`tests/unit/stage-job-runner.test.ts` 11 用例 | 一致 |
| `bili23-download`: Environment probe checks config and cookie existence with login guidance（2 场景） | `src/external/bili23-client.ts`、`src/shared/download-contracts.ts`；`tests/unit/bili23-client.test.ts`、`tests/unit/download-contracts.test.ts` | 一致 |
| `task-title-and-worker-timeout`: 汇总能力（3 需求 8 场景） | 上述实现与测试 | 一致 |

## 验证记录（阶段 5 六类）

- **静态检查**：`npm run lint` 退 0；`npm run typecheck` 退 0；提交信息检查 `tools/check-commit-msg.sh --range 4655802..HEAD` 退 0；技能清单 `manifest.mjs verify` 通过。
- **单元**：`tests/unit/renderer-task-panel.test.ts` 32/32、`tests/unit/stage-job-runner.test.ts` 11/11、`tests/unit/bili23-client.test.ts` + `tests/unit/download-contracts.test.ts` 34/34 通过。
- **集成**：`npm test -- --testTimeout=20000` 373 passed / 3 skipped，2 个集成用例因并行负载超时；串行重跑两文件 36/36 通过。
- **兼容性回归**：`task.json` `schemaVersion: 1` 不变；`tasks:list`/`tasks:create` 响应形状不变；`CONFIG_ERROR` 的 `needsUser:false` 不变；既有错误码与凭据信任边界不变。
- **端到端**：`npm run make` 退 0；真机 `bili23` 命令与缺 config/cookie 状态已核验；未做 GUI 窗口像素验证。
- **最终结果**：`npm test -- --maxWorkers=1 --testTimeout=30000` 32 文件 375 passed / 3 skipped（0 失败）；修复同步取消监听顺序后 `npx vitest run tests/unit/stage-job-runner.test.ts` 14/14 通过；`npm run lint`、`npm run typecheck` 退 0。后续把 `maxWorkers: 4`、`testTimeout: 30000` 固化进 `vitest.config.ts`，使 `npm test` 免参数并行（32 文件 378 passed / 3 skipped，多次运行 0 失败；39–120s 随机器负载波动）。
- **未解决**：`TaskSummary.currentStage` 表示「首个未成功阶段」而非「是否运行中」，因此任务列表的自动轮询仅在该任务被打开后由 `renderDetail` 启动；若启动应用时已有运行中任务且用户未打开它，列表标题不会自动刷新，直到用户打开任一任务或手动刷新。
- **性能与安全**：环境检查固定约 6s（两次 `bili23` 冷启动），短作业 60s 上界；`probeEnvironment` 只做 `fileExists` 存在性检查，不读取配置或 Cookie 内容；`CONFIG_ERROR.retryAction` 不含本机路径，符合 `sanitizeDiagnostic` 脱敏口径。

## 审查

| 审查者 | 范围 | 结论 | 处理 |
|---|---|---|---|
| 独立子 agent `ses_d540c164affe7vqfglwokxlU8L` | 阶段 2 `design.md` + `proposal.md` | MUST 7 项（含渲染器 `TaskSummary` 缺字段、`runJob` 不可单测、超时规则自相矛盾、错误码映射不清、`postMessage` 异常、超时与 50ms 宽限竞争、配置检查语义） | 已在阶段 2/3 文档中逐条修订并据此实现，见 `design.md` D1–D4 与规格变更 |
| 独立子 agent `ses_d53e25254ffeMddu8e627PNe6Y` | `4655802..HEAD`（全部实现提交） | 无 CRITICAL；WARNING 若干（同步取消时 listener 注册顺序、未打开任务的列表轮询、归档记录未回填） | 已核实并修复 listener 注册顺序（补 3 个回归用例，14/14 通过）；未打开任务的列表轮询因 `TaskSummary.currentStage` 不表示运行中而无法无副作用扩展，记入未解决；文档记录已回填 |
| 独立子 agent `ses_d53d5badcffeSfG4R1DkjpclVt` | `4655802..HEAD` 最终复核 | 无 CRITICAL，沿用上述结论 | 同上 |
