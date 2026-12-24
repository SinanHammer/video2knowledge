# 变更沉淀：subtitle-evidence-package

## 模块与职责

- `src/shared/evidence-contracts.ts`：规则文本唯一权威、`PACKAGE_RULES_VERSION`、错误码表、`isSubtitleLanguage`、`escapeCueText`、`canonicalJson` 与 `computeEvidenceFingerprint`；`resources/processing-rules/` 为同源可读镜像，由测试断言一致并由 Forge 打包。
- `src/pipeline/subtitle-processor.ts`：仅在 `current` attempt 内递归发现 `.srt`（含路径包含性与清单哈希校验）、按中文人工→中文 AI→指定语言人工→指定语言 AI→其他选择、SRT 解析为带 `T<ep2>-<seq6>` cue ID 的有序句段、600 秒非空时间桶分块。
- `src/pipeline/evidence-package.ts`：在 staging 生成固定 7 文件 `package/`、逐行转义不可信 cue 文本、逐项 SHA-256 校验与 `verifyPackage`。
- `src/shared/download-contracts.ts` / `src/worker/stage-worker.ts`：五阶段 `Bili23JobRequest`/`Bili23JobOutcome` 与 `subtitle`/`package` worker 作业；`package` 只写 `<taskDir>/package-next-<pid>`，编排负责提交。
- `src/main/task-orchestration.ts`：五阶段自动链、同步单飞、语言偏好、产物差集、`package` 唯一提交点（首次/同指纹/版本变更三分支）、目录级 swap 与失败回滚、旧 `notes/final.md` 归档与 `manual`/`result` 重置。
- `src/main/ipc.ts` / `src/preload/index.ts`：`tasks:retry` 可选 `options.subtitleLanguage` 与白名单校验，origin 校验不变。
- `src/renderer/task-panel.ts`：五阶段中文状态与 `startedAt`、字幕与任务包详情、语言选择器和 `.srt` 手工放置指引、`package` 成功态的“重新生成任务包”按钮。

## 标签

`subtitle` `srt` `evidence-package` `cue-id` `chunk` `sha256` `version-rollback` `staging-swap` `untrusted-text` `single-flight`

## 经验与注意事项

- 目录级 swap 必须在归档旧 `notes/final.md` 之后执行：归档失败返回 `PACKAGE_ARCHIVE_FAILED`、swap 失败回滚并返回 `PACKAGE_WRITE_FAILED`，两者都不递增 `packageRevision`，保证“归档成功 ⇔ 新证据提交”。
- 同步单飞要在第一个 `await` 之前置位 `busy`，`runFrom()` 用 `finally` 释放，避免所有早退路径泄漏 lane。
- `evidenceSha256` 覆盖 `{rulesVersion, bvid, episodeNumber, title, uploader, durationSeconds, subtitlePath, subtitleType, language, cues, chunks}`，不含 `generatedAt`；同指纹重复生成必须保持 `revision`/`generatedAt`/结果不变。
- `material` 重试淘汰 `package` 类 `current` artifact 并重置 `subtitle`/`package`，但不归档旧笔记；失效统一延后到 `package` 版本变更分支。
- `bili23 3.0.0` 的 `--subtitle srt` 附件 `_process_extras` 是占位实现：MVP 必须允许在当前 attempt 内手工放入未登记 `.srt` 并登记入链，无字幕停在 `needs_user`，不执行 ASR。
- 字幕文本一律只作纯文本数据；`evidence.json` 保留原文，`evidence/CHUNK-*.md` 单行化并转义 `\ [ ] ` + '#' + ' < >'，防止伪造 cue 锚点或 Markdown 结构。
- Windows 上 `npm test` 默认 22 workers 偶发 5s 超时，全量回归用 `npm test -- --maxWorkers=4` 稳定通过。

## 相关产物

- 规格：`.viberigor/specs/subtitle-evidence-package/spec.md`、`.viberigor/specs/bili23-download/spec.md`
- 验证：`.viberigor/changes/archive/2026-12-24-subtitle-evidence-package/verification.md`（含 AC1–AC10 证据与人工验收清单 8 项）
- 测试基线：`.viberigor/artifacts/project/context/baseline.md`
