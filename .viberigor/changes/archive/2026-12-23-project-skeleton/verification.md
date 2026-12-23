# 验证记录：project-skeleton

任务起点提交：85e8df64b7285c016735eca2978407be23a895bb

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- tests/unit/toolchain.test.ts`、`npm run lint`、`npm run typecheck`、`npm run make`；后台 `npm start` 后检查 Electron 进程 | 通过：测试 4/4，Lint/typecheck 无输出退出 0，Forge 生成 `out/make` zip，Electron 进程数 4 | 初始 package 字段和源码文件缺失时 toolchain test 以断言失败；开发环境继承 `npm_config_user_agent=npm/undefined`，已用 `scripts/forge.mjs` 在调用 Forge 前修复。实现还补充了 Vite 三配置文件和 `package-lock.json`，原因见 `tasks.md` 1.1 |
| 1.2 | `npm test -- tests/unit/window-security.test.ts`、`npm test`、`npm run lint`、`npm run typecheck`、`npm run make`；后台 `npm start` 后检查 Electron 进程 | 通过：窗口安全与单实例 3 项测试、全量 7 项测试、Lint/typecheck/make 均成功，Electron 进程数 4 | 首次实现前 `window.ts` 只有空导出，测试因函数不存在断言失败；真实“第二实例获得焦点”行为由 mock 集成测试证明，GUI 前台焦点留待 CP1 人工确认 |
| 2.1 | `npm test -- tests/unit/canonical-url.test.ts`、`npm test`、`npm run lint`、`npm run typecheck` | 通过：canonical URL 16/16、全量 23/23、Lint/typecheck 无输出退出 0 | 空导出使 16 项测试先断言失败；覆盖 BV/三域名/大小写/p 参数及六类错误码 |
| 2.2 | `npm test -- tests/integration/settings-store.test.ts`、`npm test`、`npm run lint`、`npm run typecheck` | 通过：settings store 6/6、全量 29/29、Lint/typecheck 无输出退出 0 | 空导出先使 6 项测试断言失败；覆盖缺失/有效/非法路径/未知字段/损坏/未来版本，损坏和未来版本仅显式归档，不静默覆盖 |
| 2.3 | `npm test -- tests/integration/task-store.test.ts`、`npm test`、`npm run lint`、`npm run typecheck` | 通过：task store 5/5、全量 34/34、Lint/typecheck 无输出退出 0 | 空导出先使 5 项测试断言失败；覆盖七阶段 pending、canonical URL 去重、倒序列表、损坏/未来版本只跳过且不改文件 |
| 3.1 | `npm test -- tests/integration/external-boundary.test.ts`、`npm test`、`npm run lint`、`npm run typecheck` | 通过：外部边界 2/2、全量 36/36、Lint/typecheck 无输出退出 0 | 空导出使行为测试先断言失败；依赖边界测试覆盖 child_process、net、fetch、bili23 禁令；行为测试确认创建后仍全 pending |
| 3.2 | `npm test -- tests/integration/ipc-security.test.ts`、`npm test`、`npm run lint`、`npm run typecheck`、`npm run make` | 通过：IPC 安全 3/3、全量 39/39、Lint/typecheck/make 成功 | 空导出先使测试断言失败；确认仅 5 个 approved channel、remote sender 返回 `UNTRUSTED_SENDER`、preload factory 不暴露内部对象；真实 renderer 注入由任务 3.3 验证 |
| 3.3 | `npm test -- tests/unit/renderer-task-panel.test.ts`、`npm test`、`npm run lint`、`npm run typecheck`、`npm run make`、后台 `npm start` 检查 Electron 进程 | 通过：renderer 3/3、全量 42/42、Lint/typecheck/make 成功，Electron 进程数 4 | 空导出先使 3 项测试断言失败；自动化覆盖未选择目录、选择后创建任务、非法输入和错误显示。用户随后回复“继续”，确认目录选择、任务创建和重启可见的真实 GUI CP2 验收通过 |
| 4.1 | `npm test -- tests/integration/local-scaffold-flow.test.ts`、`npm test`、`npm run lint`、`npm run typecheck`、`npm run make`、后台 `npm start` 检查 Electron 进程 | 通过：完整本地链路 1/1、全量 43/43、Lint/typecheck/make 成功，Electron 进程数 4 | 将 `src/` 临时移出后测试因实现缺失失败，再恢复；覆盖 settings:get、取消选择、目录选择、创建、canonical 去重、倒序列表、损坏跳过和重启加载；GUI 行为由 CP2 用户确认 |
| 3.4 | `npm test -- tests/unit/renderer-task-panel.test.ts tests/integration/local-scaffold-flow.test.ts` | 通过：renderer 7/7（含详情/skipped/列表失败）、完整链路 1/1 | create 返回 TaskSummary；详情七阶段、skipped 提示、加载失败界面已实现 |
| 3.5 | `npm test -- tests/integration/settings-store.test.ts tests/integration/ipc-security.test.ts tests/unit/renderer-task-panel.test.ts` | 通过：settings 8/8、IPC 7/7、renderer 7/7 | `root-unavailable`、`repairCorrupt`、`archiveFutureVersion` 通道与界面动作均有测试；根节点非对象的损坏文件也可修复 |
| 3.6 | `npm test -- tests/unit/protocol.test.ts tests/unit/window-security.test.ts`、`npm run make`、双实例启动进程观察 | 通过：protocol 1/1、window 4/4、make 成功 | `app://video2knowledge` 协议拒绝 `..` 与错误 host；单实例锁用 `app.exit(0)`，实测第二实例启动后进程数不变（4→4），关闭后 0 |
| 3.7 | `npm test -- tests/unit/canonical-url.test.ts tests/integration/ipc-security.test.ts tests/integration/task-store.test.ts` | 通过：canonical 18/18、IPC 7/7、task store 6/6 | `http://`、小写 `bv`、taskId 穿越、ROOT_UNAVAILABLE 均有拒绝测试；临时文件改用 UUID |
| 3.8 | `npm test -- tests/unit/toolchain.test.ts`、`npm run lint`、`npm run typecheck` | 通过：toolchain 3/3、Lint/typecheck 退出 0 | create 接入 `createLocalTask`；`engines.node >=22 <25`；删除未使用的 `tsconfig.node.json` |
| 界面样式（L1 返修） | `npm run lint`、`npm run typecheck`、`npm test`、`npm run make`、后台 `npm start` 进程观察 | 通过：全量 59/59、Lint/typecheck/make 成功，Electron 进程数 4 | 用户反馈裸 HTML 样式差；新增 `src/renderer/styles.css`（CSS 变量、卡片、主/次按钮、阶段状态标签），设置/任务面板补 class，DOM testid 与交互不变；无设计稿，采用中性桌面工具外观，未做真实 GUI 视觉走查，待用户复认 |
| 用户验收返修 | 先跑 `npm test -- tests/unit/window-security.test.ts` 见新增用例失败；修复后 `npm test`、`npm run lint`、`npm run typecheck`、`npm run make`、重启应用实测 | 通过：59/59、Lint/typecheck/make 退出 0；修复后窗口显示“本地任务”界面（用户截图确认） | 用户日常验证发现开发模式窗口全白：`MAIN_WINDOW_VITE_DEV_SERVER_URL` 只有 origin，而 Vite 根目录是项目根，`GET /` 返回 404 空响应（实测 Content-Length: 0），`/src/renderer/index.html` 才返回入口页；window.ts 开发分支补入口路径，打包分支与规格契约不变 |

## 规格一致性

检查时间：2026-12-23　轮次：第 1 轮
改动范围：`85e8df64b7285c016735eca2978407be23a895bb..b667886dfad800bef3af44993fb9654ced41da64`，共 41 个文件
检查方式：按规格一致性检查逐条对照；独立子 agent 通读变更产物和全部改动源码/测试，主执行者复核后记录

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 11 | 8 | 3 | 0 | 0 |
| 需求（新增、修改） | 16 | 11 | 5 | 0 | 0 |
| 需求（删除） | 0 | — | — | 3 份规格均为 ADDED，无删除块 | — |
| 需求（改名） | 0 | — | — | 无改名块 | — |
| 场景 | 21 | 14 | 7 | 0 | 0 |
| 设计决定 | 9 | 5 | 2 | 1（greenfield 回退为计划性约定） | 1 |
| 规格外行为 | — | — | 2 | — | — |

### CRITICAL

- **C1** 需求“Task creation writes the initial seven-stage record”和任务详情场景的跨层契约不成立：`tasks:create` 返回完整 `TaskRecord`，renderer 按 `TaskSummary` 使用
  - 位置：`src/main/ipc.ts:72-83`、`src/renderer/task-panel.ts:1-13,42-65`、`tests/unit/renderer-task-panel.test.ts:76-97`
  - 归因：实现 → 阶段 4
  - 修法：让 `tasks:create` 返回与列表一致的 `TaskSummary`，或 renderer 读取 `task.source.bvid` 并从 stages 派生 currentStage；将 renderer 测试改用真实返回形状并断言列表项文本
  - 处理：已修复（任务 3.4）——`tasks:create` 经 shared `toTaskSummary` 返回 TaskSummary；renderer 与测试按摘要形状使用；第 2 轮复查确认解决

- **C2** 需求“Application enforces a single instance”场景“focuses existing instance”只调用 `focus()`，最小化窗口未恢复
  - 位置：`src/main/window.ts:60-62`
  - 归因：实现 → 阶段 4
  - 修法：在 `second-instance` 处理中先判断 `activeWindow.isMinimized()`，调用 `activeWindow.restore()` 后再 `focus()`；补 mock 断言
  - 处理：已修复（任务 3.6）——`window.ts` 先 `restore()` 再 `focus()`；补 mock 测试；另实测发现 `app.quit()` 在 ready 前被忽略导致第二实例残留，改为 `app.exit(0)` 并用双实例进程观察验证

- **C3** 需求“First run requires a valid task root”及“Corrupt settings are not silently replaced”“Future settings versions are distinguished”的显式恢复动作没有可达界面与 IPC 入口
  - 位置：`src/renderer/settings-panel.ts:21-44`、`src/main/ipc.ts:47-99`、`src/pipeline/settings-store.ts:249-294`
  - 归因：待用户裁决 → 阶段 2 或阶段 4。读法 A：规格承诺用户动作，设计窄 IPC 漏列恢复通道；应确认后新增 `settings:repairCorrupt`、`settings:archiveFutureVersion`。读法 B：窄 IPC 五通道为准，应删改规格场景
  - 修法：用户确认读法 A 后补两个受信任通道、preload 方法、面板动作和测试，并同步窄 IPC 契约；确认读法 B 后回阶段 2/3 收敛设计/规格
  - 处理：用户裁决读法 A；已新增 `settings:repairCorrupt`、`settings:archiveFutureVersion` 通道（任务 3.5），architecture.md/design.md 窄 IPC 契约同步为七通道；第 2 轮复查确认解决

- **C4** 需求“Invalid task records do not break other tasks”只满足存储隔离，未实现“unoperable”和升级提示界面
  - 位置：`src/renderer/task-panel.ts:71-74`、`tests/unit/renderer-task-panel.test.ts` 无 skipped UI 断言
  - 归因：实现 → 阶段 4
  - 修法：渲染 `skipped` 条目，按 `corrupt` / `future-version` 显示不可操作及升级提示；补 jsdom 测试
  - 处理：已修复（任务 3.4）——`skipped-task-list` 按原因渲染不可操作与升级提示；jsdom 测试覆盖；第 2 轮复查确认解决

- **C5** 需求“Task root is validated on save and startup”和 root-unavailable 状态只在 save 时校验，启动不校验；失联时仍可能显示可用任务界面
  - 位置：`src/pipeline/settings-store.ts:149-200`、`src/main/index.ts:14-20`、`src/renderer/app.ts:10-27`、`src/renderer/task-panel.ts:71-74`
  - 归因：实现 → 阶段 4
  - 修法：`settings:get` 或应用启动流程对已配置 `taskRootPath` 执行目录存在/可写检查，失败返回 `root_unavailable`；renderer 显示重选入口且不展示可创建表单；补集成和 renderer 测试
  - 处理：已修复（任务 3.5）——`load()` 启动即校验目录存在/可写，返回 `root-unavailable`；renderer 隐藏创建表单并提供重选入口；集成与 jsdom 测试覆盖；第 2 轮复查确认解决

- **C6** 设计决定“不信任 renderer 传入的 taskId，必须由任务存储重新解析”未实现，`tasks:get` 可用路径片段越出任务根
  - 位置：`src/main/ipc.ts:90-98`、`src/pipeline/task-store.ts:270-279`
  - 归因：实现 → 阶段 4；建议安全专项复核
  - 修法：只接受任务存储已列出的合法 id，拒绝绝对路径及含 `/`、`\`、`..` 的值；非法时返回 `INVALID_TASK_ID`；补目录穿越测试
  - 处理：已修复（任务 3.7）——taskId 先过格式正则再经 `listTasks` 白名单校验；目录穿越测试通过；第 2 轮复查确认解决

### WARNING

- **W1** proposal 与“Restart shows created task”场景要求任务详情最小状态，但 renderer 未调用 `tasks:get`
  - 位置：`src/renderer/task-panel.ts:42-50`，搜索 `src/renderer/` 无 `getTask` 调用
  - 归因：实现 → 阶段 4
  - 修法：点击列表项调用 `getTask`，显示七个 stage 的名称与状态；补测试
  - 处理：已修复（任务 3.4）——点击列表项调 `getTask` 渲染七阶段；jsdom 测试覆盖；第 2 轮复查确认解决

- **W2** 设计决定“打包后使用 `app://video2knowledge` 特权协议”未实现，当前使用 `file://`
  - 位置：`src/main/index.ts:22-24`、`src/main/window.ts:35-45`
  - 归因：实现 → 阶段 4；若保留 `file://` 则属设计偏离，需回阶段 2 修订
  - 修法：按设计注册受限 `app://` 协议和 handler，或经用户确认改用 `file://` 并同步架构/设计；无论哪种都要让 allowed origin 与测试一致
  - 处理：已修复（任务 3.6）——实现 `app://video2knowledge` 特权协议（ready 前注册、host/路径边界校验、拒绝 `..` 与绝对路径）；allowed origin 与测试一致；第 2 轮复查确认解决

- **W3** `http://` 视频 URL 被接受并规范为 `https://`，与设计的 HTTPS 限制不一致
  - 位置：`src/pipeline/canonical-url.ts:52-68`
  - 归因：实现 → 阶段 4
  - 修法：要求 `url.protocol === 'https:'`，补 `http://` 拒绝测试
  - 处理：已修复（任务 3.7）——强制 `https:`；`http://` 拒绝测试通过；第 2 轮复查确认解决

- **W4** canonical URL 路径正则使用 `i`，可能同时生成 `BV…` 与 `bv…` 两个 dedupe key
  - 位置：`src/pipeline/canonical-url.ts:13,70`
  - 归因：实现 → 阶段 4
  - 修法：明确仅接受大小写敏感 BV 前缀，或统一规范化 BVID；补测试
  - 处理：已修复（任务 3.7）——BV 前缀大小写敏感，小写 `bv` 返回错误；测试覆盖；第 2 轮复查确认解决

- **W5** `task-orchestration-seed.ts` 未接入生产写任务路径，且 `createTaskOrchestrationSeed` 无调用方
  - 位置：`src/main/ipc.ts:72-83,101-103`、`src/main/task-orchestration-seed.ts`
  - 归因：实现 → 阶段 4
  - 修法：让 create 调用编排 seed，或移除无调用导出；测试应证明生产路径也经过本地编排
  - 处理：已修复（任务 3.8）——`tasks:create` 经 `createLocalTask`，移除死导出；第 2 轮复查确认解决

- **W6** 目录不可写、`listTasks` reject 和 restart 打开详情的失败路径缺测试
  - 位置：`tests/integration/task-store.test.ts`、`tests/unit/renderer-task-panel.test.ts`
  - 归因：实现 → 阶段 4
  - 修法：注入失败 mkdir/权限目录和 reject `listTasks`，断言稳定错误与可恢复 UI；补详情交互测试
  - 处理：已修复（任务 3.7/3.4）——`ROOT_UNAVAILABLE` 错误码、`listTasks` reject 显示、详情交互均有测试；第 2 轮复查确认解决

- **W7** tasks.md 与 verification.md 曾把部分真实 GUI 观察记为已通过，但第二实例前台焦点和任务详情打开并未完整实测
  - 位置：`tasks.md:28-34`、`verification.md:14-19`
  - 归因：实现/验证记录 → 阶段 4/5
  - 修法：修复后重新记录 CP1/CP2 手工证据；若无法由本会话实测，必须标待用户验证而不是通过
  - 处理：部分解决——第二实例退出已实测（进程数 4→4）；最小化后前台焦点、重启打开详情仍待用户 GUI 观察，已在下方 QA/未核实标注为待人工

### SUGGESTION

- **S1** 设置和任务首次写入测试应断言 `schemaVersion: 1`、默认两站具体 URL、attempt 0 和 null paths
- **S2** 统一 settings/task 原子写临时文件后缀为 UUID，避免同毫秒碰撞
- **S3** 空 `taskRootPath` 不应表现为已配置；建议 `settings:get` 返回 `missing`
- **S4** 统一错误码为大写稳定值，不把 `missing`/`corrupt` 小写状态直接当创建错误码
- **S5** `package.json` 应增加 `engines`；`tsconfig.node.json` 需要被使用或删除
- **S6** 本地 `WebContentsView` bounds 应随窗口 resize 更新
- **S7** 修订 design.md 中“只取第一个 p”和“多个 p 报错”的矛盾措辞

处理状态（第 2 轮复查）：S2 已修（UUID 临时名，任务 3.7）；S3 已修（空 root 归一为 missing）；S4 已修（统一大写错误码）；S5 已修（engines + 删除 tsconfig.node.json，任务 3.8）。S1、S6、S7 未修，不阻塞交付；S6 与 N3 同源，留待 `browser-workspace` 变更。

### 未核实

- **U1** 人工关闭应用后无本变更创建的业务进程：已在修复轮实测——后台 `npm start` 后 `Get-Process electron` 计数 4，`Stop-Process` 后计数 0，无遗留子进程；待用户日常使用复认。
- **U2** 第二实例真实前台焦点：mock 测试证明 restore→focus 调用顺序，双实例启动证明第二实例退出；OS 前台焦点行为待用户观察。
- **U3** CP2“重启后可打开七阶段详情”：详情入口和渲染已有 jsdom 与集成测试；真实 GUI 点击待用户验证。

### 第 2 轮复查（2026-12-23）

交回独立子 agent 只读复查：CRITICAL 6/6 解决，WARNING 7 项中 6 项解决（W7 剩人工证据），0 个新 CRITICAL；发现 2 个新 WARNING 和 3 个 SUGGESTION：

- **N1**（WARNING）`repairCorruptSettings` 把"JSON 可解析但根节点非对象"误判为无需修复，与 `load()` 的 corrupt 判定不一致 → 已修复：`valid && isRecord` 才视为无需修复；补"根节点为数组可修复"测试（settings-store.test.ts）。
- **N2**（WARNING）`createTask`/`getTask` 的 Promise 无 `.catch`，handler reject 时界面无提示 → 已修复：两处补 `.catch` 显示"创建任务失败/打开任务失败"；补 jsdom 测试。
- **N3**（SUGGESTION）视图 bounds 固定 1280×800 不随 resize → 与 S6 同源，不阻塞，留待 `browser-workspace`。
- **N4**（SUGGESTION）`toTaskSummary` 在 ipc.ts 与 task-store.ts 重复 → 已修复：提升到 `src/shared/task-schema.ts` 单一实现。
- **N5**（SUGGESTION）`/Video/` 大写路径段被接受，design 只承诺 `/video/` → 行为已由测试固化，不阻塞；如需收紧在后续变更处理。

### 结论

第 1 轮发现 6 个 CRITICAL，全部已在阶段 4 返修解决（任务 3.4–3.8）；第 2 轮独立复查 0 个新 CRITICAL，2 个新 WARNING（N1/N2）已当场修复并补测试。剩余待人工项：U2 前台焦点、U3 真实 GUI 详情、S6/N3 视图自适应。修复后全量验证：`npm test` 57/57、`npm run lint`、`npm run typecheck`、`npm run make` 全部通过，Electron 启动与关闭进程检查通过。

2026-12-23 19:26 用户日常验证返修轮：开发模式空白窗口缺陷已修复（`src/main/window.ts` 开发分支加载 `/src/renderer/index.html`），新增 2 个 loadURL 回归用例；`npm test` 59/59、`npm run lint`、`npm run typecheck`、`npm run make` 均退出 0；真实 GUI 显示“本地任务”界面由用户截图确认。

## 回归验证

失败项逐个对照测试基线，标明是新增还是历史遗留。新项目测试基线在首个变更交付后建立；此前没有已记录的基线失败。

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`、`npm run typecheck` | 通过（2026-12-23 复跑，均退出 0） | 无 | 无 |
| 单元 | `npm test` | 通过：10 文件 57/57 | 无 | 无 |
| 集成 | `npm test` | 通过（同上，集成用例含于全量） | 无 | 无 |
| 兼容性回归 | `npm test`、`npm run make` | 通过：make 生成 `out/make` zip | 无 | 无 |
| 端到端 | 后台 `npm start` 进程观察 + 双实例观察 | 通过：启动后 Electron 进程 4、第二实例启动后仍 4（锁生效）、`Stop-Process` 后 0 | 无 | 无 |
| 性能与安全 | 外部边界测试、IPC 安全测试、protocol traversal 测试、taskId 穿越测试 | 通过（含于全量 57） | 无 | 无 |
| 提交信息 | `sh tools/check-commit-msg.sh --range 85e8df64..HEAD` | 通过（exit 0）；`git diff --check` 无问题；凭据扫描仅命中 npm 依赖名（`ansi-tokenize`），非密钥 | 无 | 历史 `Initial commit` 已知不符合新格式 |

没有运行的类别写明原因。

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| CR-1 `tasks:create` 返回 `TaskRecord` 而 renderer 按 `TaskSummary` 使用，新建列表项为 undefined | 独立子 agent 代码审查 `src/main/ipc.ts:72-83`、`src/renderer/task-panel.ts:1-13` | 归入 C1，修复后复查 |
| CR-2 损坏/未来版本设置没有可达 IPC/界面恢复路径 | 独立子 agent 代码审查 `src/renderer/settings-panel.ts:22-43`、`src/main/ipc.ts:47-99` | 归入 C3，待用户裁决 |
| CR-3 skipped 任务无 UI 展示 | 独立子 agent 代码审查 `src/renderer/task-panel.ts:71-74` | 归入 C4 |
| CR-4 启动根目录不校验，root-unavailable 状态缺失 | 独立子 agent 代码审查 `src/pipeline/settings-store.ts:149-200`、`src/main/index.ts:14-20` | 归入 C5 |
| WA-5 `tasks:get` taskId 未重新解析，存在目录穿越面 | 独立子 agent 代码审查 `src/main/ipc.ts:90-98`、`src/pipeline/task-store.ts:270-279` | 归入 C6，修复后做安全专项复查 |
| WA-6 打包 origin 使用 `file://`，设计约定 `app://video2knowledge` | 独立子 agent 代码审查 `src/main/index.ts:22-24`、`src/main/window.ts:32-46` | 归入 W2，需确认保留或实现协议 |
| WA-7 `http://` URL 被接受 | 独立子 agent 代码审查 `src/pipeline/canonical-url.ts:52-68` | 归入 W3 |
| WA-8 BV 路径正则忽略大小写，可能产生不同 dedupe key | 独立子 agent 代码审查 `src/pipeline/canonical-url.ts:13,70` | 归入 W4 |
| WA-9 task orchestration seed 未接入生产路径且有死导出 | 独立子 agent 代码审查 `src/main/ipc.ts:72-103` | 归入 W5 |
| WA-10 second-instance 仅 focus，最小化窗口不恢复 | 独立子 agent 代码审查 `src/main/window.ts:60-62` | 归入 C2 |
| SU-1 空 task root 被 normalize 为 ok | 独立子 agent 代码审查 `src/pipeline/settings-store.ts:55-81` | 归入 S3 |
| SU-2 task 原子写使用 Date.now，与 settings 的 UUID 不一致 | 独立子 agent 代码审查 `src/pipeline/task-store.ts:106` | 归入 S2 |
| SU-3 create 失败回传小写 settings status | 独立子 agent 代码审查 `src/main/ipc.ts:77-80` | 归入 S4 |
| SU-4 engines 未落地、tsconfig.node.json 无调用 | 独立子 agent 代码审查 `package.json`、`tsconfig.node.json` | 归入 S5 |
| SU-5 view bounds 不随窗口 resize | 独立子 agent 代码审查 `src/main/window.ts:23-28` | 归入 S6 |

第 1 轮独立代码审查结论：4 条 CRITICAL、8 条 WARNING、5 条 SUGGESTION。全部已复核并归入上方问题；修复后交回同一审查者复查。

第 2 轮复查结论：CR-1~CR-4、WA-5~WA-10、SU-1~SU-5 全部确认解决（SU-5/S6 与 N3 同源，转后续变更）；新发现 N1/N2 已当场修复并补测试，N3/N4/N5 处理见第 2 轮复查节。

## QA

待阶段 5 按验收路径实测。当前 Agent 没有真实浏览器工具；Electron 本地界面使用应用启动、窗口观察和集成测试代替，并将在本文件注明“未做真实浏览器验证”。

已执行的自动化/进程级 QA（2026-12-23）：
- 启动 → 进程数 4；第二实例启动 → 仍 4（单实例锁 `app.exit(0)` 生效）；强制关闭 → 进程数 0（U1 证据）。
- 未做真实浏览器验证；renderer 行为由 jsdom 测试（7/7）覆盖。
- 19:08 用户日常验证发现开发模式窗口全白；定位为 window.ts 开发分支只加载 dev server origin（`GET /` 404 空响应），修复为加载 `/src/renderer/index.html`；19:23 重启后用户截图确认“本地任务”界面正常显示，IPC（settings:get）在真实 GUI 打通。

待用户人工确认：第二实例把已有窗口带到前台（U2）；重启后点击任务可见七阶段详情（U3）。

## 验收条件

对应 `proposal.md` 的验收条件，逐条给出证据。

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| AC1 | `npm test` 57/57、`npm run lint`、`npm run typecheck` 退出 0；`npm start` Electron 进程 4（2026-12-23） | 通过 |
| AC2 | mock 测试 `focuses the primary window...`/`restores a minimized window...`；`quits without creating a window...` 断言 `app.exit(0)`；实测双实例进程 4→4 | 通过（前台焦点待用户复认，见 U2） |
| AC3 | renderer 测试 `hides the task form until a task root is configured`、取消/选择流程；settings-store 持久化与 root-unavailable 测试；local-scaffold-flow 重启加载 | 通过 |
| AC4 | canonical-url 测试 `normalizes a BV identifier...`；task-store 创建目录与 `task.json` 测试；local-scaffold-flow | 通过 |
| AC5 | canonical-url 测试 p 参数保留、query/fragment 移除、默认 p=1 | 通过 |
| AC6 | 空输入/非法输入错误测试（`INVALID_BVID` 等）；task-store `ROOT_UNAVAILABLE` 测试；不产生半成品目录 | 通过 |
| AC7 | task-store 去重测试 `created: false`；local-scaffold-flow 去重断言 | 通过 |
| AC8 | task-store 七阶段 pending 测试；schemaVersion 1 断言 | 通过 |
| AC9 | local-scaffold-flow 重启加载测试；关闭后进程数 0 观察（U1） | 通过 |
| AC10 | settings-store 损坏/未来版本只显式归档测试（含根节点非对象修复，N1）；task-store corrupt/future-version skip 测试；renderer skipped UI 测试 | 通过 |
| AC11 | window-security 安全默认值测试；protocol 拒绝错误 host/穿越；ipc-security 拒绝远端 sender；无 Cookie 读取代码 | 通过 |
| AC12 | `sh tools/check-commit-msg.sh --range 85e8df64..HEAD` exit 0；凭据扫描无真实密钥 | 通过 |

## 未覆盖的范围

尚未开始实现；浏览器工作区、`bili23` 下载、字幕处理、任务包生成、结果校验和正式 zip 交付不属于本变更。

## 交付

变更说明（面向使用者）：

- 新增 Windows 可运行的 Electron 桌面应用骨架，提供 `npm start`、`npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 命令。
- 应用启动使用单实例锁；第二个实例会唤起并聚焦已有窗口后退出。
- 首次启动需选择任务根目录；设置持久化在 Electron userData，包含 DeepSeek、元宝两个预设浏览器入口（本变更不加载页面）。
- 可输入 BV 号或完整 B 站视频 URL，本地规范化为 `https://www.bilibili.com/video/<BVID>?p=<N>`；同 URL 去重；创建 `<taskRootPath>/<taskId>/task.json`，七阶段初始为 `pending`。
- 界面显示任务根目录、新建任务、任务列表和任务详情；重启后从磁盘恢复。
- 设置或任务文件损坏/版本过高时不静默覆盖，界面提供显式恢复或升级提示。
- 本变更不调用 `bili23`、不读取 Cookie、不处理字幕、不生成任务包、不打开远端页面。

升级注意：首次使用需配置任务根目录；`settings.json`、`task.json` 当前为 `schemaVersion: 1`，后续变更如需改格式须按架构约定做兼容或迁移。暂无安装器/自动更新。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已同步 | `.viberigor/specs/desktop-app-shell/spec.md`、`.viberigor/specs/application-settings/spec.md`、`.viberigor/specs/local-task-workspace/spec.md` |
| PR | 未做（本地流程） | 未推送、未开 PR；推送需用户当次同意 |
| 合并 | 未做（本地流程） | 当前在 `main` 分支本地提交 |
| 发布 | 未计划 | 本变更仅工程骨架 |
| 发布后验证 | 不适用 | |

本任务记下的范围外问题：无（已知不阻塞建议 S1、S6/N3、S7、N5 留在后续变更处理）。
