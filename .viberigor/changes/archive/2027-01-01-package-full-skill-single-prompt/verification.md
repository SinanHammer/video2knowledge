# 验证记录：package-full-skill-single-prompt

任务起点提交：9fa08ca

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/evidence-contracts.test.ts tests/unit/portable-package-config.test.ts` | 2 文件 15 项通过（7+8） | 断言 `1.2.0`、14 个 Skill 路径与逐文件 SHA-256；先写失败测试 3 项失败后实现 |
| 1.2 | `npx vitest run tests/unit/app-resources.test.ts && npx eslint src/main/app-resources.ts tests/unit/app-resources.test.ts` | 7 项通过，eslint 退出 0 | 覆盖 18 文件清单、嵌套 Skill 文件缺失/为空只报相对路径；`.gitattributes` 固定 14 个 LF 文件不变换换行 |
| 2.1 | `npx vitest run tests/unit/evidence-package.test.ts tests/unit/evidence-contracts.test.ts tests/unit/app-resources.test.ts` | 3 文件 21 项通过，eslint 建议文件退出 0 | 新包含 14 个 Skill 文件且与 `resources/processing-rules` 逐字节一致、`1.2.0`、`verifyPackage` 拒绝 `evidence/`/`references/`/`scripts/` 多余文件；`stage-worker` 经 `buildPackage` 默认 `resolveDefaultSkillResourcesDir()` 取得资源目录（未改本就含其他未提交改动的 `stage-worker.ts`） |
| 2.2 | `npx vitest run tests/unit/package-prompt.test.ts && npx eslint src/main/package-prompt.ts tests/unit/package-prompt.test.ts` | 8 项通过，eslint 退出 0 | 先写失败测试 5 项失败后实现；单条启动指令 <1000 字符、任意 chunkIndex 与分块数返回同一提示词、仅读取 `evidence.json`/`source.json`、父标题条件不变 |
| 3.1 | `npx vitest run tests/unit/renderer-browser-panel.test.ts && npm run lint && npm run typecheck` | 36 项通过，lint 退出 0，tsc 退出 0；5 个相关单测文件 65 项通过 | 新 UI 仅「复制指令」「一键注入」，首次 `clear=false`、再次 `clear=true`；任务切换/卸载/浏览器目标切换忽略在途响应，无 1000ms 定时器；为让全量 lint 通过，仅格式化了他人未提交的 `tests/unit/renderer-task-panel.test.ts` 一行（未暂存） |
| 3.2 | `npm test`、`npm run lint`、`npm run typecheck`、`npm run make`、`VIDEO2KNOWLEDGE_PACKAGING=1 npx vitest run tests/integration/portable-package.test.ts` | 全量 62 文件 966 通过/3 跳过；lint/tsc 退出 0；`npm run make` 产出 zip；便携集成 3 通过/1 跳过 | 更新 `package-prompt-ipc`（`1.2.0`、单条指令不含规则/分块原文且与 chunkIndex 无关）、`subtitle-package-flow`（包文件含 `SKILL.md`/`references`/`scripts`）、`result-validation-flow`（旧 `1.1.0` 包校验失败提示重新生成，重生成后 `1.2.0` 通过）、`stage-worker-pipeline`（21 文件含 Skill 子目录与 `rulesVersion 1.2.0`）；`portable-package` 断言 zip 含 18 个规则/Skill 文件且解压目录逐项一致，并补充现行构建产物的合法 asar 条目（`logo-*.png`、`bili-login-client-*.cjs`） |

## 规格一致性

检查时间：2027-01-01　轮次：第 1 轮　改动范围：9fa08ca..d64e2b3（阶段 4 代码提交，共 21 个源码/测试/资源文件；本轮审查修复随后提交）
检查方式：按规格一致性检查逐条对照 `proposal.md`、`design.md`、`tasks.md`、三份 spec delta、正式规格与源码/测试

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 6 | 6 | 0 | 0 | 0 |
| 需求（新增、修改） | 6 | 6 | 0 | 0 | 0 |
| 需求（删除） | 0 | 0 | 0 | 不适用：本变更无删除需求 | 0 |
| 需求（改名） | 0 | 0 | 0 | 不适用：本变更无改名需求 | 0 |
| 场景 | 28 | 28 | 0 | 0 | 0 |
| 设计决定 | 6 | 6 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | 是：README/界面提示/`.gitattributes` 为不改变契约的配套补充 | 0 |

### CRITICAL

无

### WARNING

- **W1** 设计文档中的 Skill 资源体积写错
  - 位置：`design.md` Context、Compatibility、Risks 写 89,372 字节/约 89 KB；实测 14 文件总计 100,549 字节
  - 归因：设计
  - 修法：改为 100,549 字节/约 100 KB
  - 处理：已修复（阶段 5 审查修复提交）
- **W2** 设计/提案对旧 `1.1.0` 包提示词与 D3 内容的描述与实现不符
  - 位置：`design.md` Impact/Compatibility/D3 与 `proposal.md` Impact 写旧提示词从旧包读取、D3 写含分块数说明；实现 `loadPackagePrompt` 只读 `source.json`/`evidence.json` 并统一返回单条启动指令，提示词不含分块数
  - 归因：设计
  - 修法：同步兼容描述为「旧 1.1.0 包可读并返回单条启动指令，结果校验失败直到重新生成」，D3 改为 `# 视频信息` 摘要字段
  - 处理：已修复（阶段 5 审查修复提交）
- **W3** 运行时 Skill 资源目录解析偏离 D1 且 worker 未传可用目录
  - 位置：`src/pipeline/evidence-package.ts` 的 `resolveDefaultSkillResourcesDir` 先用 `existsSync` 探测再静默回退 `process.cwd()`；`src/worker/stage-worker.ts` 未传入 `skillResourcesDir`
  - 归因：实现
  - 修法：主进程把 `resolveProcessingRulesDir` 结果经 `PROCESSING_RULES_DIR_ENV` 传给 stage worker，worker 作为 `skillResourcesDir` 传给 `buildPackage`；默认解析按环境变量、`resourcesPath`、cwd 顺序且不做存在性探测；补单测断言配置目录缺文件时返回 `PACKAGE_WRITE_FAILED` 而非换目录
  - 处理：已修复（阶段 5 审查修复提交）
- **W4** README 与界面提示未说明上传范围且仍写旧的分块交互
  - 位置：`README.md:65,74-75,98-99,109` 与 `src/renderer/browser-panel.ts` 提示
  - 归因：实现
  - 修法：更新 README 为完整 Skill 包、单条启动指令与手动上传整个 `package/`；面板提示追加「手动上传整个 package/ 目录，应用不会自动上传」，并补 UI 单测
  - 处理：已修复（阶段 5 审查修复提交）
- **W5** 项目规则与架构约束仍规定 `1.1.0`、旧提示词逐字不变与按块注入
  - 位置：`.viberigor/rules/project.md:55-56`、`.viberigor/artifacts/project/architecture/architecture.md` 中的 `PACKAGE_RULES_VERSION`/提示词约束
  - 归因：规格
  - 修法：经用户审核后同步规则与架构约束为 `1.2.0`、完整 Skill 包、单条启动指令一次注入；规则维护要求人工审核，未擅自修改
  - 处理：未解决（待用户确认规则更新；代码与正式规格变更见本文件交付节）

### SUGGESTION

- **S1** `tasks.md` 各任务 Files 与实际提交不一致
  - 位置：`tasks.md` 1.1/1.2/2.1/3.1/3.2 Files
  - 修法：按实际提交补齐 `.gitattributes`、`styles.css`、`stage-worker-pipeline.test.ts`、`stage-worker.ts`、`index.ts`，删去未改动的 `portable-package-config.test.ts`、`ipc-security.test.ts`
  - 处理：已修复（阶段 5 审查修复提交）

### 未核实

无。真实桌面窗口与真实站点人工 QA 不属于规格一致性对照，见 QA 节未执行说明。

### 结论

没有 CRITICAL；WARNING 5 条（W1–W4 已修复，W5 待用户确认规则更新），SUGGESTION 1 条（已修复）。另有 1 条代码审查 WARNING（FunASR 改动混入 `ebdd197` 提交边界）记录在审查节，保留未改写历史。本检查未运行测试，验收证据见本文件后续各节。

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`、`npm run typecheck` | 均退出 0 | 0 | 0 |
| 单元与集成 | `npm test` | 62 文件 983 通过 / 4 跳过（42.36s） | 0 | 0 |
| 真实打包清单 | `VIDEO2KNOWLEDGE_PACKAGING=1 npx vitest run tests/integration/portable-package.test.ts` | 3 通过 / 1 跳过 | 0 | 1 跳过（未设置真实打包测试前置时按设计跳过，本次已开启） |
| 端到端打包 | `npm run make` | 退出 0，产出 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.2.zip`；`out/video2knowledge-win32-x64/resources/processing-rules` 18 文件 115,977 字节，14 个 Skill 文件与仓库源逐项 SHA-256 一致 | 0 | 0 |
| 兼容回归 | `npm test` 中 `tests/integration/result-validation-flow.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`tests/unit/package-prompt.test.ts`、`tests/unit/evidence-package.test.ts` | 旧 `1.1.0` 包结果校验失败并提示重新生成，重生成后 `1.2.0` 通过；任意合法 `chunkIndex` 返回同一单条指令；新包 21 文件与 SHA-256 校验通过；配置规则目录不完整返回 `PACKAGE_WRITE_FAILED` | 0 | 0 |
| 性能与安全边界 | `npm test` 中 `tests/unit/evidence-package.test.ts` 40 分钟/5000 cue 性能用例、`tests/integration/ipc-security.test.ts`、`browser:injectPrompt` 1 MB/编辑命令边界用例 | 性能预算 ≤120s 通过；IPC 通道白名单、origin 校验、剪贴板大小上限与不自动发送边界保持通过 | 0 | 0 |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 9fa08ca..d64e2b3` | 退出 0 | 0 | 0 |

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| [WARNING][引入] `src/shared/evidence-contracts.ts` 与 `tests/unit/evidence-contracts.test.ts` 的 FunASR 错误码改动混入 `ebdd197`，提交边界不清 | 子 agent 第 1 轮 #1 | 未解决（保留）：FunASR 任务已归档并依赖这些错误码与测试；重写 `ebdd197` 会改写其后 6 个本任务提交和并行任务提交的哈希，并与当前共享分支/归档记录冲突。内容正确且属于 FunASR 规格，仅提交边界历史记录，不改变功能；交付时向用户说明 |
| [WARNING][引入] `resolveDefaultSkillResourcesDir` 未复用 `resolveProcessingRulesDir` 语义、依赖 `existsSync` 静默回退 cwd，且 `stage-worker.ts` 未传入资源目录 | 子 agent 第 1 轮 #2 | 已修复：主进程经 `PROCESSING_RULES_DIR_ENV` 传规则目录，worker 传 `skillResourcesDir`，移除存在性探测，补单测；见 W3 |
| [WARNING][引入] README 与面板提示未说明上传整个 `package/` 且仍描述分块复制/注入 | 子 agent 第 1 轮 #3 | 已修复：更新 README 第 65/74-75/98-99/109 行与面板提示并补测试；见 W4 |
| [WARNING][引入] design/proposal 的旧 `1.1.0` 提示词兼容描述与 D3 分块数说明同实现矛盾 | 子 agent 第 1 轮 #4 | 已修复：同步设计、提案与字节数事实；见 W1/W2 |
| [WARNING][引入] `.viberigor/rules/project.md`（及 `architecture.md` 约束）仍写 `1.1.0`、旧提示词不变、按块注入，与本次对外行为冲突 | 子 agent 第 1 轮 #5 | 未解决（待用户确认）：按规则维护要求需人工审核后更新，不擅自改；交付时请用户裁定 |
| [SUGGESTION][引入] `tasks.md` Files 与实际提交不一致 | 子 agent 第 1 轮 #6 | 已修复：更新 `tasks.md`；见 S1 |

## QA

- 2027-01-01 打包产物核对：`npm run make` 后 `out/video2knowledge-win32-x64/resources/processing-rules` 含 18 个文件（4 个网页规则 + `SKILL.md` + 4 `references/` + 9 `scripts/`），其中 14 个 Skill 文件与仓库源文件 SHA-256 逐项一致（`PACKAGED_SKILL_MATCH=True`）。`portable-package` 集成测试同时核对便携 zip 18 个规则/Skill 条目与解压目录逐项一致。
- 端到端任务包与提示词主路径由 `tests/integration/subtitle-package-flow.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`tests/unit/stage-worker-pipeline.test.ts`、`tests/unit/renderer-browser-panel.test.ts` 在 vitest 中实际执行：生成 21 文件任务包、`rulesVersion 1.2.0`、单条启动指令（任意 `chunkIndex` 同内容）、面板首次注入 `clear=false`/再次 `clear=true`、旧 `1.1.0` 包校验失败与重生成通过。
- 未执行：真实桌面窗口/真实 B 站站点的人工 QA（无法在本环境交互式点击与登录网页 AI），以及目标网页 AI 实际上传整个 `package/` 后的处理效果；由用户手工验收。
- 未发现阻塞问题。

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| 1. 新生成 `package/` 含 `SKILL.md` + 4 篇 `references/` + 9 个 `scripts/` 与 6 个固定文件、全部 `evidence/CHUNK-*.md`，新增文件与 Lite v0.6 zip 逐字节一致，`verifyPackage` 通过 | `tests/unit/evidence-package.test.ts`（新包 21 文件、逐字节/SHA-256、`verifyPackage` 通过、子目录多余文件拒绝）与 `tests/unit/evidence-contracts.test.ts`（14 文件 SHA-256）；实测 14 文件共 100,549 字节与 zip 逐项一致 | 通过 |
| 2. `packagePrompt:get` 返回单条启动指令（<1000 字符），不含规则/模板/清单全文；任意 `chunkIndex` 返回同一提示词，不随分块数 N 膨胀 | `tests/unit/package-prompt.test.ts`（8 项通过）、`tests/integration/package-prompt-ipc.test.ts`（单条指令、chunkIndex 无关） | 通过 |
| 3. 浏览器面板显示单条指令的复制与「一键注入」；点击「一键注入」仅调用一次 `browser:injectPrompt`，不自动发送、无 1 秒循环与停止注入按钮 | `tests/unit/renderer-browser-panel.test.ts`（36 项通过，含无 `package-prompt-chunk`/`package-prompt-stop`、无定时器、首次 `clear=false`、再次 `clear=true`、错误/切换/卸载） | 通过 |
| 4. 新包 `source.json.rulesVersion` 为 `1.2.0`；旧 `1.1.0` 包结果校验失败并提示重新生成，重新生成后通过 | `tests/integration/result-validation-flow.test.ts`、`tests/unit/stage-worker-pipeline.test.ts`、`tests/unit/evidence-contracts.test.ts`；旧 1.1.0 包校验失败提示重新生成，重生成 1.2.0 后通过 | 通过 |
| 5. `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 通过，便携 zip 含新增 Skill 资源文件 | 见回归验证节：`npm test` 62 文件 983 通过/4 跳过；lint/typecheck 退出 0；`npm run make` 退出 0；便携集成 3 通过/1 跳过，zip 含 18 个规则/Skill 文件 | 通过 |

## 未覆盖的范围

- 真实桌面窗口人工 QA：打开任务、在真实网页 AI 上传整个 `package/`（含脚本与证据）、点击「复制指令」/「一键注入」并观察网页输入框行为未在 Agent 环境执行。
- 目标网页 AI 对完整 Skill 包（含 Python 脚本）的实际理解与执行效果、是否支持一次上传 20+ 文件，取决于目标 AI 能力，应用不保证。
- 历史提交 `ebdd197` 中 FunASR 错误码改动的提交边界未通过重写历史拆分（保留说明，见审查节第 1 条）。
- `.viberigor/rules/project.md` 与 `architecture.md` 中仍在描述 `1.1.0` 和按块注入的约束，等待用户审核后更新。

## 交付

变更说明：任务包 `package/` 补齐 Lite v0.6 的 `SKILL.md`、4 篇 `references/`、9 个 `scripts/*.py`（与原 zip 逐字节一致），`PACKAGE_RULES_VERSION` 升至 `1.2.0`；任务包提示词改为单条启动指令并保留 `chunkIndex` 参数与错误码契约；浏览器面板收缩为「复制指令」与一次「一键注入」；启动资源校验与便携打包校验覆盖全部 18 个规则/Skill 文件；旧 `1.1.0` 任务包结果校验按既有版本分支提示重新生成。

规格同步报告：三份能力全部判定为「合并」并已一致，无新建、退役、阻塞或被忽略的 Purpose。`subtitle-evidence-package` 修改 3 条需求（`Evidence package contains seven fixed files with escaped cue lines`、`Evidence fingerprint and version rollback invalidate stale final notes`、`Task package and prompt preserve parent video title`）；`browser-workspace` 修改 1 条需求（`Package prompts are composed locally and copied to the clipboard`）；`portable-package` 修改 2 条需求（`Portable Windows zip contains only runtime files and static resources`、`Processing rules directory is verified at startup`）。`prd.md` 已回写 R6/R8。本变更未记录待提交的范围外问题。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已同步 | `.viberigor/specs/` 三份正式规格合并完成、`prd.md` 回写 R6/R8；阶段 6 提交 `3548098` |
| PR | 未开始 | 需用户当次明确同意后创建 |
| 合并 | 未开始 | 需用户当次明确同意 |
| 发布 | 未开始 | 需用户当次明确同意 |
| 发布后验证 | 未开始 | — |
