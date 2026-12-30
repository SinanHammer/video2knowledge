---
modules: [main/task-orchestration, pipeline/settings-store, renderer/settings-panel, main/ipc]
tags: [auto-delete, per-product-type, orchestration-wiring, spec-implementation-gap, multi-select-dropdown, review-subagent-rate-limit]
problem_type: 设计
---

# 经验记录：settings-panel-enhancement

## 现象

1. 设置面板自动删除原本只有单一 `autoDeleteVideo` 布尔；改成按产物类型（视频/字幕/任务包/最终笔记）4 个独立布尔 + 多选下拉后，阶段 5 审查发现**设置能保存、实际只有视频会被删**——勾选另外三类后校验通过什么都不会发生，而 UI 文案承诺「对应产物将被删除」。
2. tasks.md（T4.1）写了要加三个 `isAutoDelete*Enabled()` 方法，但实现提交完全没有触碰 `task-orchestration.ts`；四个产物类型中只有视频在早前的 task-cleanup 变更里接线过。
3. 独立审查子 agent 因模型限流（rate limit exceeded）第二次失败。

## 根因

1. **按产物类型控制 ≠ 三份拷贝已有视频删除逻辑**：原任务的字面范围只写了「加 reader 方法」，但 approved 的 delta spec 和 UI 文案写的是「各字段控制对应产物是否被自动删除」。规格（行为承诺）与 proposal 的 What Changes（只加 reader）之间本身就存在未对齐，实现取了字面较窄的一边，于是出现「开关是谎言」的空转界面。
2. probe 类验收（AC6 只说「4 个判断方法正确读取字段」）无法捕捉「方法存在但没有任何调用方/行为」这种缺口的严重性。
3. 新增的三个删除目标（字幕文件、package 目录、notes/final.md）与视频的删除模式同构（best-effort、置空 paths、current artifact→deleted），实现本身并不难，缺的只是把 spec 承诺当 真。

## 失败的尝试

- 无（第一版即按「镜像 removeCurrentAttemptVideo」方案通过全部测试）。

## 有效的方案

- **先审查再补齐**：主执行者自查把 tasks.md、delta spec、UI 文案、实现三方对照，定位「只有 reader 没有行为」的根因；用户裁决后按 spec 补齐删除接线，而不是改文档迁就代码。
- **镜像既有模式而非发明新机制**：字幕按 `paths.subtitle` + current `kind:'subtitle'` artifacts 定位文件；任务包删 `paths.package`（`package` 目录，recursive）并重置 `package.evidenceSha256/generatedAt`；最终笔记删 `notes/final.md`（`kind:'final-note'` artifacts），**永不删除** `result/user-result.md`（用户草稿）。统一走 `resolveTaskRelativeFile` 做遍历/逃逸防护，返回值沿用 `'deleted'|'invalid'|'failed'`，调用处全部 best-effort 忽略结果。
- switch 语义对齐规格后，测试用「全开→四类全删」+「只开视频→其余保留」两条集成用例夹住行为两端。

## 验证证据

- 先红：新增用例实现前失败（四开关全开时字幕/任务包/最终笔记未被删，`expected true to be false`）。
- 后绿：`result-validation-flow.test.ts` 15/15；全量 58 文件 932 通过/3 跳过/0 失败；lint/typecheck 退出 0。
- 提交：`8eae2bf`（接线修复）、`a0bb737`（规格/文档回写）。

## 预防

- 凡是「把枚举型开关从 1 扩到 N」的需求，实现前先问：每一项对应的**行为**是否都有既有实现可挂接；只加 reader 不加行为时，必须在 spec 与 UI 文案里写明「预留，暂不生效」，否则按虚假承诺处理。
- AC 写法避免只验「方法存在」；凡是开关类验收，至少落一条「开启后行为发生/关闭后行为不发生」的端到端断言。
- 流程类开关（删除类）删完必须同步清空 paths/结构体与 artifact lifecycle，否则恢复面板或详情会引用幽灵路径；照抄同文件既有删除助手是最稳的路径。
