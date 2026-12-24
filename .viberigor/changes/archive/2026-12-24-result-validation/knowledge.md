---
modules: [result-validation, task-orchestration, renderer-task-panel, pipeline/result-processor]
tags: [result-validation, final-note, archive, rollback, bvid-anchor, userResultText]
problem_type: 缺陷
---

# 经验记录：result-validation

## 现象

完成校验与草稿流在阶段 5 审查中暴露四个结构性问题：同版本重校验或 `paths.finalNote` 缺失时，旧的 `notes/final.md` 可能被覆盖而未归档；校验失败/成功在 `result` 阶段残留 `startedAt`；渲染器只在 `running` 轮询路径验证过草稿保活；`checkDiskVersion` 用 1 MiB 上限读取最终笔记，超过上限时头部不再被核对。另有两项与规格不一致的附带问题：`tasks:get` 在无草稿时省略了声明为必填的 `userResultText`；`getTask` 路径上的 `saveUserResult` 写草稿失败时没有回滚已归档旧笔记。

## 根因

- 归档失效只相信 `task.paths.finalNote`，而磁盘上可能存在 `notes/final.md`（重校验前、回滚后、进程异常后），状态字段与文件事实不一致。
- `result` 阶段的状态清理只清了错误三字段，没有把 `startedAt`/`finishedAt` 恢复到一致语义。
- 最终笔记也参与版本校验，却复用了按结果文本设计的 1 MiB 上限读取工具；超过上限的笔记被当成不存在。
- 草稿上传的写失败分支漏调用统一回滚函数；`tasks:get` 的空值分支和共享类型不一致。

## 失败的尝试

- 初次修复 `result-processor.ts` 的 BVID 规则时保留了两段 `continue`/else 分支，产生重复花括号的语法错误；通过只运行目标单测反而暴露了它。
- 最初把 `http://` BVID 判为 `WRONG_BVID`，但设计只接受 `https://www.bilibili.com` 为锚点形式，非 https 应被忽略而不是误报为“视频号不匹配”。

## 有效的方案

- `invalidateFinalNote` 对 `paths.finalNote` 为空但磁盘存在 `notes/final.md` 的情况也走同一 `archiveFinalNoteFile` 归档并标旧 artifact `superseded`；`saveUserResult` 写失败同样 `restoreFiles`。
- `validateAndComplete` 两条分支统一 `clearStageError` + `startedAt = null`；`result` 阶段从不为 `running`。
- 新增 `readStaleFinalNoteHeader` 只读头部并区分 `missing`/`stale`/`ok`，不再受 1 MiB 上限影响；写入 `userResultText` 统一返回 `''`，与 `GetTaskResult` 对齐。
- `TaskDetail` 增加可选 `source` 字段满足设计 D5，并删除未调用的 `invalidateFinalNoteLegacy`/`restoreArchivedFinalNote`。

## 验证证据

- 全量 `npm test -- --maxWorkers=4`：25 个文件、278/278 通过；`CI=true npm test -- --maxWorkers=4` 同样 278/278；`npm run lint`、`npm run typecheck`、`npm run make` 退 0。
- 新增回归用例：同版本重校验归档旧笔记并断言 `current` artifact SHA-256；成功分支 `startedAt=null`；后台刷新（非 `running`）复用同一 `textarea` 并保留输入；超 1 MiB 旧头部笔记返回 `PACKAGE_REVISION_CHANGED`；`validateAndComplete`/`saveUserResult` 的 `result/user-result.md` 写失败回滚；重启后从新 `TaskStore`/`TaskOrchestration` 读草稿。
- 独立审查 1 CRITICAL、4 WARNING、1 SUGGESTION 全部修复并通过复跑；`tools/check-commit-msg.sh --range 415a8e3..HEAD` 通过。

## 预防

- 以磁盘事实为准校验版本类状态：在读取 `task.json` 之外补查文件存在性与头部，不存在才跳过，读取失败不应等同不存在。
- 所有“先归档再覆盖”的事务路径把回滚函数调用放进每一个写/提交失败分支；用“写失败”注入用例覆盖每个原子写步骤。
- 对声明必填的响应字段在空值分支返回固定默认值，共享类型由单一方向（服务端）保证；契约测试应断言形状而非只断言存在键。
- 锚点正则的 scheme/host 与设计口径保持同一条规则；非锚点 URL 忽略而不是报错。
