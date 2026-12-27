# Proposal

## Why

当前内置网页提示词只把 v0.6.2 Skill 的最小子集放进任务包：`instructions.md` 仅 5 条底线规则，`output-template.md` 是简化的「视频知识笔记」模板，`checklist.md` 没有拼进提示词，且 `instructions.md` 让 AI 阅读未随提示词提供的 `source.json`/`evidence.json`/`evidence/*.md`。用户在网页 AI 中实测输出效果差：内容泛泛、缺少主题结构、案例与论证，访谈/教程等内容类型没有适配，也没有全局总结与自检要求。

用户明确：当前主要使用网页 AI，不走「直接上传 Skill 到网页」，而是把内置提示词升级为**适配网页的 v0.6.2 完整 Skill 内容**，保持现有分块复制与人工粘贴边界。

## Classification

- **Type**: feature（升级任务包提示词规则/模板内容与规则版本）
- **Level**: L2（C2/R2）。改动任务包规则文本与版本号，不改 IPC、`task.json`、`source.json`/`evidence.json` 结构、浏览器安全边界或分块算法；旧任务需重新生成任务包后生效。

## What Changes

1. **任务包规则内容升级为适配网页的 v0.6.2 完整版**：
   - 更新 `instructions.md`：写入全局知识建模、内容类型 × 阅读目标路由（内嵌 `report-profiles` 完整规范）、通用内容总结 + 专业知识分析双层编译、写作与证据规范、交付前语义复核；去掉依赖本地 Python 的脚本步骤（`env_check`、`multisource`、`render_evidence`、`check_delivery`、ASR/抽帧），改写为网页 AI 可执行的等效要求或明确不可用说明。
   - 更新 `output-template.md`：替换为 v0.6 模板（`视频标题｜知识总结`、通用内容总结、专业知识分析、输入与覆盖说明）。
   - 更新 `checklist.md`：改为网页版交付自检清单，并拼进每块提示词。
   - 更新 `README.md` 与 `PACKAGE_RULES_MIRROR`、`resources/processing-rules/*.md` 保持一致。
2. **提示词拼装**：`composePackagePrompt` 输出包含处理规则（含知识编译规范与报告路由）、输出模板、自检清单、视频信息、本块字幕证据；不再引用未提供的 `source.json`/`evidence.json`/`evidence/*.md`。
3. **阅读目标默认自动路由**：默认「系统学习」，由网页 AI 根据内容自动识别内容类型；不加界面模式选择。
4. **规则版本升级**：`PACKAGE_RULES_VERSION` 从 `1.0.0` 升到 `1.1.0`；新生成或重新生成的任务包使用新规则。
5. **BREAKING**：已生成的 `rulesVersion: 1.0.0` 旧任务包在校验结果时会因版本不一致失败，需在任务面板点击「重新生成任务包」后继续；不自动迁移旧任务包。
6. 规格同步：修改 `subtitle-evidence-package` 的任务包内容需求与 `browser-workspace` 的提示词复制内容需求。

## Existing Behavior To Preserve

- 任务包固定文件清单（`README.md`、`instructions.md`、`output-template.md`、`checklist.md`、`source.json`、`evidence.json`、`evidence/CHUNK-*.md`）与 `source.json`/`evidence.json` 字段结构不变；manifest 哈希校验不变。
- 600 秒时间桶分块与 cue ID、转义规则不变。
- 提示词栏复制、推进、完成态、「重来」交互不变；`packagePrompt:get` / `clipboard:write` 通道与错误码不变。
- 只写系统剪贴板，不注入远端页面、不操作 DOM、不自动发送。
- 结果校验与最终笔记头不变（cue ID、时间锚点、BV/分 P、时长、`packageRevision`/`evidenceSha256`）。
- 每块提示词仍只包含当前任务当前块的字幕证据，不包含其他任务数据。

## Acceptance Criteria

1. 新任务包四个规则文件为网页适配完整版：`instructions.md` 包含全局建模、内容类型路由、双层编译、写作与证据规范、语义复核；`output-template.md` 为 v0.6 模板；`checklist.md` 为网页版自检清单；不包含可执行的 Python 脚本命令或本地绝对路径。
2. 复制任意分块的提示词依次包含处理规则（含知识编译与报告路由）、输出模板、自检清单、视频信息、本块字幕证据；不再出现 `source.json`/`evidence.json`/`evidence/*.md` 等未提供文件引用。
3. 提示词写明默认「系统学习」与自动内容类型路由；不新增界面选择。
4. `PACKAGE_RULES_VERSION` 为 `1.1.0`，`resources/processing-rules/*.md` 与 `PACKAGE_RULES_MIRROR` 内容一致，启动资源校验通过。
5. 重新生成旧任务包后 `source.json.rulesVersion` 更新为 `1.1.0`、提示词为新版；旧任务包未重新生成时结果校验返回 `PACKAGE_VERIFY_FAILED` 且提示重新生成任务包。
6. 相关单测与全量测试、`npm run lint`、`npm run typecheck`、`npm run make` 通过。

## Capabilities

### Modified Capabilities

- `subtitle-evidence-package`: 修改 `Evidence package contains seven fixed files with escaped cue lines`（规则/模板/自检清单内容与规则版本升级为网页适配 v0.6.2 完整版）。
- `browser-workspace`: 修改 `Package prompts are composed locally and copied to the clipboard`（复制提示词包含完整网页版规则、模板、自检清单、视频信息与当前块证据）。

## Impact

- 规则与版本：`src/shared/evidence-contracts.ts`（`PACKAGE_RULES_VERSION`、`PACKAGE_RULES_MIRROR`）、`resources/processing-rules/README.md`、`instructions.md`、`output-template.md`、`checklist.md`。
- 提示词拼装：`src/main/package-prompt.ts`（拼接自检清单等，按需调整视频信息/段落标题）。
- 受影响测试：`tests/unit/evidence-contracts.test.ts`、`evidence-package.test.ts`、`package-prompt.test.ts`、`app-resources.test.ts`、`renderer-browser-panel.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`portable-package.test.ts`、`subtitle-package-flow.test.ts`、`result-validation-flow.test.ts`、`task-orchestration.test.ts` 中涉及规则版本/规则内容的断言。
- 规格：`.viberigor/specs/subtitle-evidence-package/spec.md`、`.viberigor/specs/browser-workspace/spec.md`。
- 旧任务包（`rulesVersion 1.0.0`）结果校验失效，需重新生成任务包；不涉及 IPC、`task.json` schema、设置或外部服务变化。
