# Proposal

## Why

当前任务停在本地骨架：创建后七个阶段全部 `pending`，应用不检查 `bili23` 环境、不解析链接元数据，也不下载视频与字幕。没有这条链路，后续字幕、任务包、浏览器人工处理都无从开始，用户只能脱离应用手工运行下载器。

本变更交付 `roadmap.md` 第 3 个变更 `bili23-link-download`：接通“环境检查 → 链接解析 → 素材下载”三段外部执行链路，把外部 `bili23` 3.0.0 的解析与下载能力纳入任务编排，让环境与下载失败可见、可重试。不读取 Cookie，不做字幕选择与任务包。

## Classification

- **Type**: feature
- **Level**: L3（复杂度 C3：新增 `src/external` 外部 CLI 调用与退出码映射、environment/link/material 三阶段编排、attempt 目录与产物差集校验、preload/renderer 失败展示，跨 main/pipeline/shared/renderer 多模块；风险 R3：外部进程执行并驱动任务核心链路，写入 `task.json` 公共契约的 stages/artifacts，涉及凭据存在性预检边界）

## What Changes

- 新增 `src/external/` 模块：`bili23 --version` 版本探测；`bili23 --no-color config path` 取父目录判断同级 `cookie.json` 是否存在（只判断存在性，不读取内容）；`parse --json` 与 `download --non-interactive` 调用封装，以及退出码 0/3/4/5/6/7/8/9/70 到应用错误码与下一步动作的映射。
- 编排 environment/link/material 三个阶段：推进 `task.json` 阶段状态（`running` 只表示外部进程执行中；等待用户扫码登录用 `needs_user`），成功后写链接元数据与产物清单。
- material 阶段下载到独立 attempt 目录 `<taskDir>/source/attempt-001`：调用前后快照差集扫描新增文件，逐项校验存在且可读，并把路径、类型、SHA-256、大小写入 `task.json.artifacts`（`current`/`partial` 生命周期）；失败 attempt 标 `partial`，重试创建 `source/attempt-002` 等新目录，不混用旧 attempt。
- 支持 `b23.tv` 短链：创建任务前用临时 `bili23 parse` 探测展开为规范化 URL，探测失败显示应用级错误且不创建任务目录（修改 `local-task-workspace` 相关需求，见 Capabilities；阶段 2 门禁确认规格修订范围扩至四条需求）。
- 任务详情展示 environment/link/material 的阶段状态、错误码、原因与下一步动作，并提供失败阶段的重试入口（假设：本变更的重试指应用运行中的失败阶段重试；崩溃后跨重启“从失败阶段继续”属第 6 个变更 `task-recovery`）。
- 新增受信任窄 IPC（环境检查、解析/下载执行与重试；任务详情读取沿用现有通道），preload 只暴露白名单方法。
- **不做**：字幕选择与解析（下一变更）、任务包生成、崩溃后自动恢复执行、Cookie 读取/导入/导出、多分 P 与合集批量、绕过登录风控。

## Existing Behavior To Preserve

- BV 号与完整 URL 的本地规范化规则及输入拒绝集保持不变（`EMPTY_INPUT`、av 号、非法 host、多 `p`、非正 `p` 等，见 `src/pipeline/canonical-url.ts` 与 `tests/unit/canonical-url.test.ts`）；仅 `b23.tv` 短链从拒绝改为探测展开。
- `canonicalUrl` 去重、七阶段初始 `pending`、任务列表排序与损坏/未来版本处理按 `.viberigor/specs/local-task-workspace/spec.md` 不变；“任务创建不做外部工作”的边界继续成立（`tests/integration/external-boundary.test.ts`）。
- `task.json` schemaVersion 1、`TaskStage`/`TaskArtifact` 形状与未知字段透传保持不变（`src/shared/task-schema.ts`）；成功阶段幂等，重复写不改变产物。
- 浏览器面板、settings 恢复流程、IPC sender origin 校验、单实例锁、`app://` 本地协议不受影响；`npm test` 现有 134 项基线不回归。

## Acceptance Criteria

1. `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 全部退出 0；现有 134 项基线不回归。
2. 环境探测：`bili23 --version` 输出匹配 `bili23 <semver>` 并记录版本；`bili23 --no-color config path` 取父目录判断同级 `cookie.json` 是否存在，只判断存在性、不读取文件内容；`bili23` 缺失、版本不符、凭据未配置分别返回稳定错误码与下一步动作（安装指引 / `bili23 --no-color login qr` 指引 / 重试）。
3. 解析：`bili23 --no-color parse "<canonicalUrl>" --json` 成功后 `task.json` 写入标题、UP 主、时长与目标分 P（episodeNumber/bvid），link 阶段 `succeeded`；退出码 4 或 JSON 不可解析时 link 阶段 `failed` 并返回稳定错误码，不写入半成品元数据。
4. `b23.tv` 短链在创建任务前经临时 `bili23 parse` 探测展开为规范化 URL；探测成功照常创建任务，探测失败显示应用级错误码且不创建任务目录；BV 号与完整 URL 的本地规范化行为不变。
5. 下载：目标分 P 调用 `bili23 --no-color download "<canonicalUrl>" -o <taskDir>/source/attempt-001 --non-interactive --episodes <N> --video-quality 80 --subtitle srt --metadata nfo`，只处理目标分 P，不扩大到其余分 P 或合集，不下载弹幕/封面；产物写入独立 attempt 目录。
6. 产物校验：以调用前后快照差集确定新增文件，逐项校验存在且可读，并写路径、类型、SHA-256、大小到 `task.json.artifacts`（`current`）；差集为空或任一产物不可读时 material 阶段 `failed`、产物标 `partial`，不进入后续阶段。
7. 退出码映射：0 成功；3 用户取消；4 解析失败；5 需要登录（`needs_user` + “运行 `bili23 --no-color login qr`” 指引）；6 网络错误；7 磁盘不足；8 FFmpeg 缺失；9 配置错误；70 其他——各自映射稳定错误码与 retryAction；非零退出不得静默成功。
8. 失败可见：environment/link/material 任一失败时，任务详情显示阶段、错误码、原因与下一步动作；`running` 只表示外部进程执行中，等待用户登录使用 `needs_user`，不把等待误报为失败。
9. 失败重试：应用运行中可对失败阶段重试；material 重试创建 `source/attempt-002` 新目录，已有成功 attempt 继续有效；只有校验成功的 attempt 才把 `paths.source` 指向它并写产物哈希。（假设：跨重启“从失败阶段继续”属 `task-recovery`，本变更不实现自动恢复。）
10. Cookie 边界：应用不读取、导入、显示或导出 Cookie 内容，仅以 `cookie.json` 存在性作为凭据预检；代码、日志与任务产物不含 Cookie 内容。
11. 阶段状态、attempt、artifacts 与时间戳的更新原子写入 `task.json`（schemaVersion 1、未知字段透传）；应用重启后已完成阶段与失败原因仍可见，但不自动恢复执行。
12. 版本探测、凭据预检、parse、download、退出码映射、差集扫描与 `task.json` 更新均有单元/集成测试（伪造 `bili23` 脚本与固定 fixture），不依赖真实网络或真实登录态；现有依赖边界测试继续通过。

## Capabilities

### New Capabilities

- `bili23-download`: 外部 `bili23` 环境探测与凭据存在性预检、链接解析元数据落盘、目标分 P 下载到独立 attempt 目录、产物差集扫描与 SHA-256 清单、退出码映射与失败重试。

### Modified Capabilities

- `local-task-workspace`: `Supported video identifiers are normalized locally`（新增 `b23.tv` 短链经临时探测展开）、`Unsupported or ambiguous inputs are rejected`（`b23.tv` 不再返回 `UNSUPPORTED_SHORT_LINK`，探测失败返回链接/环境错误码）、`Task scaffold performs no external work`（创建调用不做外部工作，创建后的阶段执行属编排行为；阶段 2 门禁确认新增）、`Task creation writes the initial seven-stage record`（场景以创建返回记录为准的时序限定；阶段 2 评审 R2 折入）。

## Source

- **Document**: `roadmap.md` 第 3 个变更、`prd.md` R1/R2/R3/R4/R11（部分）、`architecture.md` 下载适配与“命令行：bili23”契约（`--version`、`config path`、`parse --json`、`download --non-interactive` 与退出码 0/3/4/5/6/7/8/9/70）。范围已在首版拆分确定，直接按 PRD 与 roadmap 写提案，未新增追问。
- **Date or version**: 2026-12-23；依据当前已确认的 PRD、架构与 roadmap 版本。

## Impact

- 新增 `src/external/`（bili23 探测/调用/退出码映射）；阶段编排落点（`src/main` 或 `src/pipeline`）在阶段 2 设计确定；扩展 `src/shared/` 错误码与契约、preload 白名单方法、renderer 任务详情阶段状态与重试；修改 `src/main/ipc.ts`、`src/main/task-orchestration-seed.ts` 及对应测试。
- `task.json` 将写入真实元数据（title/uploader/duration/bvid）、attempt 产物清单与阶段时间戳；契约形状不变；后续 `subtitle-evidence-package` 消费 `paths.source` 与 `artifacts`，`task-recovery` 依赖本变更的阶段/attempt 纪律。
- 外部依赖 `bili23-downloader` 3.0.0（本机已安装）：命令、输出与退出码按架构已核对契约适配，升级时须重新验证；网络下载耗时不计入本地处理性能预算。
- 测试用伪造 `bili23` 脚本与固定 fixture 覆盖各命令与退出码，不依赖真实网络与真实登录；真实 GUI 的重试入口与失败展示由用户人工验收。
