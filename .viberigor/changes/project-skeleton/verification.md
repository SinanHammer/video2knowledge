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

## 规格一致性

待阶段 5 运行 `vr-spec-verify`。

## 回归验证

失败项逐个对照测试基线，标明是新增还是历史遗留。新项目测试基线在首个变更交付后建立；此前没有已记录的基线失败。

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`、`npm run typecheck` | 待阶段 5 复跑 | 待记录 | 待记录 |
| 单元 | `npm test` | 待阶段 5 复跑 | 待记录 | 待记录 |
| 集成 | `npm test` | 待阶段 5 复跑 | 待记录 | 待记录 |
| 兼容性回归 | `npm test`、`npm run make` | 待阶段 5 复跑 | 待记录 | 待记录 |
| 端到端 | Electron 手工路径；无真实浏览器工具 | 待阶段 5 执行 | 待记录 | 待记录 |
| 性能与安全 | 本变更性能要求不适用；依赖边界和安全检查见任务 3.1、3.2 | 待阶段 5 复跑 | 待记录 | 待记录 |
| 提交信息 | `sh tools/check-commit-msg.sh --range 85e8df64b7285c016735eca2978407be23a895bb..HEAD` | 待阶段 5 执行 | 待记录 | 历史 `Initial commit` 已知不符合新格式 |

没有运行的类别写明原因。

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|

## QA

待阶段 5 按验收路径实测。当前 Agent 没有真实浏览器工具；Electron 本地界面使用应用启动、窗口观察和集成测试代替，并将在本文件注明“未做真实浏览器验证”。

## 验收条件

对应 `proposal.md` 的验收条件，逐条给出证据。

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| AC1 | | |
| AC2 | | |
| AC3 | | |
| AC4 | | |
| AC5 | | |
| AC6 | | |
| AC7 | | |
| AC8 | | |
| AC9 | | |
| AC10 | | |
| AC11 | | |
| AC12 | | |

## 未覆盖的范围

尚未开始实现；浏览器工作区、`bili23` 下载、字幕处理、任务包生成、结果校验和正式 zip 交付不属于本变更。

## 交付

变更说明：待阶段 6。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 待阶段 6 | 三份规格变更已确认 |
| PR | 待用户决定 | 本地流程未要求自动推送 |
| 合并 | 待用户决定 | |
| 发布 | 未计划 | 本变更仅工程骨架 |
| 发布后验证 | 不适用 | |

本任务记下的范围外问题：无。
