# VibeRigor 工程体系索引

每次开始工作按以下顺序读取；单个任务只需补读当前阶段和命中场景的文件。

1. [工程工作流执行记录](state/workflow-state.md)：先恢复当前执行段、阻塞和下一动作。
2. [项目工程规则](rules/project.md)：读取全局约束，并按其中的目录索引和专题索引补读命中的规则。
3. [工程流程](workflow/engineering.md)：按当前阶段读取前置阶段或任务流程。
4. [项目版 Engine](workflow/engine.md)：按流程中的能力选择实际安装的 Skill，并遵循自动推进和阶段确认要求。

## 流程模板

需要对应产物时使用模板，不预先创建产物文件。

| 用途 | 模板 |
|---|---|
| 验证记录 | [verification-template.md](workflow/templates/verification-template.md) |
| 经验记录 | [knowledge-template.md](workflow/templates/knowledge-template.md) |
| 架构 | [architecture-template.md](workflow/templates/architecture-template.md) |
| 测试基线 | [baseline-template.md](workflow/templates/baseline-template.md) |
| PR 描述 | [pr-template.md](workflow/templates/pr-template.md) |
| PRD | [prd-template.md](workflow/templates/prd-template.md) |
| 首版拆分 | [roadmap-template.md](workflow/templates/roadmap-template.md) |

## 项目产物

- [PRD](artifacts/project/product/prd.md)：已确认的产品目标、MVP 范围和核心需求。
- [首版拆分](artifacts/project/product/roadmap.md)：已确认的变更顺序、覆盖范围和状态。
- [架构](artifacts/project/architecture/architecture.md)：已确认的技术栈、模块、数据流、接口和兼容约束。
- [领域模型](artifacts/project/architecture/domain-model.md)：业务术语的唯一正式名称和定义。
- [测试基线](artifacts/project/context/baseline.md)：首个变更交付后的检查命令、结果和已知失败记录。

## 正式规格

按能力路径组织在 `.viberigor/specs/<能力路径>/spec.md`。

- [desktop-app-shell](specs/desktop-app-shell/spec.md)：应用壳启动、单实例、renderer 安全上下文和可重复检查。
- [application-settings](specs/application-settings/spec.md)：任务根目录验证、浏览器预设入口、持久化与损坏/未来版本恢复。
- [local-task-workspace](specs/local-task-workspace/spec.md)：BV/URL 本地规范化、七阶段任务记录、去重、列表和重启恢复。

## 已归档变更

- [project-skeleton](changes/archive/2026-12-23-project-skeleton/proposal.md)：工程骨架与本地任务链路（已归档，正式规格已同步）。

## 接入清单

- [manifest.json](manifest.json)：目标 Agent、实际路径、受管文件哈希和接入版本。
