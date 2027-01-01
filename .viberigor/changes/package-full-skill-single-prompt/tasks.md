# Tasks

## 1. 资源与契约

- [x] 1.1 从 Lite v0.6 zip 导入 14 个 Skill 资源文件并升级版本契约
  - Files: `resources/processing-rules/SKILL.md`、`resources/processing-rules/references/*.md`（4）、`resources/processing-rules/scripts/*.py`（9）、`src/shared/evidence-contracts.ts`、`tests/unit/evidence-contracts.test.ts`、`tests/unit/portable-package-config.test.ts`
  - Steps: 先写失败测试断言 `PACKAGE_RULES_VERSION === '1.2.0'`、`PACKAGE_SKILL_FILES` 列出 14 个路径、`packageFileList` 包含这些路径且启动资源目录 18 个文件逐字节等于 zip；再从 `C:\Users\ThinkPad\Downloads\video2knowledge-lite-v0.6.zip` 原样解出 14 个文件到 `resources/processing-rules/`，并实现契约常量与文件清单。
  - Verify: `npx vitest run tests/unit/evidence-contracts.test.ts tests/unit/portable-package-config.test.ts`

- [x] 1.2 启动资源校验覆盖全部 18 个文件
  - Files: `src/main/app-resources.ts`、`tests/unit/app-resources.test.ts`
  - Steps: 先写失败测试断言 `PROCESSING_RULES_FILES` 等于 4 个规则文件 + 14 个 Skill 文件、`verifyProcessingRulesDir` 对子目录缺失文件返回 `PACKAGE_RULES_MISSING` 且只报相对文件名不含绝对路径；再修改 `PROCESSING_RULES_FILES` 与 `verifyProcessingRulesDir` 支持子目录相对路径并遍历所有文件。
  - Verify: `npx vitest run tests/unit/app-resources.test.ts`、`npm run lint`、`npm run typecheck`

## 2. 任务包与提示词

- [x] 2.1 任务包生成与校验包含完整 Skill 文件
  - Files: `src/pipeline/evidence-package.ts`、`src/worker/stage-worker.ts`、`tests/unit/evidence-package.test.ts`、`tests/integration/subtitle-package-flow.test.ts`、`tests/integration/result-validation-flow.test.ts`、`tests/integration/task-orchestration.test.ts`、`tests/integration/task-recovery-flow.test.ts`
  - Steps: 先写失败测试断言新包文件清单含 14 个 Skill 文件且内容与 zip 逐字节一致、`rulesVersion === '1.2.0'`、`verifyPackage` 拒绝 `evidence/`、`references/`、`scripts/` 内多余文件；再修改 `buildPackage`（新增可选 `skillResourcesDir` 参数，默认由 `resolveProcessingRulesDir` 解析）从资源目录读取 14 个文件写入 staging，并让 `src/worker/stage-worker.ts` 传入可用资源目录；修改 `verifyPackage` 检查三个子目录无多余文件并校验全部哈希。
  - Verify: `npx vitest run tests/unit/evidence-package.test.ts`

- [ ] 2.2 提示词拼装改为单条启动指令
  - Files: `src/main/package-prompt.ts`、`tests/unit/package-prompt.test.ts`
  - Steps: 先改写测试断言 `composePackagePrompt` 返回小于 1000 字符的启动指令、引用 `SKILL.md`/`references/`/`scripts/`/`source.json`/`evidence.json`/`evidence/CHUNK-*.md`、不含规则/模板/清单全文、包含标题与可选父视频标题、不随 `chunkIndex` 或分块数变化；再实现单条指令拼装，`loadPackagePrompt` 保留 `evidence.json`/`source.json` 读取与 `chunkIndex` 范围校验但不再读取规则/模板/清单/分块文件。
  - Verify: `npx vitest run tests/unit/package-prompt.test.ts`

## 3. 面板与集成

- [ ] 3.1 浏览器面板改为单条指令复制与一次注入
  - Files: `src/renderer/browser-panel.ts`、`tests/unit/renderer-browser-panel.test.ts`
  - Steps: 先改写测试断言有任务包时显示 `复制指令` 与 `一键注入`、无逐块 chip/`停止注入`/`重来`/1 秒循环，点击复制仅写一次单条指令，首次注入调用一次 `getPackagePrompt` 与 `injectPrompt(clear=false)`，再次注入调用一次 `injectPrompt(clear=true)`，错误与任务切换/卸载按新语义处理；再重写 `promptSection` 为单条指令状态机。
  - Verify: `npx vitest run tests/unit/renderer-browser-panel.test.ts`、`npm run lint`、`npm run typecheck`

- [ ] 3.2 集成回归与端到端检查
  - Files: `tests/integration/package-prompt-ipc.test.ts`、`tests/integration/portable-package.test.ts`、`tests/integration/ipc-security.test.ts`、`tests/unit/portable-package-config.test.ts`
  - Steps: 更新受影响的集成测试断言（新 `rulesVersion`、单条启动指令、便携 zip 静态资源清单），并验证旧 `1.1.0` 包结果校验失败与重新生成后通过；运行全量测试与打包。
  - Verify: `npm test`、`npm run lint`、`npm run typecheck`、`npm run make`
