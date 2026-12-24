# 测试基线

记录日期：2026-12-24　基于提交：321ef7f　环境：Windows（win32 x64）、Node.js 22.23.3、npm 10.9.9、Git 2.46.2.windows.1；Electron 45.8.2、@electron-forge/cli 8.1.2、TypeScript 6.0.3、Vite 8.4.5、Vitest 5.1.2

## 检查结果

项目没有的检查写“不适用”，有但没能运行的写明原因。

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 构建 | `npm run make` | 离线环境失败：`SHASUMS256.txt` 下载 `fetch failed`（无外网） | `task-recovery` 阶段 5 复跑；已用本地 Electron 缓存 zip 经 `@electron/packager` 验证 asar 打包成功（未改仓库配置）；上次通过记录见 `result-validation` 基线 |
| 类型检查 | `npm run typecheck` | 通过：退出 0 | `tsc --noEmit -p tsconfig.json` |
| Lint | `npm run lint` | 通过：退出 0 | `eslint .` |
| 单元测试 | `npm test -- --maxWorkers=4` | 通过：28 个文件全部通过，337 项测试通过、0 失败、0 跳过，退出 0 | 2026-12-24 复跑（阶段 5 完成 / 阶段 7 归档）；`task-recovery` 新增 59（recovery-contracts 2、task-lock 13、task-recovery-flow 21、ipc-security 15、task-store 12、renderer-task-panel 28、window-security 等） |
| 集成测试 | `npm test -- --maxWorkers=4` | 通过：含于全量 337/337，退出 0 | 集成文件：settings-store、task-store、ipc-security、external-boundary、local-scaffold-flow、task-orchestration、subtitle-package-flow、result-validation-flow、task-recovery-flow |
| 端到端测试 | 后台 `npm start` + 进程观察；jsdom 端到端替代 | 通过：Electron 主窗口 `video2knowledge` 正常启动并退出；浏览器面板与任务面板由 jsdom 测试覆盖 | 无真实浏览器/自动化 GUI 工具；**未做真实浏览器验证**。真实界面、登录态保留/清除后失效、窗口 resize 贴合、U2/U3、CP3 下载验收清单 7 项、`subtitle-evidence-package` 人工验收清单 8 项、`result-validation` 真实网页人工粘贴清单 6 项、`task-recovery` 真机人工验收清单 5 项（取消下载、根目录失联、删除视频、崩溃重启、产物篡改）由用户人工验收 |

追加检查（按项目风险）：

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 1f98bed..HEAD` | 通过（exit 0） | `task-recovery` 阶段 5 复核全量提交；历史 `Initial commit` 已知不符合新格式 |
| 受管工程文件 | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过：全部受管文件 `ok` | 2026-12-24 复跑（阶段 5） |
| 安全边界 | `tests/integration/ipc-security.test.ts`、`tests/unit/browser-policy.test.ts`、`tests/unit/browser-workspace.test.ts`、`tests/unit/window-security.test.ts`、`tests/integration/external-boundary.test.ts`、`tests/unit/task-lock.test.ts`、`tests/integration/task-recovery-flow.test.ts` | 通过：含于全量 337/337 | 浏览器 IPC 仅窄通道 + settings/tasks 通道、拒绝远端 sender、非 HTTPS 导航拒绝脱敏、`window.open` 恒拒、权限与证书拒绝、无 Cookie API 读取；外部 CLI 仅判 `cookie.json` 存在性、诊断过滤凭据与本机路径；任务锁 `wx` 原子创建、`ownerPid` 存活校验、`corrupt` 二次读取、按完整快照释放；`tasks:cancelStage`/`tasks:deleteVideo` origin/taskId 守卫、`INVALID_TASK_ID` 带文案；恢复路径无进程/网络/Cookie/`eval` 守卫 |
| 性能 | `npm test -- result-processor`（含 1 MiB/5000 cue 计时） | 结果校验 1.8ms（上次基线，验收线 <1s）；本轮未重测 | 基准机 Intel Core i5-8365U（4 核 8 线程）/15.79 GB RAM / D 盘可用 59.58 GB |

## 已知失败

以后的运行里再出现这些失败，属于历史遗留，不算新增。

| 用例或检查 | 现象 | 原因（已知的话） | 处理计划 |
|---|---|---|---|
| `npm run make`（离线环境） | `SHASUMS256.txt` 下载 `fetch failed` | 本机无法访问 github.com，Forge 需下载校验文件；本地 Electron zip 缓存可用 | 联网后复跑；或由 `portable-package` 变更提供离线打包路径；不视为代码失败 |

## 覆盖缺口

- `src/main/window.ts` 的最小化后第二实例恢复并到前台的真实 OS 焦点未做自动化 GUI 验证，仅 mock 断言 `restore()`→`focus()`；留待用户人工复认。
- 真实 Electron 的 `will-navigate`/`did-fail-load` 事件参数形状、`session.fromPartition('persist:v1:<hostname>')` 真机 partition、`sendState` 无活动窗口分支仅由注入 mock 覆盖，真机行为待人工走查。
- 真实 GUI 的浏览器面板视觉样式、真实 DeepSeek/元宝登录态在重启后保留及清除后失效、窗口 resize 时远端视图贴合、U2/U3 重启详情未做自动化真实浏览器验证（无浏览器/截图工具）。
- `result-validation` 的真实网页人工粘贴 6 项（含内置浏览器打开 DeepSeek/元宝生成结果后粘贴）及真实 GUI 结果编辑区按钮、文本域、失败/成功展示未自动化，需用户本地按 `verification.md` 清单执行。
- `task-recovery` 真机人工验收清单 5 项（取消下载无残留 `bili23.exe`、根目录失联恢复态、删除视频后重新生成任务包、崩溃重启归一化、产物篡改 `ARTIFACTS_INVALID`）需用户本地执行，见 `.viberigor/changes/archive/2026-12-24-task-recovery/verification.md`。
- 后续 `portable-package` 交付均不在当前基线范围。
- 40 分钟/5000 句段字幕解析+任务包生成+校验实测 238ms（≤120 秒）；真实 `bili23` 字幕样本（人工/AI/无字幕）、浏览器人工上传/粘贴与证据版本回退 GUI 路径待用户按各变更人工验收清单执行。
- 任务根目录失联、任务锁占用、取消超时与启动归一化仅由注入 mock/临时目录集成测试覆盖，未在真实多进程 GUI 环境压力验证。
