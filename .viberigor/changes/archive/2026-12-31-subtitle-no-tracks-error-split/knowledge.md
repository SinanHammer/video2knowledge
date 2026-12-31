---
modules: [pipeline/subtitle-processor, renderer/task-panel, shared/evidence-contracts]
tags: [error-code-split, SUBTITLE_NO_TRACKS, duplicate-rendering, exactOptionalPropertyTypes, error-table, renderer-path-assembly]
problem_type: 增强
---

# 经验记录：subtitle-no-tracks-error-split

## 现象

字幕阶段"素材目录中没有 .srt 文件"（零候选）与"有候选但语言不匹配"共用 `SUBTITLE_NO_AVAILABLE`，UI 对两种情况都渲染语言选择器，用户被引导去做无效操作（没有候选，选什么语言都没有用）；同时 NO_AVAILABLE 分支里硬编码的指引文案与错误表 `retryAction` 的通用渲染重叠，同一指引被渲染两次。

## 根因

- 错误码语义粒度过粗：一个 code 对应两种性质不同的失败（无候选 vs 有候选不匹配），而错误表结构不支持同码多文案，UI 也没有按 code 分派的机制，只能"一刀切"渲染语言选择器 + 指引。
- 指引文案有两个来源（硬编码 L3284-3289 + 错误表通用渲染 L3233-3239），删掉硬编码后指引唯一来源才是错误表。

## 失败的尝试

- 复用旧码 + 文案分支：错误表结构不支持同码多文案，且 `stage-worker.ts` L415 的 package 阶段守卫会歧义。
- 把 `getSettings` 声明为可选方法签名 `getSettings?(): Promise<SettingsLoadResult>`：`exactOptionalPropertyTypes` 下可选方法签名属性拒绝显式 `undefined`，约 50 处测试报 TS2379。
- 主端 `tasks:get` 补绝对路径字段：改动面更大，renderer 本可取全部所需信息。

## 有效的方案

- **按性质分码**：零候选 → 新码 `SUBTITLE_NO_TRACKS`（文案只讲"手工放 .srt 后重试；MVP 不执行 ASR"）；有候选不匹配 → 保持 `SUBTITLE_NO_AVAILABLE` + 语言选择器。错误码即 UI 分派条件，renderer 按 `stage.code` 走不同分支。
- **renderer 拼装绝对路径**：`taskRootPath`（来自 `api.getSettings()`）+ `/` + `taskId` + `/` + `detail.paths.source`（`paths.source` 是相对路径 `source/attempt-NNN`），不新增 IPC。
- **可选方法用属性式声明**：`getSettings?: (() => Promise<SettingsLoadResult>) | undefined;`——`exactOptionalPropertyTypes` 下属性式可接受显式 `undefined`，调用点 `typeof api.getSettings === 'function'` 判断不受影响。
- **指引唯一来源是错误表**：删掉 NO_AVAILABLE 分支硬编码指引，通用渲染保证只出现一次。
- **保留防御分支**：`stage-worker.ts` L415 守卫维持 `SUBTITLE_NO_AVAILABLE` 不动（审查确认是有意保留，非遗漏）。

## 验证证据

- 契约测试 6/6、零候选分支 9/9、renderer 分派 124/124、stage-worker-pipeline 5/5。
- 全量 `npm test` 58 文件 942 通过 / 3 跳过 / 0 失败；`npm run lint`、`npm run typecheck` 退出 0。
- 阶段 5 规格一致性 0 问题；代码审查 CRITICAL 0 / WARNING 0 / SUGGESTION 1（过渡态文案，已在 design.md「Risks」记录为已接受的行为细节）。
- 提交链：`c4f7091` → `c627d12` → `367c821` → `39f84c0` → `e47e510` → `c71d1f5` → `f2b6a9b` → `05d6b60` → `408c2f2` → `a816cff`（审查入表）→ `db73995`（规格同步）。

## 预防

- 一个错误码只对应一种用户可执行的下一步；失败性质不同（无对象 vs 对象不匹配）时必须分码，不要试图用一个码 + 条件文案覆盖，UI 分派会失控。
- UI 指引文案只允许来自错误表 `retryAction` 的通用渲染，禁止在分支里硬编码第二份。
- `exactOptionalPropertyTypes` 项目里给 TaskApi 等可选方法加字段时，直接写属性式 `prop?: (() => T) | undefined`，不要写方法签名形式，否则会大面积 TS2379。
- renderer 展示路径时优先"拿现成数据拼装"（settings + 相对路径），不要为了一个展示字段加 IPC。
