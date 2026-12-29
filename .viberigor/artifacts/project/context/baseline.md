# 测试基线

记录日期：2026-12-29　基于提交：cc3ee11（阶段 6 文档提交；业务代码与 `c93c46b` 一致）　环境：Windows（win32 x64）、Node.js 22.23.3、npm 10.9.9、Git 2.46.2.windows.1；Electron 45.8.2、@electron-forge/cli 8.1.2、TypeScript 6.0.3、Vite 8.4.5、Vitest 5.1.2

## 检查结果

项目没有的检查写“不适用”，有但没能运行的写明原因。

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 构建 | `npm run make` | 通过：退出 0（离线，使用本机 Electron 缓存 `%LOCALAPPDATA%/electron/Cache/<hash>/electron-v45.8.2-win32-x64.zip`，输出 `[forge] using cached Electron zip: ...`） | `portable-package` 通过 `scripts/forge.mjs` 自动探测并设置 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR`；产物 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.1.zip`；需串行执行。2026-12-29 `task-detail-part-batch` 阶段 7 于 `cc3ee11` 复跑通过（退出 0，vite 构建与 zip 打包成功）；此前 `c93c46b` 阶段 5 审查修复后亦通过 |
| 类型检查 | `npm run typecheck` | 通过：退出 0 | `tsc --noEmit -p tsconfig.json`（2026-12-29 `task-detail-part-batch` 阶段 7 于 `cc3ee11` 复跑通过；`c93c46b` 阶段 5 审查修复后亦通过） |
| Lint | `npm run lint` | 通过：退出 0 | `eslint .`（2026-12-29 `task-detail-part-batch` 阶段 7 于 `cc3ee11` 复跑通过；`c93c46b` 阶段 5 审查修复后亦通过） |
| 单元测试 | `npm test -- --maxWorkers=1 --testTimeout=30000` | 通过：50 个文件中 50 通过，812 项中 809 通过、3 跳过（共 812），0 失败，退出 0，86.28s | 2026-12-29 `task-detail-part-batch` 阶段 7 于 `cc3ee11` 复跑（首次全量 1 项已知 `task-lock` 偶发失败，定向复跑 14 通过后第二次全量通过）；3 跳过为 `portable-package` 默认跳过项。较上次基线 737（734 通过+3 跳过）新增 75 项，覆盖 `task-detail-part-batch`（`bilibili-view-parts` 共用解析、`fetch-metadata` `pages` 缓存/失败保留、刷新合并顺序、`tasks:createParts` 参数/origin/逐项摘要、`TaskStore.createTask` 串行与写失败清理、`writeTask` 瞬态 rename 重试、详情分 P 列表/自动补取/单建/批量/部分失败/任务切换隔离、端到端 `task-detail-parts-flow`） |
| 集成测试 | `npm test -- --maxWorkers=1 --testTimeout=30000` | 含于全量 812 项（809 通过、3 跳过、0 失败）；定向阶段 5 各集成文件通过 | 集成文件：settings-store、task-store（含并发创建串行/写失败清理/瞬态 rename 重试）、ipc-security（固定通道白名单含 `tasks:createParts`、preload 精确方法表含 `createParts`、远端 sender 拒绝）、external-boundary、local-scaffold-flow、task-orchestration、subtitle-package-flow、result-validation-flow、task-recovery-flow、package-prompt-ipc、task-detail-parts-flow（新增详情补取、单建/批量/复用/单项失败、单通道串行）、portable-package（默认跳过，`VIDEO2KNOWLEDGE_PACKAGING=1` 时 3 passed/1 skipped）、task-management-flow；既有分 P 预查/标题/任务包兼容用例保持通过 |
| 端到端测试 | `npm test` 中的 `task-management-flow` / `task-detail-parts-flow` / `renderer-*` DOM 测试；离线 `npm run make` | 通过：`task-detail-parts-flow`（元数据补取、单建/批量/复用/单项失败、单通道排队）、`renderer-task-panel`/`renderer-login-panel`/`renderer-browser-panel`（含详情分 P 列表/自动补取/批量选择/部分失败/任务切换隔离 DOM 断言）与既有流程保留；`task-detail-part-batch` 由 jsdom 渲染测试、任务编排/存储/IPC 集成测试与离线 `npm run make` 覆盖 | 无真实桌面窗口自动化 GUI 工具；**未做真实完整桌面窗口手工验证**。`task-detail-part-batch` 未在真实桌面窗口对真实 B 站多 P 视频做分 P 列表/打开/单建/批量与失败重试人工 QA，见 `.viberigor/changes/archive/2026-12-29-task-detail-part-batch/verification.md`；此前各变更人工验收清单仍待用户本地执行 |

追加检查（按项目风险）：

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 24c29c7..cc3ee11` | 通过（exit 0） | `task-detail-part-batch` 复核阶段 3 至阶段 6 的提交（`76e39eb`/`d78bb4c`/`17536db`/`075e00e`/`7c45c55`/`378d2c4`/`d9bf8f0`/`c93c46b`/`7556715`/`e2b0b02`/`cc3ee11`）；阶段 7 提交由本地 hook 检查；历史 `Initial commit` 已知不符合新格式 |
| 受管工程文件 | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过：13 个受管项全部 `ok`（`All managed files match the manifest.`） | 2026-12-29 `task-detail-part-batch` 阶段 6 更新 `.viberigor/rules/project.md` 与 `.viberigor/artifacts/project/architecture/architecture.md` 后重记两项哈希并验证 13/13 `ok`（归档后复核仍通过） |
| 安全边界 | `tests/integration/ipc-security.test.ts`、`tests/unit/browser-policy.test.ts`、`tests/unit/browser-workspace.test.ts`、`tests/unit/window-security.test.ts`、`tests/integration/external-boundary.test.ts`、`tests/unit/bili-metadata-client.test.ts`、`tests/unit/bilibili-zones.test.ts`、`tests/unit/task-id.test.ts`、`tests/unit/task-lock.test.ts`、`tests/integration/task-recovery-flow.test.ts`、`tests/unit/app-resources.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`tests/integration/portable-package.test.ts`、`tests/integration/task-management-flow.test.ts`、`tests/integration/task-detail-parts-flow.test.ts`、`tests/unit/bili-material-client.test.ts`、`tests/unit/bili-link-client.test.ts`、`tests/unit/stage-worker.test.ts` | 含于全量；本变更安全边界用例全部通过 | 浏览器 IPC 仅窄通道 + settings/tasks 通道、拒绝远端 sender、非 HTTPS 导航拒绝脱敏、`window.open` 恒拒、权限与证书拒绝；B 站元数据匿名只读无 Cookie（`pages` 共用解析只硬校验 `bvid`/`pages`、忽略 `ugc_season`）；外部 CLI 仅判 `cookie.json` 存在性、诊断过滤凭据与本机路径；`bili-link-subtitle-mismatch` 字幕请求 WBI 签名、`data.cid`/`data.bvid` 与时长校验、Cookie 仅发 `api.bilibili.com`；`bili-link-view-parse` 匿名 `view` 与 `b23.tv` 重定向探测；`bilibili-part-selection` 新增 `probe-parts`/`inspectVideoParts`/`inspectShortLink` 固定匿名头无 Cookie、不落入 `SUBTITLE_UNREADABLE`，`tasks:createPart` 固定白名单/origin 校验/参数校验、preload 窄方法不暴露远程页面，仓库/临时目录对 4 个 Cookie 字段值扫描 2273 个文件 0 匹配；`task-detail-part-batch` 新增 `tasks:createParts` 固定白名单/origin 校验/BVID 与分 P 参数校验/逐项摘要、preload `createParts` 窄方法，`task-detail-parts-flow` 断言元数据请求不含 Cookie/`ugc_season`，`out/video2knowledge-win32-x64/resources/app.asar` 扫描 `secret-cookie` 0 匹配；任务锁 `wx` 原子创建、`ownerPid` 存活校验、`corrupt` 二次读取、按完整快照释放 |
| 性能 | `npm test -- result-processor`（含 1 MiB/5000 cue 计时）；提示词体积测量；`task-management-metadata` 搜索/筛选/元数据队列断言；详情分 P 批量与单通道排队断言 | 结果校验 1.8ms（上次基线，验收线 <1s）；`task-package-skill-prompt` 提示词固定规范约 6k 字符，40 分钟 5000 cue 样例首块约 76k 字符，低于 1 MB 剪贴板上限；2026-12-29 `task-detail-part-batch` 阶段 7 于 `cc3ee11` 单 worker 全量 86.28s（此前 89.87s 首次运行，Windows 负载波动 75–140s） | 基准机 Intel Core i5-8365U（4 核 8 线程）/15.79 GB RAM；`task-detail-part-batch` 分 P 批量仅按分 P 数量串行调用 `createTask` 并进入既有单通道队列，无并行下载/队列，无新增高开销操作或独立性能验收线；未引入性能回归 |

## 已知失败

以后的运行里再出现这些失败，属于历史遗留，不算新增。

| 用例或检查 | 现象 | 原因（已知的话） | 处理计划 |
|---|---|---|---|
| 无（构建离线失败已排除） | — | `npm run make` 离线失败已经由 `portable-package` 的本地 Electron 缓存路径解决（`scripts/forge.mjs`），不再属于已知失败 | 联网环境仍可走默认 Forge 下载；无缓存且离线时才会失败 |
| 并行写 `out/` 的打包/门控测试（环境噪音） | `EBUSY: resource busy or locked, unlink '...resources.pak'` 或 `CreateFromDirectory` 找不到文件 | 同一 `out/video2knowledge-win32-x64` 被两个进程同时改写 | 打包与 `VIDEO2KNOWLEDGE_PACKAGING=1` 门控测试串行执行，勿并行 vitest |
| `tests/unit/task-lock.test.ts` · `task lock` · `re-reads a corrupt lock once so a lock completed by a concurrent writer is not deleted (R2)` | `AssertionError: expected 'corrupt' to be 'occupied'`（并行或单 worker 全量运行时偶发；2026-12-27 `task-management-metadata` 阶段 5 两次全量偶发同样失败；2026-12-28 `bili-link-subtitle-mismatch` 阶段 5 全量 2 次均出现，阶段 7 单文件连续 5 次 4 次失败/1 次通过、全量 3 次均未出现；`bili-link-view-parse` 阶段 5/6 全量 2 次及单文件复跑 1 次均失败；`bilibili-part-selection` 阶段 5 最终全量与阶段 7 于 `894f1be` 全量均通过；2026-12-29 `package-prompt-inject` 阶段 5 审查修复前后全量各 1 次失败、单文件复跑 1 次失败，阶段 7 于 `31cb66c` 全量通过；`task-detail-part-batch` 阶段 5 全量曾出现 1 次、阶段 7 于 `cc3ee11` 首次全量出现 1 次，定向复跑 14 通过后第二次全量通过） | 存量计时敏感用例：用例与 `src/main/task-lock.ts` 写锁之间只隔 2ms 延时，高并发或负载下写入晚于 10ms 重读窗口；本任务未改动该测试与实现 | 后续任务改为可控门闩；本任务不修 |
| `tests/integration/task-management-flow.test.ts` · `task management flow` · `rejects delete while a stage runs, removes the directory after completion, and does not rebuild from in-flight or queued metadata writes` | `Error: waitFor timed out`（`tests/integration/task-management-flow.test.ts:398`，等待 `material` 变 `failed` 且 `task.lock` 释放超过 10s；2026-12-28 `bili-link-subtitle-mismatch` 阶段 7 全量 3 次运行中 1 次出现；`bilibili-part-selection` 阶段 7 全量通过） | 未查明；推断为全量 48 worker 负载下的固定轮询 `waitFor` 计时偶发，单文件定向重跑 3 次均通过；本任务未改动该流程实现与测试 | 后续任务把固定轮询等待改为可控事件闩；本任务不修 |
| `tests/integration/task-orchestration.test.ts` · `task orchestration` · `metadata refresh and backfill` · `queues metadata after link succeeds without blocking the material stage` | `Error: waitFor timed out`（`tests/integration/task-orchestration.test.ts`，2s `waitFor` 等待 `material` 成功超时；2026-12-28 `bili-link-subtitle-mismatch` 阶段 7 全量 3 次运行中 1 次出现，阶段 4 首次并行全量运行亦曾出现；`bilibili-part-selection` 阶段 4/5 单文件受负载并发运行时偶现 1 次，单测复跑与串行全量均通过，阶段 7 完整重新运行通过） | 未查明；推断为全量运行负载下 2s 固定轮询 `waitFor` 计时偶发，单用例定向重跑通过；本任务未改动该存量用例逻辑 | 后续任务把固定轮询等待改为可控事件闩；本任务不修 |

## 覆盖缺口

- `src/main/window.ts` 的最小化后第二实例恢复并到前台的真实 OS 焦点未做自动化 GUI 验证，仅 mock 断言 `restore()`→`focus()`；留待用户人工复认。
- 真实 Electron 的 `will-navigate`/`did-fail-load` 事件参数形状、`session.fromPartition('persist:v1:<hostname>')` 真机 partition、`sendState` 无活动窗口分支仅由注入 mock 覆盖，真机行为待人工走查。
- 真实 GUI 的浏览器面板视觉样式、真实 DeepSeek/元宝登录态在重启后保留及清除后失效、窗口 resize 时远端视图贴合、U2/U3 重启详情未做自动化真实浏览器验证（无浏览器/截图工具）。
- `result-validation` 的真实网页人工粘贴 6 项（含内置浏览器打开 DeepSeek/元宝生成结果后粘贴）及真实 GUI 结果编辑区按钮、文本域、失败/成功展示未自动化，需用户本地按 `verification.md` 清单执行。
- `task-recovery` 真机人工验收清单 5 项（取消下载无残留 `bili23.exe`、根目录失联恢复态、删除视频后重新生成任务包、崩溃重启归一化、产物篡改 `ARTIFACTS_INVALID`）需用户本地执行，见 `.viberigor/changes/archive/2026-12-24-task-recovery/verification.md`。
- `portable-package` 干净 Windows 人工验收清单 8 项（解压运行、窗口标题/图标、任务根目录选择、无 `bili23` 时指引与安装后重试、重启保留设置、日志告警核对）需用户本地执行，见 `.viberigor/changes/archive/2026-12-25-portable-package/verification.md`；窗口像素/图标外观未自动验证。
- 40 分钟/5000 句段字幕解析+任务包生成+校验实测 238ms（≤120 秒）；真实 `bili23` 字幕样本（人工/AI/无字幕）、浏览器人工上传/粘贴与证据版本回退 GUI 路径待用户按各变更人工验收清单执行。
- 任务根目录失联、任务锁占用、取消超时与启动归一化仅由注入 mock/临时目录集成测试覆盖，未在真实多进程 GUI 环境压力验证。
- `task-package-skill-prompt` 的真实浏览器粘贴新提示词生成效果、旧任务包（规则 `1.0.0`）点击「重新生成任务包」后的真实 GUI 流程未做人工验收，见 `.viberigor/changes/archive/2026-12-27-task-package-skill-prompt/verification.md`。
- `task-management-metadata` 未对真实 B 站公开接口做联网端到端验证（自动化测试使用桩/假响应，`tid_v2` 映射为内置 236 条快照），未做真实桌面窗口手工 QA、视觉与独立无障碍扫描；搜索/筛选/分组/信息卡/操作栏由 DOM 测试与跨层集成测试覆盖，见 `.viberigor/changes/archive/2026-12-27-task-management-metadata/verification.md`。
- `bilibili-style-layout` 用 Electron 45 离屏页面（复用真实 `styles.css`）截图核对导航栏/卡片/品牌色/无阴影/登录浮层展开，未做真实完整桌面窗口逐项交互走查；登录展开时隐藏/恢复原生 `WebContentsView` 由 DOM 测试与 `setBrowserVisible` 调用断言覆盖，未在真实 WebContentsView 上目视确认遮挡；未做独立无障碍扫描，品牌粉主按钮白字对比度约 2.4:1 为已记录取舍，见 `.viberigor/changes/archive/2026-12-28-bilibili-style-layout/verification.md`。
- `bili-link-subtitle-mismatch` 的真实登录态字幕获取与 `x/player/wbi/v2` 字幕字段形状未验证（当前环境 B 站风控返回 HTTP 412/`code=-412`，`nav` 与 `view` 真实形状已核对），真实桌面窗口未逐项走查；`data.subtitle.subtitles` 数组中的非对象元素会被过滤后当作无字幕轨的已知限制未修复，见 `.viberigor/changes/archive/2026-12-28-bili-link-subtitle-mismatch/verification.md`。
- `bili-link-view-parse` 的真实匿名 `view` 接口未观察到多 P `pages`（`BV1KSKwzJEEV`/`BV1QnPszSEq5` 当前 `pages` 长度均为 1 并带 `ugc_season`），多 P 分支仅由夹具单测覆盖；未做真实桌面窗口逐项走查与人工验收，用户现场目录 `C:\Users\ThinkPad\Desktop\20261228T082046-BV1E7wtzaEdq-p1` 当前在桌面不存在，未能做前后快照比对，见 `.viberigor/changes/archive/2026-12-28-bili-link-view-parse/verification.md`。
- `bilibili-part-selection` 的真实匿名 `view` 已核对多 P 分页（`BV1fE411q7Wz` 15 页、`BV1LpD3YsETa` 2 页）与 `inspectVideoParts` 逐项一致，但选中分 P 后的真实完整下载/字幕/任务包联网链路未执行；本环境无桌面 GUI 自动化工具，真实桌面窗口分 P 面板交互、键盘操作与父标题视觉走查未自动化，由 jsdom 渲染测试、IPC/编排集成测试与回退兼容夹具覆盖，待用户本地人工验收，见 `.viberigor/changes/archive/2026-12-28-bilibili-part-selection/verification.md`。
- `package-prompt-inject` 未在真实桌面应用中对真实站点（DeepSeek/元宝或自定义 HTTPS 站点）输入框做人工注入/重新注入 QA，未验证真实站点粘贴拦截与长文本长度限制；主进程按设计不操作 DOM，无法检测网页输入框是否真正聚焦。由 jsdom 渲染测试、真实 `BrowserWorkspace` 单测（fake `webContents` 编辑命令顺序与剪贴板时机）与 IPC 集成测试覆盖，人工复核步骤见 `.viberigor/changes/archive/2026-12-29-package-prompt-inject/verification.md`。
- `task-detail-part-batch` 未在真实桌面窗口对真实 B 站多 P 视频做分 P 列表/自动补取失败重试/打开已有/单建/多选批量与单通道串行人工 QA，未做真实浏览器读屏与键盘专项扫描；由 jsdom 渲染测试、任务编排/存储/IPC 集成测试、端到端 `task-detail-parts-flow` 与离线打包覆盖，人工复核步骤见 `.viberigor/changes/archive/2026-12-29-task-detail-part-batch/verification.md`；`TaskStore.createTask` `EEXIST` 分支二次 `mkdir` 无 try/catch 为存量审查 #3，本变更未修；范围外问题 `I-003` 待用户决定。
