# 测试基线

记录日期：2026-12-24　基于提交：8535d37　环境：Windows（win32 x64）、Node.js 22.23.3、npm 10.9.9、Git 2.46.2.windows.1；Electron 45.8.2、@electron-forge/cli 8.1.2、TypeScript 6.0.3、Vite 8.4.5、Vitest 5.1.2

## 检查结果

项目没有的检查写“不适用”，有但没能运行的写明原因。

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 构建 | `npm run make` | 通过：退出 0，生成 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip` | 2026-12-24 复跑（含 `.vite/build/worker.cjs`）；未运行安装器/代码签名目标 |
| 类型检查 | `npm run typecheck` | 通过：退出 0 | `tsc --noEmit -p tsconfig.json` |
| Lint | `npm run lint` | 通过：退出 0 | `eslint .` |
| 单元测试 | `npm test` | 通过：17 个文件全部通过，211 项测试通过、0 失败、0 跳过，退出 0 | 2026-12-24 复跑（`8535d37`）；基线 134 全过，本变更新增 77；新增/扩展：download-contracts、bili23-client、stage-worker、task-orchestration、external-boundary、ipc-security、renderer-task-panel |
| 集成测试 | `npm test` | 通过：含于全量 211/211，退出 0 | 5 个集成文件（settings-store、task-store、ipc-security、external-boundary、local-scaffold-flow）+ task-orchestration 编排集成 |
| 端到端测试 | 后台 `npm start` + 进程观察；jsdom 端到端替代 | 通过：Electron 运行期进程 7，终止后 0；浏览器面板与任务面板由 jsdom 测试覆盖 | 2026-12-24 复跑；无真实浏览器/自动化 GUI 工具；**未做真实浏览器验证**，真实界面、登录态保留/清除后失效、窗口 resize 贴合、U2/U3 与 CP3 下载验收清单 7 项由用户人工验收 |

追加检查（按项目风险）：

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 6a68de5..HEAD` | 通过（exit 0） | 使用 Git for Windows 的 `bin\sh.exe`；历史 `Initial commit` 已知不符合新格式 |
| 受管工程文件 | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过：13 个受管文件全部 `ok` | 2026-12-24 复跑 |
| 安全边界 | `tests/integration/ipc-security.test.ts`、`tests/unit/browser-policy.test.ts`、`tests/unit/browser-workspace.test.ts`、`tests/unit/window-security.test.ts`、`tests/integration/external-boundary.test.ts` | 通过：含于全量 211/211 | 浏览器 IPC 仅 6 个窄通道 + settings/tasks 通道、拒绝远端 sender、非 HTTPS 导航拒绝脱敏、`window.open` 恒拒、权限与证书拒绝、无 Cookie API 读取；外部 CLI 仅判 `cookie.json` 存在性、诊断过滤凭据与本机路径 |

## 已知失败

以后的运行里再出现这些失败，属于历史遗留，不算新增。

| 用例或检查 | 现象 | 原因（已知的话） | 处理计划 |
|---|---|---|---|

无。

## 覆盖缺口

- `src/main/window.ts` 的最小化后第二实例恢复并到前台的真实 OS 焦点未做自动化 GUI 验证，仅 mock 断言 `restore()`→`focus()`；留待用户人工复认。
- 真实 Electron 的 `will-navigate`/`did-fail-load` 事件参数形状、`session.fromPartition('persist:v1:<hostname>')` 真机 partition、`sendState` 无活动窗口分支仅由注入 mock 覆盖，真机行为待人工走查。
- 真实 GUI 的浏览器面板视觉样式、真实 DeepSeek/元宝登录态在重启后保留及清除后失效、窗口 resize 时远端视图贴合、U2/U3 重启详情未做自动化真实浏览器验证（无浏览器/截图工具）。
- 后续 `subtitle-evidence-package`、`result-validation`、`task-recovery`、`portable-package` 交付均不在本变更范围。
