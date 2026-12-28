# 测试基线

记录日期：2026-12-28　基于提交：894f1be　环境：Windows（win32 x64）、Node.js 22.23.3、npm 10.9.9、Git 2.46.2.windows.1；Electron 45.8.2、@electron-forge/cli 8.1.2、TypeScript 6.0.3、Vite 8.4.5、Vitest 5.1.2

## 检查结果

项目没有的检查写“不适用”，有但没能运行的写明原因。

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 构建 | `npm run make` | 通过：退出 0（离线，使用本机 Electron 缓存 `%LOCALAPPDATA%/electron/Cache/<hash>/electron-v45.8.2-win32-x64.zip`，输出 `[forge] using cached Electron zip: ...`） | `portable-package` 通过 `scripts/forge.mjs` 自动探测并设置 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR`；产物 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`；需串行执行。2026-12-28 `bilibili-part-selection` 阶段 7（基于 `894f1be`）复跑通过，vite 构建与 zip 打包成功；此前 `bili-link-view-parse` 阶段 5/6、`bili-link-subtitle-mismatch` 阶段 7 亦通过 |
| 类型检查 | `npm run typecheck` | 通过：退出 0 | `tsc --noEmit -p tsconfig.json`（2026-12-28 `bilibili-part-selection` 阶段 7 于 `894f1be` 复跑；此前阶段 5 修复后亦通过） |
| Lint | `npm run lint` | 通过：退出 0 | `eslint .`（2026-12-28 `bilibili-part-selection` 阶段 7 于 `894f1be` 复跑；此前阶段 5 修复后亦通过） |
| 单元测试 | `npm test -- --maxWorkers=1 --testTimeout=30000` | 通过：49 个文件中 49 通过，706 项通过、3 跳过（共 709），退出 0，75.52s | 2026-12-28 `bilibili-part-selection` 阶段 7 于 `894f1be`（代码与阶段 5 最终验证一致）复跑；3 跳过为 `portable-package` 默认跳过项。较上次基线 622（618 通过+3 跳过+1 已知失败）新增 87 项，覆盖 `bilibili-part-selection`（分 P 预查 `bili-link-client`/`stage-worker`/`stage-job-runner`、共享 URL 分析、任务存储 `target`/`ensureTaskRootAvailable`/`videoTitle` 合并、编排预查/选中创建/link 标题、IPC `tasks:createPart` 与 preload、任务包 `videoTitle`/提示词兼容、renderer 分 P 面板与父标题展示）；已知 `task-lock` 本轮通过 |
| 集成测试 | `npm test -- --maxWorkers=1 --testTimeout=30000` | 含于全量 709 项（706 通过、3 跳过、0 失败）；定向阶段 5 各集成文件通过 | 集成文件：settings-store、task-store、ipc-security、external-boundary、local-scaffold-flow、task-orchestration、subtitle-package-flow、result-validation-flow、task-recovery-flow、package-prompt-ipc、portable-package（默认跳过，`VIDEO2KNOWLEDGE_PACKAGING=1` 时 3 passed/1 skipped）、task-management-flow；本变更新增无显式 `p` 预查/单 P 直建/多 P 待选不落盘、根不可用 `ROOT_UNAVAILABLE` 不发预查、17 种非法 `probe-parts` outcome 映射 `LINK_PARSE_FAILED`、短链选中经 `probe-short-link` 重验、`createLocalTaskPart` 非法 episode 完整错误、旧任务重试保留非空标题只补 `videoTitle`、`created=false` 不改 `task.json`、任务包旧包兼容等用例 |
| 端到端测试 | `npm test` 中的 `task-management-flow` / `renderer-*` DOM 测试；真实匿名 `view` 与真实 `b23.tv` 302 核对（不打印 Cookie）；离线 `npm run make` | 通过：真实匿名 `view` 对 `BV1fE411q7Wz`（15 `pages`）与 `BV1LpD3YsETa`（2 `pages`）的 `pages[]` 与 `inspectVideoParts` 解析逐项一致（`bilibili-part-selection` 阶段 5）；此前单 P 核对 `BV1E7wtzaEdq`/`BV1KSKwzJEEV`/`BV1QnPszSEq5` 与真实 `b23.tv` 302 保留；`renderer-task-panel`/`renderer-login-panel`/`renderer-browser-panel` DOM 断言与既有 `task-management-flow` 保留；回退兼容验证：当前代码生成的新/旧夹具在任务起点 `a1457e9` 旧代码验证 `verifyPackageIntegrity`/`loadPackagePrompt`/`TaskStore.listTasks`/`getTask`/`toTaskSummary` 通过，旧包提示词逐字不变 | 无真实桌面窗口自动化 GUI 工具；**未做真实完整桌面窗口手工验证**。`bilibili-part-selection` 未做真实 B 站视频选中分 P 后的完整下载/字幕/任务包联网端到端，见 `.viberigor/changes/archive/2026-12-28-bilibili-part-selection/verification.md`；此前各变更人工验收清单仍待用户本地执行 |

追加检查（按项目风险）：

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range a1457e9..894f1be` | 通过（exit 0） | `bilibili-part-selection` 复核阶段 3 至阶段 6 的提交（`8c078f1`/`ad8511c`/`68fb816`/`64fb43a`/`17a7ff2`/`d49063b`/`9166af9`/`7b9d9dd`/`f7413d7`/`b9abfe3`/`81a79f0`/`ebf24fc`/`5826bdb`/`dff8dbc`/`7eae7a9`/`894f1be`）；阶段 7 提交由本地 hook 检查；历史 `Initial commit` 已知不符合新格式 |
| 受管工程文件 | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过：13 个受管项全部 `ok`（`All managed files match the manifest.`） | 2026-12-28 `bilibili-part-selection` 阶段 6 更新 `.viberigor/rules/project.md` 与 `.viberigor/artifacts/project/architecture/architecture.md` 后重记两项哈希并验证 13/13 `ok`（阶段 7 归档后复核仍通过） |
| 安全边界 | `tests/integration/ipc-security.test.ts`、`tests/unit/browser-policy.test.ts`、`tests/unit/browser-workspace.test.ts`、`tests/unit/window-security.test.ts`、`tests/integration/external-boundary.test.ts`、`tests/unit/bili-metadata-client.test.ts`、`tests/unit/bilibili-zones.test.ts`、`tests/unit/task-id.test.ts`、`tests/unit/task-lock.test.ts`、`tests/integration/task-recovery-flow.test.ts`、`tests/unit/app-resources.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`tests/integration/portable-package.test.ts`、`tests/integration/task-management-flow.test.ts`、`tests/unit/bili-material-client.test.ts`、`tests/unit/bili-link-client.test.ts`、`tests/unit/stage-worker.test.ts` | 含于全量；本变更安全边界用例全部通过 | 浏览器 IPC 仅窄通道 + settings/tasks 通道、拒绝远端 sender、非 HTTPS 导航拒绝脱敏、`window.open` 恒拒、权限与证书拒绝；B 站元数据匿名只读无 Cookie；外部 CLI 仅判 `cookie.json` 存在性、诊断过滤凭据与本机路径；`bili-link-subtitle-mismatch` 字幕请求 WBI 签名、`data.cid`/`data.bvid` 与时长校验、Cookie 仅发 `api.bilibili.com`；`bili-link-view-parse` 匿名 `view` 与 `b23.tv` 重定向探测；`bilibili-part-selection` 新增 `probe-parts`/`inspectVideoParts`/`inspectShortLink` 固定匿名头无 Cookie、不落入 `SUBTITLE_UNREADABLE`，`tasks:createPart` 固定白名单/origin 校验/参数校验、preload 窄方法不暴露远程页面，仓库/临时目录对 4 个 Cookie 字段值扫描 2273 个文件 0 匹配；任务锁 `wx` 原子创建、`ownerPid` 存活校验、`corrupt` 二次读取、按完整快照释放 |
| 性能 | `npm test -- result-processor`（含 1 MiB/5000 cue 计时）；提示词体积测量；`task-management-metadata` 搜索/筛选/元数据队列断言 | 结果校验 1.8ms（上次基线，验收线 <1s）；`task-package-skill-prompt` 提示词固定规范约 6k 字符，40 分钟 5000 cue 样例首块约 76k 字符，低于 1 MB 剪贴板上限；2026-12-28 `bilibili-part-selection` 单 worker 全量运行 75.52s（阶段 5 同为 98.28s，Windows 负载波动 75–140s） | 基准机 Intel Core i5-8365U（4 核 8 线程）/15.79 GB RAM；`bilibili-part-selection` 无独立性能验收线，`probe-parts` 沿用 60 秒 worker 作业上限、短链 45 秒总 deadline 与单请求 15 秒超时，未引入性能回归 |

## 已知失败

以后的运行里再出现这些失败，属于历史遗留，不算新增。

| 用例或检查 | 现象 | 原因（已知的话） | 处理计划 |
|---|---|---|---|
| 无（构建离线失败已排除） | — | `npm run make` 离线失败已经由 `portable-package` 的本地 Electron 缓存路径解决（`scripts/forge.mjs`），不再属于已知失败 | 联网环境仍可走默认 Forge 下载；无缓存且离线时才会失败 |
| 并行写 `out/` 的打包/门控测试（环境噪音） | `EBUSY: resource busy or locked, unlink '...resources.pak'` 或 `CreateFromDirectory` 找不到文件 | 同一 `out/video2knowledge-win32-x64` 被两个进程同时改写 | 打包与 `VIDEO2KNOWLEDGE_PACKAGING=1` 门控测试串行执行，勿并行 vitest |
| `tests/unit/task-lock.test.ts` · `task lock` · `re-reads a corrupt lock once so a lock completed by a concurrent writer is not deleted (R2)` | `AssertionError: expected 'corrupt' to be 'occupied'`（并行或单 worker 全量运行时偶发；2026-12-27 `task-management-metadata` 阶段 5 两次全量偶发同样失败；2026-12-28 `bili-link-subtitle-mismatch` 阶段 5 全量 2 次均出现，阶段 7 单文件连续 5 次 4 次失败/1 次通过、全量 3 次均未出现；`bili-link-view-parse` 阶段 5/6 全量 2 次及单文件复跑 1 次均失败；`bilibili-part-selection` 阶段 5 最终全量与阶段 7 于 `894f1be` 全量均通过） | 存量计时敏感用例：用例与 `src/main/task-lock.ts` 写锁之间只隔 2ms 延时，高并发或负载下写入晚于 10ms 重读窗口；本任务未改动该测试与实现 | 后续任务改为可控门闩；本任务不修 |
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
