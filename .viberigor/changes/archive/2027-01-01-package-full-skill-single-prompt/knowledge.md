---
modules: [pipeline/evidence-package, main/package-prompt, main/app-resources, main/index, worker/stage-worker, renderer/browser-panel]
tags: [skill-package, raw-byte-mirror, single-prompt, worker-resource-dir, env-injection, version-bump, ui-state-machine, package-verification, commit-boundary]
problem_type: 增强
---

# 经验记录：package-full-skill-single-prompt

## 现象

任务包 `package/` 只有 4 个网页规则文件和字幕证据，缺少 Lite v0.6 的 `SKILL.md`、4 篇 `references/` 与 9 个 `scripts/*.py`，用户无法把完整 Skill 包手动上传到支持文件/代码执行的网页 AI。同时任务包提示词把同一份规则、模板和清单按分块数 N 重复拼 N 次，既超长又浪费上下文。

## 根因

- 早期任务包为网页文本对话设计，规则文件仅存 `resources/processing-rules/` 顶层 4 个 `.md`，没有镜像完整 Skill 目录，也没有把普通文件放进 `extraResource` 后供 worker 读取的链路。
- 提示词拼装以「块」为注入单位，`composePackagePrompt()` 每次读取 `instructions.md` 等文件并拼接分块 Markdown，导致同一份规范随分块数重复。
- stage worker 由 Electron 主进程 fork，打包态下没有仓库 cwd；开发态的默认 `process.cwd()/resources/processing-rules` 在打包后不存在，而 `existsSync` 探测后静默回退会掩盖配置目录或打包资源不完整。
- 并行任务共享 `src/shared/evidence-contracts.ts` 等文件时，`git add` 不限定路径容易把相邻任务改动带进本任务的提交边界。

## 失败的尝试

- 曾用 `existsSync` 探测资源目录并在缺失时回退 `process.cwd()`：看起来兼容开发/测试，实则会让打包后或测试注入的错误目录悄悄读错资源，且违背「配置目录不完整就报错」的约束；改为按 `PROCESSING_RULES_DIR_ENV` → `process.resourcesPath/processing-rules` → `process.cwd()/resources/processing-rules` 顺序解析且不做存在性探测，缺失时返回 `PACKAGE_WRITE_FAILED`。
- 曾假设旧 `1.1.0` 任务包仍可复制旧提示词：实际上新 `loadPackagePrompt` 对任意包都返回同一单条启动指令，只在结果校验时因 `rulesVersion` 不一致失败并提示重新生成；设计/提案文档同步更正，避免文档与实现分叉。
- 并行开发期间 `ebdd197` 提交混入了 FunASR 任务的 `evidence-contracts.ts` 与测试改动；事后重写历史会改动他人后续提交哈希，最终记录为审查 WARNING（未解决），保留历史但明确说明。

## 有效的方案

- 14 个 Skill 文件按原始字节镜像到 `resources/processing-rules/`（`SKILL.md`、`references/*.md`、`scripts/*.py`），`.gitattributes` 固定这 14 个文件为 LF，测试逐文件与 `video2knowledge-lite-v0.6.zip` 对比字节/SHA-256（总计 100,549 字节）。`PACKAGE_RULES_MIRROR` 保持原 4 个 `.md` 不变，新增 `PACKAGE_SKILL_FILES` 清单；`verifyPackage` 校验三个子目录（`evidence/`、`references/`、`scripts/`）无多余文件并核对全部哈希。
- 主进程用既有 `resolveProcessingRulesDir` 解析规则目录，fork stage worker 时通过环境变量 `VIDEO2KNOWLEDGE_PROCESSING_RULES_DIR` 传入；worker 启动时解析并作为 `skillResourcesDir` 传给 `buildPackage`，同时保留参数注入便于测试。启动校验覆盖 18 个文件（4 个规则 + 14 个 Skill）。
- `PACKAGE_RULES_VERSION` 升至 `1.2.0`；`composePackagePrompt()` 只返回单条启动指令（<1000 字符）+ `# 视频信息` 摘要（任务标题、可选父视频标题、UP 主、分 P/BVID、字幕类型/语言、任务包/规则版本，不含分块数），不接收规则/模板/清单正文。`loadPackagePrompt` 保留 `chunkIndex` 范围校验以维持 `CHUNK_OUT_OF_RANGE` 契约，仍读取 `source.json`/`evidence.json` 以维持 `PACKAGE_UNREADABLE` 语义，但不再依赖 `instructions.md` 等 4 个文件；任意合法 `chunkIndex` 返回同一提示词。
- 浏览器面板收缩为「复制指令」与「一键注入」：单次 `packagePrompt:get` + 单次 `browser:injectPrompt(text, clear)`，首次 `clear=false`、再次 `clear=true`；删除逐块 chip、`复制第 N 块`、`停止注入`、`重来` 与 1000ms 定时器；任务切换/卸载/浏览器目标切换用状态守卫忽略在途响应；提示文案明确「手动上传整个 `package/` 目录，应用不会自动上传」。
- 旧 `1.1.0` 任务包仍可读并返回单条启动指令，但结果校验因 `rulesVersion` 不一致失败并提示「重新生成任务包」，重新生成经既有指纹变化/版本回退分支产出 `1.2.0` 包后正常校验，不迁移旧数据。

## 验证证据

- 2027-01-01 阶段 5 修复后全量 `npm test`：62 文件 983 通过 / 4 跳过 / 0 失败（42.36s）；`npm run lint`、`npm run typecheck` 退出 0。
- 定向测试：`evidence-package` 40 项、`renderer-browser-panel` 36 项、`stage-worker-pipeline` 等 4 文件 56 项通过；新增测试覆盖 21 文件任务包、子目录多余文件拒绝、任意 `chunkIndex` 同内容、旧 `1.1.0` 校验失败与重生成通过、配置规则目录不完整返回 `PACKAGE_WRITE_FAILED` 而非换目录。
- `npm run make` 退出 0，产出 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.2.zip`；`out/video2knowledge-win32-x64/resources/processing-rules` 含 18 文件共 115,977 字节，14 个 Skill 文件与仓库源 SHA-256 逐项一致；`VIDEO2KNOWLEDGE_PACKAGING=1 npx vitest run tests/integration/portable-package.test.ts` 3 通过 / 1 跳过。
- 提交信息检查 `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 9fa08ca..d64e2b3` 退出 0。

## 预防

- 打包资源目录必须由主进程解析后显式传给 worker 或从 `process.resourcesPath` 读取，不要用 `existsSync` 探测后静默回退到 cwd；失败要报明确错误码。
- 外部交付文件的静态资源用原始字节镜像（不要转成 TS 字符串），并加 `.gitattributes` 固定换行；测试同时断言清单、逐文件 SHA-256 和子目录无多余文件。
- 修改共享文件或并行任务存在时，提交一律按路径 `git add <paths>` 且提交前检查 `git diff --cached --stat`，发现混入立即拆分；已推共享历史不事后重写。
- 版本升级改变提示词/契约时，按既有版本分支处理旧数据（校验失败提示重新生成），并保留旧 IPC 参数校验与错误码，避免调用方兼容性断裂。
- 本变更的遗留项：`.viberigor/rules/project.md:55-56` 与 `architecture.md` 中 `PACKAGE_RULES_VERSION`/按块注入的约束仍为旧值，需用户审核后更新。
