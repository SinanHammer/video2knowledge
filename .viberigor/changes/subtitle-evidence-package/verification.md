# 验证记录：subtitle-evidence-package

任务起点提交：963c788

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | npm test -- evidence-contracts; npm run typecheck | 5/5 通过；typecheck 退 0 | 规则镜像与资源文件一致、错误码文案无本机路径、转义与哈希稳定 |
| 1.2 | npm test -- subtitle-processor | 7/7 通过 | 发现/选择/解析/分块/路径包含性/清单哈希 |
| 1.3 | npm test -- evidence-package; npm run lint; npm run typecheck | 4/4 通过；226ms（40 分钟/5000 句段 ≤120 秒） | 7 文件、指纹、转义、verifyPackage 与性能基准 |
| 2.1 | npm test -- download-contracts; npm run typecheck | 9/9 通过 | 三阶段/五阶段常量与 STAGE_NOT_AVAILABLE 文案 |
| 2.2 | npm test -- stage-worker; npm run lint; npm run typecheck | 15/15 通过 | 新增 subtitle/package 作业与 staging 不改动既有 package/ |
| 2.3 | npm test -- subtitle-package-flow task-orchestration; npm test --maxWorkers=4; npm run lint; npm run typecheck; npm run make | 33/33 通过；全量 239/239 通过；lint/typecheck/make 退 0 | 五阶段链、同步单飞、三分支提交与版本回退、归档/swap 失败回滚 |
| 3.1 | npm test -- ipc-security; npm run lint; npm run typecheck | 10/10 通过 | `tasks:retry` 可选 `options` 白名单校验、preload 透传、origin 校验不回归 |
| 3.2 | npm test -- external-boundary task-store; npm run lint; npm run typecheck | 14/14 通过 | 字幕/任务包模块无进程与 Cookie 访问；schemaVersion 1 与未知字段透传不回归 |
| 4.1 | | | |
| 4.2 | | | |

## 规格一致性

待阶段 5 填写。

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | | | | |
| 单元 | | | | |
| 集成 | | | | |
| 兼容性回归 | | | | |
| 端到端 | | | | |
| 性能与安全 | | | | |
| 提交信息 | | | | |

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| M1–M9、S1–S11 | 阶段 2 独立工程评审第 1 轮 | 全部采纳并按推荐方案修订 `design.md` |
| N-M1、N-M2、N-S1–N-S6 | 阶段 2 独立工程评审第 2 轮 | 全部消除并修订 |
| N2-S1–N2-S4 | 阶段 2 定向复查 | 已收敛进 `design.md` 与阶段 3 规格变更 |

## QA

待阶段 5 填写。

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| AC1 | | | |
| AC2 | | | |
| AC3 | | | |
| AC4 | | | |
| AC5 | | | |
| AC6 | | | |
| AC7 | | | |
| AC8 | | | |
| AC9 | | | |
| AC10 | | | |

## 未覆盖的范围

待阶段 5 填写。

## 交付

变更说明：见 `proposal.md` 与 `design.md`。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | | |
| PR | 未执行（仅本地提交，需用户当次同意） | |
| 合并 | 未执行（仅本地提交，需用户当次同意） | |
| 发布 | 未执行（仅本地提交，需用户当次同意） | |
| 发布后验证 | 未执行 | |

本任务记下的范围外问题：无。
