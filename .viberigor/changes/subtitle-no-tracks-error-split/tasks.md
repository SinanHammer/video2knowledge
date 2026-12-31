# Tasks

## 1. 错误契约与流水线

- [x] 1.1 错误表新增 `SUBTITLE_NO_TRACKS` 并同步契约测试
  - Files: `src/shared/evidence-contracts.ts`, `tests/unit/evidence-contracts.test.ts`
  - Steps: 在 `EVIDENCE_ERROR_TABLE` 的 `SUBTITLE_NO_AVAILABLE` 项后插入 `SUBTITLE_NO_TRACKS`：`needsUser: true`，message「该视频未提供字幕（素材目录中没有字幕文件）。」，retryAction「请手工将该视频的字幕 .srt 文件放入素材目录后重试；MVP 不执行 ASR 转写。」；契约测试的固定码清单加新码，needsUser 断言覆盖新码。
  - Verify: `npx vitest run tests/unit/evidence-contracts.test.ts` 全绿。
- [ ] 1.2 零候选分支改用 `SUBTITLE_NO_TRACKS`
  - Files: `src/pipeline/subtitle-processor.ts`, `tests/unit/subtitle-processor.test.ts`
  - Steps: `selectSubtitle` 零候选分支（L340）改为 `getEvidenceError('SUBTITLE_NO_TRACKS')!`；语言不匹配分支（L363）不动；零候选测试断言改新码，`[enHuman],'auto'` 用例保持 `SUBTITLE_NO_AVAILABLE`。
  - Verify: `npx vitest run tests/unit/subtitle-processor.test.ts` 全绿。
  - Depends on: 1.1

## 2. 任务详情 UI

- [ ] 2.1 字幕失败块按 code 分派
  - Files: `src/renderer/task-panel.ts`, `tests/unit/renderer-task-panel.test.ts`
  - Steps: `TaskDetail.paths` 类型加 `source?: string | null`；`TaskApi` 加可选 `getSettings?(): Promise<SettingsLoadResult>`；字幕 `needs_user` 块按 code 分派——`SUBTITLE_NO_AVAILABLE` 保留语言选择器并删除硬编码重复指引（`subtitle-guidance` testid 的 span）；`SUBTITLE_NO_TRACKS` 不渲染语言选择器，渲染素材目录绝对路径（taskRootPath + '/' + taskId + '/' + paths.source），拿不到 taskRootPath 时不显示路径行；指引仍只由通用 retryAction 渲染一次；保留 NO_AVAILABLE 用例，新增 NO_TRACKS 用例（无 `subtitle-language` 下拉、显示素材目录路径、指引文案只出现一次）。
  - Verify: `npx vitest run tests/unit/renderer-task-panel.test.ts` 全绿。
  - Depends on: 1.1

## 3. 下游守卫回归

- [ ] 3.1 stage-worker 零候选断言改新码
  - Files: `tests/unit/stage-worker-pipeline.test.ts`
  - Steps: 测试名与断言（L150/L174）从 `SUBTITLE_NO_AVAILABLE` 改为 `SUBTITLE_NO_TRACKS`；`src/worker/stage-worker.ts` L415 的 package 阶段防御守卫保持 `SUBTITLE_NO_AVAILABLE` 不动。
  - Verify: `npx vitest run tests/unit/stage-worker-pipeline.test.ts` 全绿。
  - Depends on: 1.2

## 4. 端到端检查

- [ ] 4.1 全量回归
  - Steps: 运行测试、lint、类型检查，确认无回归。
  - Verify: `npm test`、`npm run lint`、`npm run typecheck` 全部退出 0。
  - Depends on: 1.2, 2.1, 3.1
