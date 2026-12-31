# Verification

- 任务起点提交：`b564cb8`（执行段 48 开始前的最新提交）。
- 测试基线：`npm test` 58 文件 939 通过 / 3 跳过 / 0 失败（执行段 47 后，`baseline.md`，基于 `ba3312f`）；已知偶发：task-lock R2 抖动（复跑通过即视为绿）。

## 阶段 4 任务验证

- 1.1（测试先行）：`tests/unit/evidence-contracts.test.ts` 固定码清单加 `SUBTITLE_NO_TRACKS` + needsUser 断言——红灯：`getEvidenceError('SUBTITLE_NO_TRACKS')` 为 null，1 failed / 5 passed；实现：`evidence-contracts.ts` 在 `SUBTITLE_NO_AVAILABLE` 后插入 `SUBTITLE_NO_TRACKS`（needsUser: true，message「该视频未提供字幕（素材目录中没有字幕文件）。」，retryAction「请手工将该视频的字幕 .srt 文件放入素材目录后重试；MVP 不执行 ASR 转写。」，无绝对路径能过脱敏断言）；`npx vitest run tests/unit/evidence-contracts.test.ts` 6/6 通过。

- 1.2（测试先行）：`subtitle-processor.test.ts` 零候选用例（`selectSubtitle([], 'zh')` 及补 `([], 'auto')`）断言改 `SUBTITLE_NO_TRACKS`，`[enHuman], 'auto'` 用例保持 `SUBTITLE_NO_AVAILABLE`——红灯：1 failed / 8 passed；实现：`subtitle-processor.ts` `selectSubtitle` 零候选分支改 `getEvidenceError('SUBTITLE_NO_TRACKS')!`，语言不匹配分支（原 L363）不动；`npx vitest run tests/unit/subtitle-processor.test.ts` 9/9 通过。

## 完成前验证

- （待填：npm test / lint / typecheck 全量结果）

## 规格一致性检查

- （待填）

## 代码审查

- （待填）
