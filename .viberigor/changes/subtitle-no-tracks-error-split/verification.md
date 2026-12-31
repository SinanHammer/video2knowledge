# Verification

- 任务起点提交：`b564cb8`（执行段 48 开始前的最新提交）。
- 测试基线：`npm test` 58 文件 939 通过 / 3 跳过 / 0 失败（执行段 47 后，`baseline.md`，基于 `ba3312f`）；已知偶发：task-lock R2 抖动（复跑通过即视为绿）。

## 阶段 4 任务验证

- 1.1（测试先行）：`tests/unit/evidence-contracts.test.ts` 固定码清单加 `SUBTITLE_NO_TRACKS` + needsUser 断言——红灯：`getEvidenceError('SUBTITLE_NO_TRACKS')` 为 null，1 failed / 5 passed；实现：`evidence-contracts.ts` 在 `SUBTITLE_NO_AVAILABLE` 后插入 `SUBTITLE_NO_TRACKS`（needsUser: true，message「该视频未提供字幕（素材目录中没有字幕文件）。」，retryAction「请手工将该视频的字幕 .srt 文件放入素材目录后重试；MVP 不执行 ASR 转写。」，无绝对路径能过脱敏断言）；`npx vitest run tests/unit/evidence-contracts.test.ts` 6/6 通过。

- 1.2（测试先行）：`subtitle-processor.test.ts` 零候选用例（`selectSubtitle([], 'zh')` 及补 `([], 'auto')`）断言改 `SUBTITLE_NO_TRACKS`，`[enHuman], 'auto'` 用例保持 `SUBTITLE_NO_AVAILABLE`——红灯：1 failed / 8 passed；实现：`subtitle-processor.ts` `selectSubtitle` 零候选分支改 `getEvidenceError('SUBTITLE_NO_TRACKS')!`，语言不匹配分支（原 L363）不动；`npx vitest run tests/unit/subtitle-processor.test.ts` 9/9 通过。

- 2.1（测试先行）：`renderer-task-panel.test.ts` 三处测试——NO_AVAILABLE 用例补断言（`subtitle-guidance` 为 null、`.stage-action` 只 1 个）；新增 NO_TRACKS 用例（`SUBTITLE_NO_TRACKS` + `paths.source` + `getSettings` 返回 `taskRootPath: 'D:/tasks'` → 断言 `subtitle-source-path` 含 `D:/tasks/t1/source/attempt-001`、无 `subtitle-language` 下拉、无 `subtitle-guidance`、`.stage-action` 只 1 个、getSettings 被调用）；新增降级用例（panelApi 无 getSettings → 不崩、`subtitle-source-path` 为 null、通用 stage-action 文案在）——红灯：2 failed / 122 passed；实现：`task-panel.ts` 导入 `SettingsLoadResult`，`TaskDetail.paths` 加 `source?: string | null`，`TaskApi` 加可选 `getSettings?(): Promise<SettingsLoadResult>`，字幕块按 code 分派（NO_AVAILABLE 仅保留语言选择器、删除硬编码 `subtitle-guidance` span；NO_TRACKS 且 api 有 getSettings 且 paths.source 非空时渲染 `subtitle-source-path`（class `stage-path`），异步读设置成功则显示 `素材目录：{taskRootPath}/{taskId}/{source}`，失败或不 ok 则移除路径行，无 getSettings 时不渲染）；`npx vitest run tests/unit/renderer-task-panel.test.ts` 124/124 通过。

- 3.1（测试先行）：`stage-worker-pipeline.test.ts` 零候选用例——改断言前红灯：1 failed / 4 passed（实现在任务 1.2 已改输出 `SUBTITLE_NO_TRACKS`，旧断言 `SUBTITLE_NO_AVAILABLE` 失效，证明 worker 链路输出新码）；改测试名与断言为 `SUBTITLE_NO_TRACKS`；`src/worker/stage-worker.ts` L415 package 阶段守卫保持 `SUBTITLE_NO_AVAILABLE` 不动（那是 package 阶段缺 subtitle.path 的防御分支，与零候选无关）；`npx vitest run tests/unit/stage-worker-pipeline.test.ts` 5/5 通过。

## 完成前验证

- （待填：npm test / lint / typecheck 全量结果）

## 规格一致性检查

- （待填）

## 代码审查

- （待填）
