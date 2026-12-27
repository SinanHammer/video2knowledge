# Tasks: task-package-skill-prompt

## 1. 规则内容与版本

- [x] 1.1 升级规则版本到 1.1.0 并把四个规则文件换成网页适配完整版
  - Files: `src/shared/evidence-contracts.ts`, `resources/processing-rules/README.md`, `resources/processing-rules/instructions.md`, `resources/processing-rules/output-template.md`, `resources/processing-rules/checklist.md`, `tests/unit/evidence-contracts.test.ts`, `tests/unit/evidence-package.test.ts`
  - Steps: 先在 `tests/unit/evidence-contracts.test.ts` 增加断言：`PACKAGE_RULES_VERSION === '1.1.0'`；`instructions.md` 含知识加工/报告路由/双层编译/写作规范/语义复核等关键章节且不含 `python`、`source.json`、`evidence.json`、`evidence/*.md`；`output-template.md` 含 `## 通用内容总结`、`## 专业知识分析`、`## 输入与覆盖说明`；`checklist.md` 为网页版自检清单。运行测试确认失败；改写 `PACKAGE_RULES_MIRROR` 与四个 `resources/processing-rules/*.md` 文件；同步 `evidence-package.test.ts` 中规则版本断言；运行测试。
  - Verify: `npx vitest run tests/unit/evidence-contracts.test.ts tests/unit/evidence-package.test.ts`

## 2. 提示词拼装

- [x] 2.1 提示词加入自检清单段并更新拼装测试
  - Files: `src/main/package-prompt.ts`, `tests/unit/package-prompt.test.ts`, `tests/integration/package-prompt-ipc.test.ts`
  - Steps: 先更新 `package-prompt.test.ts`：`composePackagePrompt` 输出顺序为处理规则 → 输出模板 → `# 自检清单（输出前逐条检查）` → 视频信息 → 本块字幕证据，且含 checklist 内容；`loadPackagePrompt` 读取 `checklist.md`，缺失时返回 `PACKAGE_UNREADABLE`；更新 `package-prompt-ipc.test.ts` 夹具增加 `checklist.md` 并断言复制内容含规则、模板、自检清单、视频信息和证据。运行测试确认失败；再给 `PackagePromptParts` 增加 `checklist`、`loadPackagePrompt` 读取 `checklist.md`、`composePackagePrompt` 插入自检段；运行测试。
  - Verify: `npx vitest run tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts`
  - Depends on: 1.1

## 3. 回归与交付

- [x] 3.1 修复受规则版本/提示词内容影响的既有测试并测量提示词长度
  - Files: 无（原列 `tests/unit/task-orchestration.test.ts`、`tests/integration/subtitle-package-flow.test.ts`、`tests/integration/result-validation-flow.test.ts`、`tests/integration/portable-package.test.ts` 在全量测试中未失败，无需改动）
  - Steps: 运行全量测试定位因规则版本 `1.0.0`、旧模板标题或提示词段变化导致的失败，更新夹具/断言为 `1.1.0` 与新模板；用新规则 + 一个样例分块计算实际提示词字符数并记录；运行全量测试、lint、typecheck、make。
  - Verify: `npm test`、`npm run lint`、`npm run typecheck`、`npm run make`
  - Depends on: 1.1, 2.1
