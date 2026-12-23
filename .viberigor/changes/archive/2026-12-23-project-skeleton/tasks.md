# Tasks

## 1. 工程壳与可重复检查（CP1）

- [x] 1.1 初始化 Electron Forge、Vite、TypeScript 和应用检查命令
  - Files: `package.json`、`package-lock.json`、`.gitignore`、`forge.config.mjs`、`scripts/forge.mjs`、`tsconfig.json`、`tsconfig.node.json`、`vitest.config.ts`、`eslint.config.mjs`、`.prettierrc.json`、`vite.main.config.mts`、`vite.preload.config.mts`、`vite.renderer.config.mts`、`src/main/index.ts`、`src/preload/index.ts`、`src/renderer/index.html`、`src/renderer/main.ts`、`tests/unit/toolchain.test.ts`
  - Steps: 写会失败的 toolchain contract test，断言必需 scripts、依赖和精确版本（Electron 45.8.2、Forge CLI 8.1.2、TypeScript 6.0.3、Vite 8.4.5、Vitest 5.1.2）；建立空模块使测试以断言失败而非加载失败报错；初始化 Forge/Vite/TS 配置并安装锁定依赖；因开发环境继承到无效的 `npm_config_user_agent=npm/undefined`，增加 `scripts/forge.mjs`，仅在 agent 无效时使用 `npm_config_npm_version` 修复后再调用 Forge。
  - Verify: `npm test -- tests/unit/toolchain.test.ts`、`npm run lint`、`npm run typecheck`、`npm run make` 退出 0；`npm start` 打开窗口。

- [x] 1.2 实现 BaseWindow 本地视图、单实例和安全 webPreferences
  - Files: `src/main/window.ts`、`src/main/index.ts`、`src/preload/index.ts`、`tests/unit/window-security.test.ts`
  - Steps: 写失败测试断言 `requestSingleInstanceLock`、second-instance focus、`contextIsolation: true`、`sandbox: true`、`nodeIntegration: false` 和不存在远端 WebContents；实现本地 renderer 视图。
  - Verify: `npm test -- tests/unit/window-security.test.ts` 通过；`npm start` 后启动第二次进程时第一实例获得焦点且第二实例退出。
  - Depends on: 1.1

## 2. 纯逻辑与持久化存储（CP2）

- [x] 2.1 实现 canonical URL 规范化与稳定错误码
  - Files: `src/shared/task-contracts.ts`、`src/pipeline/canonical-url.ts`、`tests/unit/canonical-url.test.ts`
  - Steps: 写表驱动失败测试，覆盖 BV 号、三个支持域名、默认 p、显式 p、空 query/fragment、多 p、非法 p、av、短链、空输入和大小写；实现纯函数。
  - Verify: `npm test -- tests/unit/canonical-url.test.ts` 通过，六种错误码均有测试名称和断言。
  - Depends on: 1.1

- [x] 2.2 实现 settings.json 原子读写与损坏/未来版本恢复状态
  - Files: `src/shared/settings-schema.ts`、`src/pipeline/settings-store.ts`、`tests/integration/settings-store.test.ts`
  - Steps: 在临时目录写失败测试，覆盖首次选择、取消不写、有效目录保存、重启读取、不可写目录、非法 JSON、用户显式隔离损坏文件、schemaVersion 2 只提示升级且不改文件、未知字段透传；实现 store。
  - Verify: `npm test -- tests/integration/settings-store.test.ts` 通过；损坏和未来版本原文件在断言前后内容一致。
  - Depends on: 2.1

- [x] 2.3 实现任务目录、七阶段初始记录、去重、列表和重启加载
  - Files: `src/shared/task-schema.ts`、`src/pipeline/task-store.ts`、`tests/integration/task-store.test.ts`
  - Steps: 写失败测试，覆盖 `<taskRootPath>/<taskId>/task.json` 路径、UTC taskId、七阶段 pending、同 canonical URL 复用、列表按 createdAt 倒序、损坏任务只恢复、未来版本任务排除且不改文件；实现 store。
  - Verify: `npm test -- tests/integration/task-store.test.ts` 通过；重复 create 只返回已有任务且不创建第二目录。
  - Depends on: 2.1、2.2

## 3. 主进程编排与本地界面（CP2）

- [x] 3.1 增加无外部依赖的任务编排 seed
  - Files: `src/main/task-orchestration-seed.ts`、`tests/integration/external-boundary.test.ts`
  - Steps: 写失败测试扫描本变更的 settings-store、task-store、canonical-url 和编排 seed，禁止引用 `child_process`、`net`、`bili23`、`fetch` 或外部进程 helper；实现只负责本地状态读取和任务创建的 seed。
  - Verify: `npm test -- tests/integration/external-boundary.test.ts` 通过；任务创建后七阶段仍全部 pending。
  - Depends on: 2.3

- [x] 3.2 暴露并校验窄 IPC API
  - Files: `src/main/ipc.ts`、`src/preload/index.ts`、`tests/integration/ipc-security.test.ts`
  - Steps: 写失败测试断言只注册 `settings:get`、`settings:chooseTaskRoot`、`settings:repairCorrupt`、`settings:archiveFutureVersion`、`tasks:create`、`tasks:list`、`tasks:get` 七个 handler，并校验 local packaged/dev origin、拒绝任意 path 参数和未认证 sender；实现 preload wrapper。
  - Verify: `npm test -- tests/integration/ipc-security.test.ts`、`npm run lint`、`npm run typecheck` 通过；renderer global 不暴露 `ipcRenderer` 或 Electron。
  - Depends on: 1.2、3.1

- [x] 3.3 完成设置、新建任务、任务列表和重启显示
  - Files: `src/renderer/app.ts`、`src/renderer/settings-panel.ts`、`src/renderer/task-panel.ts`、`src/renderer/index.html`、`src/renderer/main.ts`、`tests/unit/renderer-task-panel.test.ts`
  - Steps: 写 jsdom 失败测试，覆盖空设置、取消、选择后启用表单、非法输入错误、创建返回、去重返回、列表倒序和加载失败；接入窄 IPC API 完成真实界面。
  - Verify: `npm test -- tests/unit/renderer-task-panel.test.ts` 通过；`npm start` 中选择目录并创建 `BV12345678901`，重启后该任务仍可见。
  - Depends on: 3.2

- [x] 3.4 修复跨层任务摘要、详情、跳过记录与加载失败界面
  - Files: `src/main/ipc.ts`、`src/renderer/task-panel.ts`、`tests/unit/renderer-task-panel.test.ts`、`tests/integration/local-scaffold-flow.test.ts`
  - Steps: 写失败测试断言 create 返回 TaskSummary、详情显示七阶段、skipped 显示损坏/升级提示、listTasks 失败显示错误；让 IPC create 返回摘要，renderer 支持点击详情和渲染 skipped。
  - Verify: `npm test -- tests/unit/renderer-task-panel.test.ts tests/integration/local-scaffold-flow.test.ts` 通过。
  - Depends on: 3.3

- [x] 3.5 实现启动根目录校验与显式设置恢复流程
  - Files: `src/shared/settings-schema.ts`、`src/pipeline/settings-store.ts`、`src/main/ipc.ts`、`src/preload/index.ts`、`src/renderer/settings-panel.ts`、`tests/integration/settings-store.test.ts`、`tests/integration/ipc-security.test.ts`、`tests/unit/renderer-task-panel.test.ts`
  - Steps: 写失败测试断言 `root-unavailable`、损坏修复和版本过高归档通道及界面动作；在设置加载时校验目录存在可写，接入两个恢复 IPC 与 preload 方法。
  - Verify: `npm test -- tests/integration/settings-store.test.ts tests/integration/ipc-security.test.ts tests/unit/renderer-task-panel.test.ts` 通过。
  - Depends on: 3.3

- [x] 3.6 实现特权渲染协议与最小化窗口恢复
  - Files: `src/main/protocol.ts`、`src/main/window.ts`、`src/main/index.ts`、`tests/unit/protocol.test.ts`、`tests/unit/window-security.test.ts`
  - Steps: 写失败测试断言 `app://video2knowledge` 服务本地文件、拒绝 `..` 与错误 host，以及第二实例恢复最小化窗口；注册特权协议、受限 handler 与 restore/focus。
  - Verify: `npm test -- tests/unit/protocol.test.ts tests/unit/window-security.test.ts` 通过；`npm start` 与 `npm run make` 成功。
  - Depends on: 1.2

- [x] 3.7 加固 URL、taskId 与任务存储边界
  - Files: `src/pipeline/canonical-url.ts`、`src/main/ipc.ts`、`src/pipeline/task-store.ts`、`tests/unit/canonical-url.test.ts`、`tests/integration/ipc-security.test.ts`、`tests/integration/task-store.test.ts`
  - Steps: 写失败测试断言拒绝 `http://`、小写 `bv`、目录穿越 taskId 和不可用根目录；实现 HTTPS/大小写校验、taskId 格式与列表白名单、ROOT_UNAVAILABLE 错误码和 UUID 临时文件名。
  - Verify: `npm test -- tests/unit/canonical-url.test.ts tests/integration/ipc-security.test.ts tests/integration/task-store.test.ts` 通过。
  - Depends on: 2.1、2.3、3.2

- [x] 3.8 收尾生产编排、Node 版本约束与死配置
  - Files: `src/main/ipc.ts`、`package.json`、`tests/unit/toolchain.test.ts`、删除 `tsconfig.node.json`
  - Steps: 让 create 经 `createLocalTask`，移除死导出；添加 `engines.node`；删除未使用的 tsconfig.node.json。
  - Verify: `npm test -- tests/unit/toolchain.test.ts`、`npm run lint`、`npm run typecheck` 通过。
  - Depends on: 3.1、3.7

## 4. 本地链路集成验收（CP3）

- [x] 4.1 验证本地任务链路的完整用户路径
  - Files: `tests/integration/local-scaffold-flow.test.ts`、`verification.md`
  - Steps: 写端到端集成测试，从窄 IPC handler 入口依次执行“未设置 → 选择临时目录 → 创建 BV 和完整 URL → canonical URL 去重 → 重启 store → 任务列表/详情”；临时把 `local-scaffold-flow.test.ts` 依赖的 task store 换回阶段起点提交以确认测试会失败，再恢复实现；运行全部命令并记录人工窗口验证。
  - Verify: `npm test -- tests/integration/local-scaffold-flow.test.ts`、`npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 均退出 0；窗口手工验证无远端页面、单实例和第二实例 focus 行为；验收条件 1–12 在 `verification.md` 有对应命令或观察证据。
  - Depends on: 3.3
