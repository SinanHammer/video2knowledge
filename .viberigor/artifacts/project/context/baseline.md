# 测试基线

记录日期：2026-12-24　基于提交：8317801　环境：Windows（win32 x64）、Node.js 22.23.3、npm 10.9.9、Git 2.46.2.windows.1；Electron 45.8.2、@electron-forge/cli 8.1.2、TypeScript 6.0.3、Vite 8.4.5、Vitest 5.1.2

## 检查结果

项目没有的检查写“不适用”，有但没能运行的写明原因。

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 构建 | `npm run make` | 通过：退出 0，生成 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip` | 2026-12-24 复跑（含 `.vite/build/worker.cjs`）；未运行安装器/代码签名目标 |
| 类型检查 | `npm run typecheck` | 通过：退出 0 | `tsc --noEmit -p tsconfig.json` |
| Lint | `npm run lint` | 通过：退出 0 | `eslint .` |
| 单元测试 | `npm test -- --maxWorkers=4` | 通过：22 个文件全部通过，252 项测试通过、0 失败、0 跳过，退出 0 | 2026-12-24 复跑（`8317801`）；基线 134 全过，`bili23-link-download` 新增 77、`subtitle-evidence-package` 新增 41；新增/扩展：evidence-contracts、subtitle-processor、evidence-package、download-contracts、stage-worker、stage-worker-pipeline、task-orchestration、subtitle-package-flow、external-boundary、ipc-security、task-store、renderer-task-panel |
| 集成测试 | `npm test -- --maxWorkers=4` | 通过：含于全量 252/252，退出 0 | 7 个集成文件（settings-store、task-store、ipc-security、external-boundary、local-scaffold-flow、task-orchestration、subtitle-package-flow） |
| 端到端测试 | 后台 `npm start` + 进程观察；jsdom 端到端替代 | 通过：Electron 主窗口 `video2knowledge` 正常启动并退出；浏览器面板与任务面板由 jsdom 测试覆盖 | 2026-12-24 复跑（`8317801`）；无真实浏览器/自动化 GUI 工具；**未做真实浏览器验证**，真实界面、登录态保留/清除后失效、窗口 resize 贴合、U2/U3、CP3 下载验收清单 7 项与 `subtitle-evidence-package` 人工验收清单 8 项由用户人工验收 |

追加检查（按项目风险）：

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 963c788..HEAD` | 通过（exit 0） | 使用 Git for Windows 的 `bin\sh.exe`；历史 `Initial commit` 已知不符合新格式 |
| 受管工程文件 | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过：13 个受管文件全部 `ok` | 2026-12-24 复跑（`8317801`） |
| 安全边界 | `tests/integration/ipc-security.test.ts`、`tests/unit/browser-policy.test.ts`、`tests/unit/browser-workspace.test.ts`、`tests/unit/window-security.test.ts`、`tests/integration/external-boundary.test.ts` | 通过：含于全量 252/252 | 浏览器 IPC 仅 6 个窄通道 + settings/tasks 通道、拒绝远端 sender、非 HTTPS 导航拒绝脱敏、`window.open` 恒拒、权限与证书拒绝、无 Cookie API 读取；外部 CLI 仅判 `cookie.json` 存在性、诊断过滤凭据与本机路径；字幕/任务包模块无进程与 Cookie 访问，不可信 cue 文本单行转义 |

## 已知失败

以后的运行里再出现这些失败，属于历史遗留，不算新增。

| 用例或检查 | 现象 | 原因（已知的话） | 处理计划 |
|---|---|---|---|

无。

## 覆盖缺口

- `src/main/window.ts` 的最小化后第二实例恢复并到前台的真实 OS 焦点未做自动化 GUI 验证，仅 mock 断言 `restore()`→`focus()`；留待用户人工复认。
- 真实 Electron 的 `will-navigate`/`did-fail-load` 事件参数形状、`session.fromPartition('persist:v1:<hostname>')` 真机 partition、`sendState` 无活动窗口分支仅由注入 mock 覆盖，真机行为待人工走查。
- 真实 GUI 的浏览器面板视觉样式、真实 DeepSeek/元宝登录态在重启后保留及清除后失效、窗口 resize 时远端视图贴合、U2/U3 重启详情未做自动化真实浏览器验证（无浏览器/截图工具）。
- 后续 `result-validation`、`task-recovery`、`portable-package` 交付均不在本变更范围。
- 40 分钟/5000 句段字幕解析+任务包生成+校验实测 238ms（≤120 秒），基准机 Intel Core i5-8365U（4 核 8 线程）/ 15.79 GB RAM / D 盘可用 59.58 GB；真实 `bili23` 字幕样本（人工/AI/无字幕）、浏览器人工上传/粘贴与证据版本回退 GUI 路径待用户按 `subtitle-evidence-package` 人工验收清单 8 项执行。
