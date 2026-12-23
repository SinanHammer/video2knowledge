# 测试基线

记录日期：2026-12-23　基于提交：71b1e9c377118aa93f3dda049e28467aa6beb08e　环境：Windows（win32 x64）、Node.js 22.23.3、npm 10.9.9、Git 2.46.2.windows.1；Electron 45.8.2、@electron-forge/cli 8.1.2、TypeScript 6.0.3、Vite 8.4.5、Vitest 5.1.2

## 检查结果

项目没有的检查写“不适用”，有但没能运行的写明原因。

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 构建 | `npm run make` | 通过：退出 0，生成 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip` | 2026-12-23 20:10 复跑；未运行安装器/代码签名目标 |
| 类型检查 | `npm run typecheck` | 通过：退出 0 | `tsc --noEmit -p tsconfig.json` |
| Lint | `npm run lint` | 通过：退出 0 | `eslint .` |
| 单元测试 | `npm test` | 通过：10 个文件全部通过，59 项测试通过、0 失败、0 跳过，退出 0 | 10 个测试文件含单元与集成；单元测试 5 个文件（toolchain、window-security、canonical-url、protocol、renderer-task-panel） |
| 集成测试 | `npm test` | 通过：含于全量 59/59，退出 0 | 5 个集成文件（settings-store、task-store、ipc-security、external-boundary、local-scaffold-flow） |
| 端到端测试 | 后台 `npm start` + 进程观察 | 通过：Electron 进程数 4，第二实例启动后仍 4，关闭后 0 | 无真实浏览器/自动化 GUI 工具；真实界面由用户启动观察，未做真实浏览器验证 |

追加检查（按项目风险）：

| 类别 | 命令 | 结果 | 备注 |
|---|---|---|---|
| 提交信息 | `sh tools/check-commit-msg.sh --range 85e8df64..HEAD` | 通过（exit 0） | 使用 Git for Windows 的 `bin\sh.exe`；历史 `Initial commit` 已知不符合新格式 |
| 受管工程文件 | `node .agents/skills/vr-onboard/scripts/manifest.mjs verify` | 通过：受管文件全部 `ok` | 写入规则/流程文档后复核 |
| 安全边界 | `tests/integration/ipc-security.test.ts`、`tests/unit/protocol.test.ts` | 通过：含于全量 59/59 | IPC 仅七个窄通道、拒绝远端 sender、taskId 穿越、app:// host/路径穿越；无 Cookie 读取 |

## 已知失败

以后的运行里再出现这些失败，属于历史遗留，不算新增。

| 用例或检查 | 现象 | 原因（已知的话） | 处理计划 |
|---|---|---|---|

无。

## 覆盖缺口

- `src/main/window.ts` 的最小化后第二实例恢复并到前台的真实 OS 焦点未做自动化 GUI 验证，仅 mock 断言 `restore()`→`focus()`；留待用户人工复认。
- `src/main/window.ts` 本地 `WebContentsView` bounds 固定 1280×800，不随窗口 resize 更新（S6/N3），留待 `browser-workspace` 变更处理。
- `src/renderer/styles.css` 的真实 GUI 视觉走查未做自动化；renderer 交互由 jsdom 覆盖。
- 后续浏览器工作区、`bili23` 下载、字幕证据包、结果校验、任务恢复和 zip 便携包交付均不在本变更范围。
