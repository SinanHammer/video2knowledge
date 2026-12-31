# Verification

- 任务起点提交：`b564cb8`（执行段 48 开始前的最新提交）。
- 测试基线：`npm test` 58 文件 939 通过 / 3 跳过 / 0 失败（执行段 47 后，`baseline.md`，基于 `ba3312f`）；已知偶发：task-lock R2 抖动（复跑通过即视为绿）。

## 阶段 4 任务验证

- 1.1（测试先行）：`tests/unit/evidence-contracts.test.ts` 固定码清单加 `SUBTITLE_NO_TRACKS` + needsUser 断言——红灯：`getEvidenceError('SUBTITLE_NO_TRACKS')` 为 null，1 failed / 5 passed；实现：`evidence-contracts.ts` 在 `SUBTITLE_NO_AVAILABLE` 后插入 `SUBTITLE_NO_TRACKS`（needsUser: true，message「该视频未提供字幕（素材目录中没有字幕文件）。」，retryAction「请手工将该视频的字幕 .srt 文件放入素材目录后重试；MVP 不执行 ASR 转写。」，无绝对路径能过脱敏断言）；`npx vitest run tests/unit/evidence-contracts.test.ts` 6/6 通过。

- 1.2（测试先行）：`subtitle-processor.test.ts` 零候选用例（`selectSubtitle([], 'zh')` 及补 `([], 'auto')`）断言改 `SUBTITLE_NO_TRACKS`，`[enHuman], 'auto'` 用例保持 `SUBTITLE_NO_AVAILABLE`——红灯：1 failed / 8 passed；实现：`subtitle-processor.ts` `selectSubtitle` 零候选分支改 `getEvidenceError('SUBTITLE_NO_TRACKS')!`，语言不匹配分支（原 L363）不动；`npx vitest run tests/unit/subtitle-processor.test.ts` 9/9 通过。

- 2.1（测试先行）：`renderer-task-panel.test.ts` 三处测试——NO_AVAILABLE 用例补断言（`subtitle-guidance` 为 null、`.stage-action` 只 1 个）；新增 NO_TRACKS 用例（`SUBTITLE_NO_TRACKS` + `paths.source` + `getSettings` 返回 `taskRootPath: 'D:/tasks'` → 断言 `subtitle-source-path` 含 `D:/tasks/t1/source/attempt-001`、无 `subtitle-language` 下拉、无 `subtitle-guidance`、`.stage-action` 只 1 个、getSettings 被调用）；新增降级用例（panelApi 无 getSettings → 不崩、`subtitle-source-path` 为 null、通用 stage-action 文案在）——红灯：2 failed / 122 passed；实现：`task-panel.ts` 导入 `SettingsLoadResult`，`TaskDetail.paths` 加 `source?: string | null`，`TaskApi` 加可选 `getSettings?(): Promise<SettingsLoadResult>`，字幕块按 code 分派（NO_AVAILABLE 仅保留语言选择器、删除硬编码 `subtitle-guidance` span；NO_TRACKS 且 api 有 getSettings 且 paths.source 非空时渲染 `subtitle-source-path`（class `stage-path`），异步读设置成功则显示 `素材目录：{taskRootPath}/{taskId}/{source}`，失败或不 ok 则移除路径行，无 getSettings 时不渲染）；`npx vitest run tests/unit/renderer-task-panel.test.ts` 124/124 通过。

- 3.1（测试先行）：`stage-worker-pipeline.test.ts` 零候选用例——改断言前红灯：1 failed / 4 passed（实现在任务 1.2 已改输出 `SUBTITLE_NO_TRACKS`，旧断言 `SUBTITLE_NO_AVAILABLE` 失效，证明 worker 链路输出新码）；改测试名与断言为 `SUBTITLE_NO_TRACKS`；`src/worker/stage-worker.ts` L415 package 阶段守卫保持 `SUBTITLE_NO_AVAILABLE` 不动（那是 package 阶段缺 subtitle.path 的防御分支，与零候选无关）；`npx vitest run tests/unit/stage-worker-pipeline.test.ts` 5/5 通过。

## 完成前验证

- `npm test`（全量，属性式声明改动后重跑）：58 文件 942 通过 / 3 跳过 / 0 失败，退出 0（基线 939 + 本变更新增 3 个用例）。
- `npm run lint`：退出 0。此前 eslint 报 28 处 prettier 格式问题（task-panel.ts、renderer-task-panel.test.ts、evidence-contracts.ts），全部经 `npx eslint --fix` 自动修复后全绿。
- `npm run typecheck`：退出 0。此前 `exactOptionalPropertyTypes` 下测试侧 `getSettings: Mock | undefined` 无法赋给可选方法签名属性（TS2379，~50 处），先用最小复现文件确认是「方法签名属性不接受显式 undefined」的 TS 行为（即使返回类型含 `| undefined` 也如此），随后把 `TaskApi.getSettings` 从方法签名式改为属性式声明 `getSettings?: (() => Promise<SettingsLoadResult>) | undefined;`，50 处报错全部消失；复现文件已删除。调用点 `typeof api.getSettings === 'function'` 不受声明形态影响。
- 上述修复已提交：`05d6b60`（chore(lint)）。

## 规格一致性检查

检查时间：2026-12-31　轮次：第 1 轮
改动范围：`b564cb8`..`408c2f2`，共 14 个文件（6 个代码/测试 + 8 个 `.viberigor/` 规划文件）
检查方式：按规格一致性检查逐条对照（只读，未运行命令）

### 对照汇总

| 承诺来源 | 行数 | 符合 | 有问题 | 不适用 | 未核实 |
|---|---|---|---|---|---|
| 任务 | 5 | 5 | 0 | 0 | 0 |
| 需求（新增、修改） | 2 | 2 | 0 | 0 | 0 |
| 需求（删除） | — | — | 0 | 规格变更无删除小节 | — |
| 需求（改名） | — | — | 0 | 规格变更无改名小节 | — |
| 场景 | 9 | 9 | 0 | 0 | 0 |
| 设计决定 | 5 | 5 | 0 | 0 | 0 |
| 规格外行为 | — | — | 0 | — | — |

### CRITICAL

无

### WARNING

无

### SUGGESTION

无

### 未核实

无

### 逐行判定

**任务（5 行，均符合）**：1.1/1.2/2.1/3.1 已打勾，「任务验证」有通过记录（6/6、9/9、124/124、5/5）；4.1 已打勾，「完成前验证」有 `npm test` 58 文件 942 通过 / 3 跳过、lint 与 typecheck 退出 0 的记录。

**需求（2 行，均符合）**：
- 「Candidate SRT discovery and subtitle selection」：零候选分支 `subtitle-processor.ts:340` 输出 `SUBTITLE_NO_TRACKS`，语言不匹配分支保持 `SUBTITLE_NO_AVAILABLE`；`evidence-contracts.ts:160` 新码 needsUser、无 ASR 文案符合正文。
- 「Task detail displays subtitle and package state」：`task-panel.ts:3282-3316` NO_AVAILABLE 分支提供语言选择器与「选择语言后重试」；`task-panel.ts:3318` 起 NO_TRACKS 分支渲染素材目录绝对路径行（`subtitle-source-path`）且无语言选择器；retryAction 仅通用渲染一次（`subtitle-guidance` 硬编码已删，src 全目录 grep 零命中）。

**场景（9 行，均符合）**：
1. 「Chinese human subtitle wins」/ 2. 「Explicit language applies only when no Chinese subtitle exists」/ 3. 「User-placed unregistered SRT is accepted」：既有选择逻辑未改，`subtitle-processor.test.ts` 优先级用例 9/9 通过。
4. 「No .srt candidate stops the chain」：`subtitle-processor.ts:340`；测试 `subtitle-processor.test.ts` 零候选用例（断言 `SUBTITLE_NO_TRACKS` + needs_user + 无包）与 `stage-worker-pipeline.test.ts`（5/5）。
5. 「Language-mismatched candidates keep the language selection path」：语言不匹配分支未动，`subtitle-processor.test.ts` `[enHuman],'auto'` 用例保持 `SUBTITLE_NO_AVAILABLE`。
6. 「Path outside the current attempt is rejected」：发现逻辑未改，既有用例覆盖。
7. 「Subtitle missing shows language selection and manual placement guidance」：`task-panel.ts:3282-3316`；renderer NO_AVAILABLE 用例断言 `subtitle-guidance` 为 null、`.stage-action` 只 1 个。
8. 「No subtitle tracks shows the source directory without a language selector」：`task-panel.ts:3318` 起；renderer NO_TRACKS 用例断言 `subtitle-source-path` 含 `D:/tasks/t1/source/attempt-001`、无 `subtitle-language`、指引只 1 个。
9. 「Succeeded package offers explicit regeneration」：既有行为未动，renderer 既有用例覆盖。

**设计决定（5 行，均符合）**：
1. 命名 `SUBTITLE_NO_TRACKS`：`evidence-contracts.ts:160`。
2. 零候选文案（去掉「或选择字幕语言」）：`evidence-contracts.ts:160` 起，message/retryAction 与批准文案逐字一致。
3. 绝对路径由 renderer 拼装（taskRootPath + taskId + paths.source）：`task-panel.ts:3318` 起，经 `api.getSettings()` 取根路径，无主端 IPC 改动。
4. `getSettings` 作为 TaskApi 可选成员：`task-panel.ts:123` 声明（属性式 `getSettings?: (() => Promise<SettingsLoadResult>) | undefined`，因 `exactOptionalPropertyTypes` 下方法签名形式不接受测试侧显式 `undefined`，声明形态调整、语义与降级行为不变）；无 getSettings 时不渲染路径行（renderer 降级用例通过）。
5. 删除硬编码指引、指引唯一来源为错误表 retryAction：`subtitle-guidance` 已从 src 移除，`.stage-action` 计数断言 1 个。

**规格外行为**：改动范围内新增的对外可见物——`subtitle-source-path` DOM 行（场景 8 覆盖）、新错误码（需求 1 覆盖）、`TaskApi.getSettings` 与 `paths.source`（设计决定 4 / proposal 条目 4 覆盖）、`getSettings` 声明形态（内部类型，无对外行为）。无规格外行为。

### 结论

没有 CRITICAL，WARNING 0 个、SUGGESTION 0 个。本检查未运行测试，验收证据见本文件后续各节。

## 代码审查

审查者：全新上下文的子 agent（第 1 轮）；范围 `b564cb8..408c2f2`，10 个提交。

| 意见 | 来源 | 处理 |
|---|---|---|
| [SUGGESTION][引入] `src/renderer/task-panel.ts:3329-3342` NO_TRACKS 分支先渲染过渡文案「素材目录：正在读取…」，settings 失败时静默移除该行；过渡态与降级细节属产物未覆盖的对外细节，建议在 design.md/spec 补一句；依据：产物未覆盖 | 子 agent 第 1 轮 #1 | 成立（已核实 L3329 过渡文案、L3337/L3341 静默移除）；路线：只纠正文档，不改代码——design.md「Risks / Trade-offs」补一句过渡态与静默移除为已接受的行为细节；代码已有降级处理与降级用例覆盖，无需改规格 |

门禁提示：CRITICAL 0、WARNING 0、SUGGESTION 1（已按上述路线处理，无未解决项）。

审查者核对说明（摘要）：proposal 3 条验收条件实现链路完整；需保留行为（NO_AVAILABLE 语言选择器、stage-worker L415 守卫、通用渲染）均未破坏；spec delta 9 个场景均有对应分支与对准 THEN 的测试断言；design 5 项决策均落实（含 `exactOptionalPropertyTypes` 属性式声明这一已批准调整）；14 个改动文件全部在 tasks.md Files 内；baseline 已知失败不重复报告、覆盖缺口无一条对应本次改动；无安全/性能新增面，不需专项复核。
