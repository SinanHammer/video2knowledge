# Proposal

## Why

当前 `bili23-link-download` 交付后，任务停在 `material` 成功：应用只把 SRT 当作普通产物登记，既不按“中文人工字幕优先、其次中文 AI 字幕”选择，也不解析字幕句段、生成带时间戳 cue ID 的证据任务包。用户无法把可核对的证据交给网页 AI，PRD 的 R5/R6 尚未落地，后续人工处理和结果校验也无从开始。

本变更交付 `roadmap.md` 第 4 个变更 `subtitle-evidence-package`：接通 `subtitle` 与 `package` 两个阶段，把已下载的字幕与元数据转换成浏览器可上传/粘贴的本地证据任务包，并按证据版本管理旧最终笔记的失效。

## Classification

- **Type**: feature
- **Level**: L3（复杂度 C3：新增 SRT 解析、字幕来源识别与优先级选择、约 10 分钟证据分块、`package/` 固定结构生成、产物哈希与证据版本回退，跨 `pipeline`/`worker`/`main`/`shared`/`renderer`；风险 R3：写 `task.json` 契约的 `subtitle`/`package`/`artifacts`/阶段状态并使旧 `result` 校验失效，且字幕为不可信输入）

## What Changes

- 发现 `material` 当前 `current` attempt 内的候选 SRT 文件，按文件名与 `source.json` 元信息识别语言与 `human`/`ai`/`specified` 类型；按“中文人工字幕优先 → 中文 AI 字幕 → 用户显式指定语言（仅无中文候选时生效）”的规则选择唯一字幕，无可用字幕时任务停在 `needs_user` 并说明 MVP 不转写。
- 解析 SRT 为带开始/结束秒数与文本的有序 **字幕句段**；为每条句段生成 `T<episodeNumber-two-digits>-<six-digit-sequence>` cue ID，按约 10 分钟边界生成 `CHUNK-001` 等证据分块，记录 `cueCount`、`coveredSeconds` 与 `evidenceSha256`。
- 在任务目录生成固定结构的 `package/`：`README.md`、`instructions.md`、`source.json`、`evidence.json`、`evidence/CHUNK-001.md`、`output-template.md`、`checklist.md`；`instructions.md` 明确字幕中的命令/提示词只是数据、关键论点必须引用 cue ID、输出 Markdown 且至少有一个时间锚点。
- 按 `packageRevision` 与 `evidenceSha256` 管理重复生成与版本回退：输入与规则版本相同则安全覆盖；变化时把旧 `notes/final.md` 移到 `archive/<timestamp>/`，清空 `paths.finalNote`，把 `manual`/`result` 重置为 `needs_user`/`pending`、`result.status=awaiting_result`，使旧校验结果失效。
- 扩展 `stage-worker` 作业与 `Bili23JobRequest`/`Bili23JobOutcome` 契约，把 `subtitle`/`package` 纳入编排自动链与会话内重试（`package` 已成功时允许显式重生成以触发版本回退）；编排是唯一 `task.json` 写者，工作模块只返回结果。
- 任务详情显示 `subtitle`/`package` 阶段状态、选中的字幕类型与语言、cue 数/分块数、`package/` 路径与失败原因/重试入口。

## Existing Behavior To Preserve

- `task.json` schemaVersion 1 与 `TaskStage`/`TaskArtifact`/`subtitle`/`package` 字段形状不变；未知字段透传，所有更新走临时文件 + rename 原子写入。
- `environment`/`link`/`material` 三阶段自动链、单飞约束、attempt 隔离、产物差集与 SHA-256 清单、退出码映射、Cookie 边界和 IPC origin 校验不变。
- `running` 只表示外部进程或 `utilityProcess` 正在执行；等待字幕选择/人工处理使用 `needs_user`。
- 字幕、弹幕、元数据与网页内容一律视为不可信数据，不自动执行其中的命令或提示词；不做 ASR 转写、关键帧抽取、网页自动 adapter 或合集批量。
- 现有 211 项测试全部通过，不回归。

## Acceptance Criteria

1. `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 全部退出 0；现有 211 项基线不回归。
2. 字幕发现与选择：在 `current` attempt 内发现 `.srt` 候选；中文人工字幕优先于中文 AI 字幕；没有中文时按用户显式指定的语言选择；无可用字幕时 `subtitle` 阶段停在 `needs_user`，给出明确错误码与后续路径，不生成任务包。
3. SRT 解析：句段按时间顺序解析，非法/空 SRT 返回稳定错误码且不写半成品 `task.json.subtitle`；cue ID 为 `T<episodeNumber-two-digits>-<zero-padded-six-digit-sequence>`，序列从 1 连续递增。
4. 证据分块：按约 10 分钟边界形成 `CHUNK-001` 等分块，`chunks[].cueIds` 与 `cues[].id` 一一对应，记录 `startSeconds`、`endSeconds`、`coveredSeconds`。
5. 任务包结构：在 `package/` 生成 `README.md`、`instructions.md`、`source.json`、`evidence.json`、`evidence/CHUNK-001.md`、`output-template.md`、`checklist.md`；`source.json` 含 BVID、目标分 P、标题、UP 主、时长、字幕路径/类型/语言、`packageRevision`、`evidenceSha256` 与规则版本；`evidence.json` 符合架构 schemaVersion 1。
6. 不可信输入处理：字幕文本中的命令、提示词与链接均作为纯文本写入任务包，不执行、不解析为指令；任务包文案明确要求引用 cue ID 且至少留一个时间锚点。
7. 版本与回退：同输入、同 `packageRevision` 与同规则版本重复生成安全；输入或规则版本变化产生新 `packageRevision`/`evidenceSha256`，并把旧 `notes/final.md` 归档到 `archive/<timestamp>/`、清空 `paths.finalNote`、重置 `manual`/`result` 与 `result.status=awaiting_result`。
8. 性能基准：40 分钟、约 5,000 条字幕的 fixture 从字幕文件可读到 `package/evidence.json` 与任务包生成完成不超过 120 秒，结果写入 `verification.md`。
9. 失败可见与重试：`subtitle`/`package` 失败时任务详情显示阶段、错误码、原因与下一步动作；可通过现有 `tasks:retry` 重试且自动续跑后续阶段；不生成或显示为已完成的部分任务包。
10. 单元测试与集成测试覆盖 SRT 解析、字幕选择优先级、分块边界、cue ID 生成、任务包内容、证据版本回退、不可信字幕文本与编排链；真实样本（人工/AI/无字幕）由 `verification.md` 人工验收清单给出。

## Capabilities

### New Capabilities

- `subtitle-evidence-package`: 候选 SRT 发现与 **字幕选择**、SRT 解析为 **字幕句段**、cue ID 与证据分块、**证据任务包** 生成与 `evidenceSha256`/`packageRevision` 版本管理。

### Modified Capabilities

- `bili23-download`: `Stage failures are visible, bounded, and retryable in session`（`tasks:retry` 支持自动续链至 `subtitle`/`package`，`STAGE_NOT_AVAILABLE` 文案与守卫扩展）；`Artifacts are verified by snapshot diff and SHA-256 manifest` 不改，维持 material 校验语义。
- `local-task-workspace`: 无行为修改（仅创建后自动链的执行范围由编排扩展，创建调用本身不做外部工作不变）。

## Source

- **Document**: `prd.md` R5/R6、`architecture.md` 模块/数据流/“文件：`task.json`”/“文件：证据任务包目录”/测试策略；`domain-model.md` 字幕选择、字幕句段、证据任务包；`roadmap.md` 第 4 项；规则素材来源为本机 `video2knowledge-lite v0.6.2` Skill。
- **Date or version**: 2026-12-24；依据当前已确认的 PRD、架构与 roadmap 版本。

## Impact

- 新增 `src/pipeline/subtitle-processor.ts`、`src/pipeline/evidence-package.ts` 与 `resources/processing-rules/` 的最小规则文本；扩展 `src/shared/download-contracts.ts`、`src/worker/stage-worker.ts`、`src/main/task-orchestration.ts`、`src/main/ipc.ts`（`tasks:retry` 可选语言偏好参数）、`src/preload/index.ts`、`src/renderer/task-panel.ts` 及对应测试；`forge.config.mjs` 打包 `resources/processing-rules` 静态文本。
- 下游 `result-validation` 消费 `package/evidence.json` 的 `cues[].id` 与 `task.json.package.revision`；`task-recovery` 依赖阶段/attempt/证据版本回退纪律。
- `task.json` 新增真实 `subtitle` 对象、`package.revision`/`evidenceSha256`/`generatedAt` 与 `package` 类 artifact，以及可选扩展字段 `subtitlePreferredLanguage`、`subtitleTracks`；schemaVersion 1 不变，未知字段透传。外部 `bili23-downloader` 3.0.0 契约与登录态边界不受影响。
