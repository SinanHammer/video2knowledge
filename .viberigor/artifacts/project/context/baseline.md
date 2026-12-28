# 测试基线

记录日期：2026-12-28　基于提交：9f5e146　环境：Windows（win32 x64）、Node.js 22.23.3、npm 10.9.9、Git 2.46.2.windows.1；Electron 45.8.2、@electron-forge/cli 8.1.2、TypeScript 6.0.3、Vite 8.4.5、Vitest 5.1.2

## 检查结果

项目没有的检查写“不适用”，有但没能运行的写明原因。

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 构建 | `npm run make` | 通过：退出 0（离线，使用本机 Electron 缓存 `%LOCALAPPDATA%/electron/Cache/<hash>/electron-v45.8.2-win32-x64.zip`，输出 `[forge] using cached Electron zip: ...`） | `portable-package` 通过 `scripts/forge.mjs` 自动探测并设置 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR`；产物 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`；需串行执行。2026-12-28 阶段 7 复跑（`bilibili-style-layout`，基于 `eec68a2` 后的源码，HEAD `9f5e146`）通过，vite 构建与 zip 打包成功 |
| 类型检查 | `npm run typecheck` | 通过：退出 0 | `tsc --noEmit -p tsconfig.json`（2026-12-28 于 `eec68a2`/`9f5e146` 复跑） |
| Lint | `npm run lint` | 通过：退出 0 | `eslint .`（2026-12-28 于 `eec68a2`/`9f5e146` 复跑） |
| 单元测试 | `npm test -- --maxWorkers=1 --testTimeout=30000` | 通过：48 个文件全部通过，569 项通过、0 失败、3 跳过，退出 0 | 2026-12-28 复跑（`bilibili-style-layout` 阶段 5 审查修复后，基于 `eec68a2`）；较上次基线 564 新增 5 项：导航栏与登录入口切换（2 项）、登录展开回调、凭据检查失败入口状态、登录展开时隐藏/恢复原生浏览器视图；本次全量一次通过，无 flaky 复跑 |
| 集成测试 | `npm test -- --maxWorkers=1 --testTimeout=30000` | 通过：含于全量 569/569，退出 0 | 集成文件：settings-store、task-store、ipc-security、external-boundary、local-scaffold-flow、task-orchestration、subtitle-package-flow、result-validation-flow、task-recovery-flow、package-prompt-ipc、portable-package（默认跳过，`VIDEO2KNOWLEDGE_PACKAGING=1` 时 3 passed/1 skipped，约 100s）、task-management-flow |
| 端到端测试 | `npm test` 中的 `task-management-flow` / `renderer-*` DOM 测试；Electron 45 离屏页面截图；离线 `npm run make` | 通过：`task-management-flow` 3 项历史用例保留；`renderer-task-panel` 64 项、`renderer-login-panel` 9 项（含展开/收起与凭据失败）、`renderer-browser-panel` 24 项 DOM 断言；`bilibili-style-layout` 用 Electron 离屏 `BrowserWindow` 加载复用真实 `styles.css` 的静态页截取 `collapsed.png`/`expanded.png` 核对导航栏、卡片、品牌色、无投影与登录浮层 | 无真实桌面窗口自动化 GUI 工具；**未做真实完整桌面窗口手工验证**。`bilibili-style-layout` 未做真实桌面窗口逐项走查与独立无障碍扫描，见归档后的 `verification.md`；`task-management-metadata` 未做真实桌面窗口手工走查、未对真实 B 站接口联网验证（测试用桩/假响应），见 `.viberigor/changes/archive/2026-12-27-task-management-metadata/verification.md`；此前各变更人工验收清单仍待用户本地执行 |

追加检查（按项目风险）：

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 94278c4..9f5e146` | 通过（exit 0） | `bilibili-style-layout` 复核阶段 4–6 的提交（起点 `94278c4` 至阶段 6 `9f5e146`，含 `d20aebd`/`3eef756`/`345c15e`/`eec68a2`）；阶段 7 提交由本地 hook 检查；历史 `Initial commit` 已知不符合新格式 |
| 受管工程文件 | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过：13 个受管项全部 `ok`（`All managed files match the manifest.`） | 2026-12-27 阶段 7 复跑：`task-management-metadata` 任务 4.1（`6f7acec`）按规则更新 `.viberigor/rules/project.md` 与 `.viberigor/artifacts/project/architecture/architecture.md` 后，阶段 7 用 `manifest.mjs record` 重记两项哈希并验证通过（此前为既有 CHANGED） |
| 安全边界 | `tests/integration/ipc-security.test.ts`、`tests/unit/browser-policy.test.ts`、`tests/unit/browser-workspace.test.ts`、`tests/unit/window-security.test.ts`、`tests/integration/external-boundary.test.ts`、`tests/unit/bili-metadata-client.test.ts`、`tests/unit/bilibili-zones.test.ts`、`tests/unit/task-id.test.ts`、`tests/unit/task-lock.test.ts`、`tests/integration/task-recovery-flow.test.ts`、`tests/unit/app-resources.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`tests/integration/portable-package.test.ts`、`tests/integration/task-management-flow.test.ts` | 通过：含于全量 569/569 | 浏览器 IPC 仅窄通道 + settings/tasks 通道、拒绝远端 sender、非 HTTPS 导航拒绝脱敏、`window.open` 恒拒、权限与证书拒绝；新增 `tasks:delete`/`tasks:rename`/`tasks:refreshMetadata` 固定通道与 `isValidTaskId` origin/taskId 守卫，preload 不暴露通用 `invoke`，`ipc-security` 精确通道清单通过；B 站元数据匿名只读调用 `x/web-interface/view` 与 `x/tag/archive/tags`，源码与请求头断言无 `Cookie`；外部 CLI 仅判 `cookie.json` 存在性、诊断过滤凭据与本机路径；任务锁 `wx` 原子创建、`ownerPid` 存活校验、`corrupt` 二次读取、按完整快照释放；`tasks:cancelStage`/`tasks:deleteVideo` origin/taskId 守卫、`INVALID_TASK_ID` 带文案；恢复路径无进程/网络/Cookie/`eval` 守卫；`app-resources.ts` 仅导入 `node:fs/promises`/`node:path`/`../shared/evidence-contracts.js`，启动校验仅输出文件名；打包 zip 不含 `settings.json`/`cookie.json`/`.viberigor`/`node_modules`/`*.log`；`package-prompt-ipc` 未授权 sender 拒绝、剪贴板大小校验通过 |
| 性能 | `npm test -- result-processor`（含 1 MiB/5000 cue 计时）；提示词体积测量；`task-management-metadata` 搜索/筛选/元数据队列断言 | 结果校验 1.8ms（上次基线，验收线 <1s）；`task-package-skill-prompt` 提示词固定规范约 6k 字符，40 分钟 5000 cue 样例首块约 76k 字符，低于 1 MB 剪贴板上限；`task-management-metadata` 无独立性能验收线：搜索/筛选为本地过滤（测试断言不发 IPC/网络），后台元数据并发 1 FIFO，独立轮询 120 秒无进展自动停止 | 基准机 Intel Core i5-8365U（4 核 8 线程）/15.79 GB RAM / D 盘可用 59.58 GB；2026-12-28 单 worker 全量约 69.7s（Windows 波动，与 61–80s 同量级）；`bilibili-style-layout` 仅改 CSS/轻量 DOM 与浏览器可见性协调，无性能验收线 |

## 已知失败

以后的运行里再出现这些失败，属于历史遗留，不算新增。

| 用例或检查 | 现象 | 原因（已知的话） | 处理计划 |
|---|---|---|---|
| 无 | — | `npm run make` 离线失败已经由 `portable-package` 的本地 Electron 缓存路径解决（`scripts/forge.mjs`），不再属于已知失败 | 联网环境仍可走默认 Forge 下载；无缓存且离线时才会失败 |
| 并行写 `out/` 的打包/门控测试（环境噪音） | `EBUSY: resource busy or locked, unlink '...resources.pak'` 或 `CreateFromDirectory` 找不到文件 | 同一 `out/video2knowledge-win32-x64` 被两个进程同时改写 | 打包与 `VIDEO2KNOWLEDGE_PACKAGING=1` 门控测试串行执行，勿并行 vitest |
| `tests/unit/task-lock.test.ts` · `task lock` · `re-reads a corrupt lock once so a lock completed by a concurrent writer is not deleted (R2)` | `AssertionError: expected 'corrupt' to be 'occupied'`（并行全量运行时偶发；2026-12-27 `task-management-metadata` 阶段 5 两次 `--maxWorkers=1` 全量偶发同样失败） | 存量计时敏感用例：用例与 `src/main/task-lock.ts` 写锁之间只隔 2ms 延时，高并发下写入晚于 10ms 重读窗口；本任务未改动该测试与实现。累计观察到并行 3 次失败 / 5 次、单 worker 2 次偶发；单文件 14 项与后续全量复跑均通过（`6ca17d3`、`81b415c` 均全量通过） | 后续任务可改为可控门闩；本任务不修 |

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
