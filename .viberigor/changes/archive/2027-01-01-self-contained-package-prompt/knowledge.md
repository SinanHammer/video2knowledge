---
modules: [main/package-prompt, renderer/browser-panel]
tags: [self-contained-prompt, chunk-id-validation, clipboard-limit, prompt-composition, backward-compatibility]
problem_type: 架构
---

# 经验记录：self-contained-package-prompt

## 现象

浏览器面板「复制指令」/「一键注入」在网页 AI 场景下只注入一条短启动指令，要求用户先手动上传整个 `package/` 目录（含 `SKILL.md`、`references/`、`scripts/`），网页 AI 再按指令读取已上传文件。用户明确否定这种依赖手动上传和脚本执行的网页 AI 用法，要求所有处理所需信息都在注入内容里。

## 根因

- 上一变更 `package-full-skill-single-prompt` 为「支持文件/代码执行的 AI」把任务包补成完整 Skill 镜像并把提示词收缩为单条短启动指令，但网页 AI 文本输入框并不一定能上传目录、也不执行 Python 脚本，短指令缺少规则/模板/清单与字幕证据时 AI 无法完成加工。
- 提示词拼装把同样的规则按分块重复拼装曾导致体积随分块数膨胀，因此改为按 `package/` 自身文件一次性拼装全部规则 + 全部分块，既自包含又不重复规则 N 次。
- `chunk.id` 原实现只校验路径归属（`path.resolve` 后是否落在 `package/evidence/` 下），空串、`.`、`..`、路径分隔符与控制字符仍可能进入提示词标题行或引路径；标题行注入会破坏固定顺序结构。

## 失败的尝试

- 没有尝试在顶部说明中改动 `resources/processing-rules` 的「本块」措辞：规则正文属于共享资源并被完整性校验哈希覆盖，改动会强制所有 `1.2.0` 任务包重新生成；最终改为在提示词顶部 `# 本次输入说明` 中统一口径，并显式覆盖规则正文里的「不是完整视频」「不要假装读过其他分块」「本块不是全片覆盖」「未提供的分块」等直接禁令，说明这些表述仅指已提供全部分块之外无其他分块。
- 没有用 `existsSync` 静默回退资源目录或缺失分块，避免掩盖打包资源缺失或损坏；所有缺失/非法输入统一返回 `PACKAGE_UNREADABLE`。

## 有效的方案

- `loadPackagePrompt(packageDir, chunkIndex)` 仍校验 `chunkIndex` 并按 `evidence.json.chunks` 读取全部 `evidence/<chunk.id>.md`，从任务包自身读取 `instructions.md`、`output-template.md`、`checklist.md`、`source.json`（不读 `SKILL.md`/`references/`/`scripts/`），固定顺序拼装 `# 本次输入说明` → 三份规则全文 → `# 视频信息` → `# 全部字幕证据（共 N 块）`。
- 任意合法 `chunkIndex` 返回同一提示词，仅 `chunkId`/`chunkCount` 随参数和包变化；IPC 层非正/非整数仍返回 `INVALID_CHUNK`，`loadPackagePrompt` 非整数/越界返回 `CHUNK_OUT_OF_RANGE`，保留既有错误码与调用方契约。
- `PACKAGE_RULES_VERSION` 保持 `1.2.0`，`package/` 完整 Skill 文件与 21 文件结构不变；既有 `1.2.0` 任务包无需重新生成即可获得新提示词；`1.1.0` 旧包仍可读出自包含提示词但结果校验仍 `PACKAGE_VERIFY_FAILED` 要求重新生成。
- 新增 `isValidChunkId` 拒绝空串、`.`/`..`、`/`/`\`、Windows 非法字符与控制字符（`<= 0x1f`、`0x7f`），与路径归属校验共同防止越界与标题行注入。
- 超长不截断：完整提示词超过 1,000,000 UTF-8 字节时由既有剪贴板/注入通道返回 `CLIPBOARD_TOO_LARGE`，面板显示稳定错误码并保持按钮可重试；不拆分、不丢字幕。
- 面板仅替换提示文案（`SELF_CONTAINED_PROMPT_HINT`），复制/注入调用次数、`clear` 状态机、不自动发送边界不变。

## 验证证据

- 定向测试 `tests/unit/package-prompt.test.ts`、`tests/integration/package-prompt-ipc.test.ts`、`tests/unit/renderer-browser-panel.test.ts` 共 59 项通过；含真实 `resources/processing-rules` 三份规则拼装、真实超 1 MB 完整提示词经 `packagePrompt:get` 后剪贴板/注入均返回 `CLIPBOARD_TOO_LARGE` 且无写入/粘贴、空/嵌套/反斜杠/换行 chunk id 返回 `PACKAGE_UNREADABLE`。
- 全量 `npm test`：62 文件 994 passed / 4 skipped；`npm run lint`、`npm run typecheck` 退出 0；`npm run make` 退出 0，产物 `video2knowledge-win32-x64-0.1.2.zip` 158,866,517 字节（SHA-256 `8beb69394e397dadd1bdaef03aa8a4491f01509a4ab31aa90d4630f66c137881`）；`VIDEO2KNOWLEDGE_PACKAGING=1 npx vitest run tests/integration/portable-package.test.ts` 3 passed / 1 skipped。
- 规格一致性中曾怀疑 `verifyPackage` 未校验 `source.json.videoTitle`，核对后确认实际入口是 `TaskOrchestration.verifyPackageIntegrity`（`src/main/task-orchestration.ts:3129-3130`，已有 `tests/integration/task-orchestration.test.ts:2826` 覆盖非字符串返回 `PACKAGE_VERIFY_FAILED`），属误报，无需改代码。

## 预防

- 修改 `resources/processing-rules` 正文前评估提示词顶部说明是否能覆盖，避免因共享资源哈希导致既有任务包被迫重新生成。
- 任何会进入提示词标题或文件路径的外部标识（如 `chunk.id`）必须同时做字符白名单与路径归属校验，并补非法字符用例（空串、分隔符、控制字符）。
- 验证规格中「某校验缺失」结论前，先确认实际调用入口与已有测试，避免误报（本次 `verifyPackage` vs `verifyPackageIntegrity`）。
- 共享文件提交继续按路径限定，阶段 5/6/7 文档与代码分开提交，归档提交保留历史。
