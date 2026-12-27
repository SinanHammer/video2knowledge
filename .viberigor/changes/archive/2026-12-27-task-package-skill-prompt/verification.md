# 验证记录：task-package-skill-prompt

任务起点提交：6e678fc

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/evidence-contracts.test.ts tests/unit/evidence-package.test.ts`（实现前） | 3 failed | 新增断言先失败：版本仍为 `1.0.0`、规则缺新章节、模板缺 v0.6 结构 |
| 1.1 | `npx vitest run tests/unit/evidence-contracts.test.ts tests/unit/evidence-package.test.ts`（实现后） | 11 passed | 版本 `1.1.0`、镜像一致、新规则/模板/清单断言通过 |
| 2.1 | `npx vitest run tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts`（实现前，临时换回旧 `package-prompt.ts`） | 4 failed | 旧实现缺自检清单段、未读 `checklist.md`，新断言失败 |
| 2.1 | `npx vitest run tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts`（实现后） | 12 passed | 拼装顺序为规则 → 模板 → 自检清单 → 视频信息 → 本块证据；缺 `checklist.md` 返回 `PACKAGE_UNREADABLE` |
| 3.1 | `npm test` | 43 files / 473 passed / 3 skipped | 全量回归无新增失败 |
| 3.1 | `npm run lint`、`npm run typecheck` | 退出 0 | Prettier 格式已修正后复跑通过 |
| 3.1 | `npm run make` | 成功生成 `out/make` | 先关闭运行中的 `out/video2knowledge-win32-x64/video2knowledge.exe`（锁定 `app.asar`）后成功 |
| 3.1 | 提示词长度测量（`resources/processing-rules` + 40 分钟 5000 cue 样例首块） | 规则 4528 + 模板 731 + 清单 432 + 视频信息约 300 + 首块字幕 70343 ≈ 76k 字符 | 固定规范约 6k 字符；即使最大样例块也在剪贴板 1 MB 上限内 |
| 审查修复 | `npx vitest run tests/unit/evidence-contracts.test.ts tests/integration/package-prompt-ipc.test.ts tests/integration/result-validation-flow.test.ts tests/unit/renderer-task-panel.test.ts tests/unit/result-contracts.test.ts` | 5 files / 62 passed | 审查意见 W1/W2/S3/S4 的回归测试：旧规则版本包返回带「重新生成任务包」文案的 `PACKAGE_VERIFY_FAILED`，重新生成后 `rulesVersion` 为 `1.1.0` 且可校验通过；提示词夹具含视频信息与 cue 行并断言写入剪贴板；四个规则文件均无禁用词与绝对路径 |
| 审查修复 | `npm test` | 43 files / 475 passed / 3 skipped | 修复后全量回归通过；并行运行期间 `tests/unit/task-lock.test.ts` 的 R2 计时用例曾偶发失败（`expected 'corrupt' to be 'occupied'`），该文件不在本次改动范围，属存量计时敏感测试，`--maxWorkers=1` 与随后默认并发复跑均通过 |
| 审查修复 | `npm run lint`、`npm run typecheck` | 退出 0 | 修复后复跑 |
| 审查修复 | `npm run make` | 成功生成 `out/make` | 先关闭运行中的应用后复跑 |

## 规格一致性

检查时间：2026-12-27　轮次：第 1 轮
改动范围：6e678fc..501b1e0，共 12 个文件
检查方式：按规格一致性检查逐条对照

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 3 | 3 | 0 | 0 | 0 |
| 需求（新增、修改） | 2 | 2 | 0 | 0 | 0 |
| 需求（删除） | 0 | 0 | 0 | 0 | 0 |
| 需求（改名） | 0 | 0 | 0 | 0 | 0 |
| 场景 | 9 | 9 | 0 | 0 | 0 |
| 设计决定 | 6 | 6 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

### CRITICAL

无

### WARNING

无

### SUGGESTION

无

### 未核实

无

### 结论

没有 CRITICAL，WARNING 0 个、SUGGESTION 0 个。本检查未运行测试，验收证据见本文件后续各节。

审查修复后复核（2026-12-27）：修复仅将 `PACKAGE_VERIFY_FAILED` 中文消息补充为包含「重新生成任务包后再校验结果。」并补齐测试，未改变规格场景与对外契约，上述结论不变。

## 回归验证

失败项逐个对照测试基线，标明是新增还是历史遗留。

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run lint`、`npm run typecheck` | 退出 0 | 0 | 0 |
| 单元 | `npm test`（43 files，修复后复跑） | 475 passed / 3 skipped | 0 | 0 |
| 集成 | `npm test`（含 `package-prompt-ipc`、`subtitle-package-flow`、`result-validation-flow`） | 全量通过 | 0 | 0 |
| 兼容性回归 | `tests/unit/renderer-browser-panel.test.ts`、`app-resources`、`portable-package-config`、`result-contracts`、`result-processor` | 46 passed | 0 | 0 |
| 端到端 | `npm run make` 成功；jsdom 渲染测试与 IPC 集成测试替代真实浏览器 | 通过（未做真实浏览器验证） | 0 | 0 |
| 性能与安全 | 提示词长度测量约 76k 字符（<1 MB 剪贴板上限）；`package-prompt-ipc` 未授权 sender 拒绝、剪贴板大小校验通过 | 通过 | 0 | 0 |
| 提交信息 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range 6e678fc..HEAD` | 退出 0 | 0 | 0 |

- 受管工程文件：`node .agents/skills/vr-onboard/scripts/manifest.mjs verify` 报告 `.viberigor/rules/project.md`、`.viberigor/artifacts/project/architecture/architecture.md` 与 manifest 不一致；这两个文件不在本次提交范围内，属于既有差异，未修改。
- 测试基线无已知失败；本轮无新增失败。并行运行期间 `tests/unit/task-lock.test.ts` 的存量计时用例 `re-reads a corrupt lock once so a lock completed by a concurrent writer is not deleted (R2)` 偶发失败 2 次，单文件运行、`--maxWorkers=1` 全量运行与随后默认并发运行均通过；本次未改动该文件。

## 审查

检查时间：2026-12-27　范围：`6e678fc..501b1e0`（`src/`、`tests/`、`resources/`）
检查方式：全新上下文子 agent（`vr-code-review`，会话 `ses_d499f242fffeS3kBrzSNtviSBU`）只读审查，结论 CRITICAL 0、WARNING 2、SUGGESTION 3。

| 意见 | 来源 | 处理 |
|---|---|---|
| [WARNING][引入] `src/shared/result-contracts.ts:141-147`、`src/main/task-orchestration.ts:1064-1067`：旧任务包 `rulesVersion` 不一致返回 `PACKAGE_VERIFY_FAILED` 时只返回 `message`，渲染层显示 `${code}: ${message}`，原消息「证据任务包文件缺失或哈希校验不通过。」未提示重新生成任务包，与 AC5 不符 | 子 agent 第 1 轮 #1 | 成立，只纠正实现。先在 `tests/integration/result-validation-flow.test.ts` 增加「重新生成任务包」文案断言并让 `tests/unit/renderer-task-panel.test.ts` 断言失败分支展示该文案；把 `RESULT_ERROR_TABLE.PACKAGE_VERIFY_FAILED.message` 改为「证据任务包文件缺失、哈希校验不通过或规则版本已过期，请重新生成任务包后再校验结果。」；回归测试 `rejects an old-rules package with regenerate guidance and accepts it after regeneration`、`detects corrupted evidence packages before writing`、`shows regenerate guidance when result validation rejects an old package`；已修复，提交 `6038f65` |
| [WARNING][引入] `tests/integration/package-prompt-ipc.test.ts:120-129,196-216`：夹具 `CHUNK-001.md` 只有标题，未断言视频信息、规则版本、cue 行与剪贴板写入，任务 2.1 要求未完全覆盖 | 子 agent 第 1 轮 #2 | 成立，只纠正实现。夹具补 `- [T01-000001] 00:00:00 --> 00:00:05 示例字幕一` 等 cue 行；断言提示词含 v0.6 模板标题、自检清单、`- 标题：示例`、`规则版本 1.1.0`、`第 1/2 块：CHUNK-001` 与 cue 行，并调用 `clipboard:write` 断言写入内容；回归测试 `returns the composed prompt and writes it to the clipboard for a valid chunk`；已修复，提交 `6038f65` |
| [SUGGESTION][引入] `tests/integration/result-validation-flow.test.ts:634-651`：缺少旧任务包 `source.json.rulesVersion = '1.0.0'` 分支及重新生成后 `rulesVersion` 为 `1.1.0` 的测试 | 子 agent 第 1 轮 #3 | 已修复。新增 `rejects an old-rules package with regenerate guidance and accepts it after regeneration`，构造 `1.0.0` 指纹与 `source.json`，断言校验被拒且提示重新生成，`retryStage(taskId, 'package')` 后 revision 递增、`rulesVersion` 为 `1.1.0`，重新校验通过 |
| [SUGGESTION][引入] `tests/unit/evidence-contracts.test.ts:45-58`：禁用词只检查 `instructions.md`，建议覆盖四个规则文件并断言无本地绝对路径 | 子 agent 第 1 轮 #4 | 已修复。改为遍历 `PACKAGE_RULES_MIRROR` 四个文件逐项断言禁用词，并断言不含盘符/UNC/`/Users/`、`/home/`、`/tmp/` 等绝对路径；`ships web-adapted complete v0.6.2 rules, template and checklist` 通过 |
| [SUGGESTION][引入] `.viberigor/changes/task-package-skill-prompt/tasks.md:21`：任务 3.1 的 Files 列出四个实际未改动的测试文件 | 子 agent 第 1 轮 #5 | 已修复。任务 3.1 Files 改为「无」并注明四个原列文件在全量测试中未失败、无需改动 |

## QA

未做真实浏览器验证：目标环境无浏览器自动化工具。用以下自动化测试替代主要路径：
- `tests/unit/package-prompt.test.ts`：提示词拼装顺序（规则 → 模板 → 自检清单 → 视频信息 → 本块证据）、缺 `checklist.md` 返回 `PACKAGE_UNREADABLE`、未执行字幕文本。
- `tests/integration/package-prompt-ipc.test.ts`：受信 origin 读取分块提示词并写入剪贴板（断言含 v0.6 模板、自检清单、视频信息、规则版本、cue 行与剪贴板内容）、未授权 origin 拒绝、非法参数/越界/缺失任务/剪贴板大小校验。
- `tests/unit/renderer-browser-panel.test.ts`：提示词栏渲染、逐块复制推进、完成态与「重来」、单块复制、错误展示（46 passed 的兼容性回归集合之一）。
- `tests/unit/renderer-task-panel.test.ts`：结果校验失败（含旧规则包 `PACKAGE_VERIFY_FAILED`）时界面展示「重新生成任务包」指引。
- `tests/integration/result-validation-flow.test.ts`：损坏包与旧规则版本包校验失败、重新生成后 `rulesVersion` 更新为 `1.1.0` 并通过校验。
- `npm run make`：生成新打包 zip，应用可构建。

## 验收条件

对应 `proposal.md` 的验收条件，逐条给出证据。

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| 1. 新任务包四个规则文件为网页适配完整版，无 Python 脚本命令或本地绝对路径 | `tests/unit/evidence-contracts.test.ts`「ships web-adapted complete v0.6.2 rules, template and checklist」通过；`tests/unit/evidence-package.test.ts` 断言写入的 `instructions.md`/`output-template.md`/`checklist.md`；规则文件含知识加工、报告路由、双层编译、写作规则、语义复核与不可信数据边界，不含 `python`/`.py`/`source.json`/`evidence.json`/`evidence/*.md` 等 | 通过 |
| 2. 复制任意分块提示词依次包含处理规则、输出模板、自检清单、视频信息、本块字幕证据，不再出现未提供文件引用 | `tests/unit/package-prompt.test.ts` 断言五段顺序与内容；`tests/integration/package-prompt-ipc.test.ts` 断言 `packagePrompt:get` 返回的提示词含规则、v0.6 模板标题、自检清单、`- 标题：示例`、`规则版本 1.1.0`、当前块 `CHUNK-001` 与 cue 行，并断言 `clipboard:write` 写入同一提示词 | 通过 |
| 3. 提示词写明默认「系统学习」与自动内容类型路由，不新增界面选择 | `instructions.md` 含「默认自动」「系统学习」「内容类型」「阅读目标」及两张路由表；`tests/unit/evidence-contracts.test.ts` 断言含「系统学习」「内容类型」「阅读目标」；本次未改渲染层或 IPC 接口（渲染层仅复用既有错误文案显示） | 通过 |
| 4. `PACKAGE_RULES_VERSION` 为 `1.1.0`，资源镜像一致，启动校验通过 | `tests/unit/evidence-contracts.test.ts` 断言版本与逐文件镜像；`tests/unit/app-resources.test.ts` 通过；`npm test` 全量通过 | 通过 |
| 5. 重新生成旧任务包后 `rulesVersion` 更新为 `1.1.0`；旧任务包校验返回 `PACKAGE_VERIFY_FAILED` | `src/main/task-orchestration.ts:1273-1289` 校验 `source.rulesVersion !== PACKAGE_RULES_VERSION` 返回 `PACKAGE_VERIFY_FAILED`；`tests/integration/result-validation-flow.test.ts`「rejects an old-rules package with regenerate guidance and accepts it after regeneration」覆盖旧包被拒且消息含「重新生成任务包」、重新生成后 `rulesVersion: '1.1.0'`、revision 递增且重新校验通过；`tests/unit/renderer-task-panel.test.ts` 断言失败分支界面展示该指引；`tests/unit/evidence-package.test.ts` 断言新包 `rulesVersion: '1.1.0'`；任务面板已有 `package-regenerate` 入口（`renderer-task-panel.test.ts` 覆盖） | 通过 |
| 6. 相关单测与全量测试、lint、typecheck、make 通过 | `npm test` 43 files / 475 passed / 3 skipped（修复后复跑）；`npm run lint`、`npm run typecheck` 退出 0；`npm run make` 成功 | 通过 |

## 未覆盖的范围

- 真实浏览器/网页 AI 粘贴生成效果未人工验收；需用户用新打包版打开任务、点击「重新生成任务包」，复制分块提示词到 DeepSeek/元宝验证输出质量。
- 旧任务包（`rulesVersion 1.0.0`）的真实任务目录重新生成流程未做 GUI 人工操作；由现有任务面板入口和集成测试覆盖的版本回退逻辑保障。

## 交付

变更说明：内置任务包提示词升级为适配网页 AI 的完整 v0.6.2 Skill 规范（知识加工、内容类型 × 阅读目标路由、默认「系统学习」自动路由、通用内容总结 + 专业知识分析双层编译、写作与证据规范、交付前语义复核、v0.6 输出模板与自检清单），去掉 Python 脚本与未提供文件引用；规则版本升到 `1.1.0`。升级后旧任务包（规则版本 `1.0.0`）在结果校验时会返回 `PACKAGE_VERIFY_FAILED`，请在任务面板点击「重新生成任务包」后继续使用；旧最终笔记会按既有版本回退分支归档。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已完成 | 规格同步报告：`subtitle-evidence-package` 合并 1 条 MODIFIED 需求并新增「Web-adapted rules, template and checklist are complete」场景；`browser-workspace` 合并 1 条 MODIFIED 需求（复制内容含完整规则、v0.6 模板、自检清单、视频信息与当前块证据）。无退役、无 TBD Purpose。已更新 `.viberigor/specs/subtitle-evidence-package/spec.md`、`.viberigor/specs/browser-workspace/spec.md`，并回写 `.viberigor/artifacts/project/product/prd.md` 的 R6/R8 |
| PR | 未做 | 用户未明确同意推送/开 PR |
| 合并 | 未做 | 同上 |
| 发布 | 未做 | 本地 `npm run make` 已产出新 zip，未发布 |
| 发布后验证 | 未做 | 待用户重启新打包版并人工验收 |

本任务记下的范围外问题：无。
