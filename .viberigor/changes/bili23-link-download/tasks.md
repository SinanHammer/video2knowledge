# Tasks

进度只认 `[x]`。每个任务一轮："先写会失败的测试 → 实现 → 运行 Verify → 记录 → 打勾 → 提交"。L3 检查点：CP1（任务组 1 结束）、CP2（任务组 2 结束）、CP3（任务组 4），到达时停下等用户确认并记录代码恢复点。

## 1. 共享契约与外部层（CP1）

- [x] 1.1 下载契约与错误码映射表
  - Files: `src/shared/download-contracts.ts`、`tests/unit/download-contracts.test.ts`
  - Steps: 先写失败测试（0/3/4/5/6/7/8/9/70 与未知码 → 错误码全表；每个码的 message/retryAction 非空；`CREDENTIALS_REQUIRED`/`CREDENTIALS_MISSING` 的 `needs_user` 归类；作业/事件/产物分类类型导出）→ 实现 `bili23ExitCodeToError()` 等纯函数与类型 → `npm run typecheck`
  - Verify: `npm test -- download-contracts` 全部通过；`npm run typecheck` 退出 0
- [ ] 1.2 `bili23` 客户端（探测/解析/下载/产物校验）
  - Files: `src/external/bili23-client.ts`、`tests/unit/bili23-client.test.ts`、`tests/fixtures/bili23-fake/`（按 argv 模拟退出码、JSON 输出、落盘文件的 Node 脚本）
  - Steps: 先写失败测试（`probeEnvironment` 版本匹配/ENOENT/版本不匹配；`parseLink` 成功字段/退出 4/JSON 损坏；`downloadEpisode` argv 逐参断言；`verifyArtifacts` 差集/SHA-256/缺视频/字幕可选/不可读；注入 `command`/`argsPrefix` 用 `process.execPath` 跑 fixture；UTF-8 失败回退 GBK 解码；stderr 脱敏——末行截断 200 字符、去控制字符、丢弃含 cookie/credential 的行；成功判定不看 stderr）→ 实现 → `npm test`
  - Verify: `tests/unit/bili23-client.test.ts` 全部通过（覆盖全部退出码与脱敏用例）；不读取 `cookie.json` 内容的 fs spy 断言通过
  - Depends on: 1.1
- [ ] 1.3 `stage-worker` 入口与 Forge 构建接线
  - Files: `src/worker/stage-worker.ts`、`forge.config.mjs`、`tests/unit/stage-worker.test.ts`
  - Steps: 先写失败测试（作业分发到下载适配、`process.parentPort` 回传结果/错误事件、作业完成即退出、未知作业类型拒绝）→ 实现（注入 fake parentPort）→ `forge.config.mjs` 主构建 entry 增加 `worker: 'src/worker/stage-worker.ts'` → `npm run make` 确认 `.vite/build/` 含 worker 产物
  - Verify: `npm test` 全量通过；`npm run make` 退出 0 且 worker 产物存在
  - Depends on: 1.2
  - 到达 **CP1**：`npm run lint`、`npm run typecheck`、`npm test`、`npm run make` 全部退出 0，停下等用户确认，记录代码恢复点

## 2. 编排与界面（CP2）

- [ ] 2.1 任务编排状态机
  - Files: `src/main/task-orchestration.ts`（吸收并删除 `src/main/task-orchestration-seed.ts`）、`tests/integration/task-orchestration.test.ts`、`tests/integration/external-boundary.test.ts`
  - Steps: 先写失败测试（创建后自动链 environment→link→material；跳过 `succeeded`；`needs_user`/`failed` 停链；`tasks:retry` 状态机——`pending`/`failed`/`needs_user` 放行、前置未成功返回 `STAGE_NOT_RETRYABLE`、成功后自动续跑；单飞 `STAGE_BUSY`；worker 崩溃 → `WORKER_CRASHED` 并释放；初始化把残留 `running` 归一为 `failed`/`INTERRUPTED` 且不自动续跑）→ 实现（worker 与 `TaskStore` 全部注入 fake）→ 按设计 D4 演进 `external-boundary`（BV/URL 创建调用零外部工作、静态扫描清单更新为 settings/task-store/canonical-url、新增 `src/main` 不 import `src/external` 断言）→ `npm test`
  - Verify: `npm test` 全量通过（含演进后的 `external-boundary`）
  - Depends on: 1.3
- [ ] 2.2 IPC `tasks:retry` 与接线
  - Files: `src/main/ipc.ts`、`src/main/index.ts`、`src/preload/index.ts`、`tests/integration/ipc-security.test.ts`
  - Steps: 先写失败测试（`tasks:retry` origin 校验、taskId 正则与白名单校验、`STAGE_NOT_AVAILABLE`/`TASK_NOT_FOUND` 路径；preload 白名单新增 retry）→ 实现 → `index.ts` 接线编排、启动时初始化归一 → `npm test`
  - Verify: `npm test` 全量通过；`ipc-security` 新用例通过
  - Depends on: 2.1
- [ ] 2.3 renderer 阶段状态、轮询与重试入口
  - Files: `src/renderer/task-panel.ts`、`src/renderer/app.ts`、`src/renderer/styles.css`、`tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败测试（存在 `running` 时以 ~1s 轮询 `tasks:get`、无运行阶段即停；`needs_user`/`failed` 展示阶段名/code/message/retryAction；`pending` 链起点与 `failed`/`needs_user` 的"开始/重试"按钮及禁用条件；不把等待误报为失败；七阶段既有展示不回归）→ 实现 → 样式 → `npm test`
  - Verify: `npm test` 全量通过；`renderer-task-panel` 新用例通过
  - Depends on: 2.2
  - 到达 **CP2**：全量 `npm run lint`、`npm run typecheck`、`npm test`、`npm run make`（含打包后真实启动验证 worker 可加载）退出 0，停下等用户确认，记录代码恢复点

## 3. 短链与收尾（CP3）

- [ ] 3.1 短链探测接线与创建集成
  - Files: `src/main/task-orchestration.ts`、`src/main/ipc.ts`、`tests/integration/task-orchestration.test.ts`、`tests/integration/external-boundary.test.ts`
  - Steps: 先写失败测试（`b23.tv` 输入触发 `probe-short-link` 作业且不受单飞守护；探测成功按 `p` query（缺省 1）拼 canonical URL 并照常建任务；探测失败返回映射错误码且不建目录；探测不写 `task.json`；BV/URL 输入行为不变）→ 实现 → `npm test`
  - Verify: `npm test` 全量通过；`external-boundary` 短链正反用例通过
  - Depends on: 2.3
- [ ] 3.2 全量验证与人工验收清单
  - Files: `.viberigor/changes/bili23-link-download/verification.md`
  - Steps: `npm run lint`、`npm run typecheck`、`npm test`、`npm run make`；提交信息检查 `sh tools/check-commit-msg.sh --range <任务起点>..HEAD`；`manifest.mjs verify`；建立 `verification.md`，整理真实 GUI 人工验收项（真实下载需本地 `bili23` 配置可用、登录失效指引、重试入口、短链、attempt 重试）与未覆盖范围
  - Verify: 全部命令退出 0；**CP3** 停下等用户确认人工验收项
  - Depends on: 3.1
