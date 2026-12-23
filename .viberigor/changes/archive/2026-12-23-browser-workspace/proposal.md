# Proposal

## Why

当前应用只有本地任务骨架：用户不能在应用内登录 DeepSeek、元宝等网页 AI，也不能人工上传证据任务包或查看登录态是否保留。没有内置浏览器，后续“人工处理”和结果粘贴链路无法走通，用户只能切到系统浏览器，登录态与本地任务割裂。

本变更交付 `roadmap.md` 第 2 个变更 `browser-workspace`：在主窗口内提供独立浏览器面板，按 hostname 隔离持久化站点档案，支持预设入口、自定义 HTTPS 地址和清除单个站点档案，不自动抓取页面结果。

## Classification

- **Type**: feature
- **Level**: L3（复杂度 C3：新增 Electron `WebContentsView` 视图管理、远端安全边界、IPC 通道、站点档案会话与界面面板，跨 main/preload/renderer/shared 多模块；风险 R3：远端页面属于不可信内容，涉及登录态隐私、非 HTTPS 拒绝、profile 清除与任务数据隔离）

## What Changes

- 在主窗口内保留本地任务面板，新增独立“浏览器”面板承载远端 `WebContentsView` 和工具栏（站点条目、地址输入、当前站点、清除档案）；不使用远端页面替换本地任务界面。
- 管理远端 `WebContentsView`：禁用 Node integration，启用 context isolation 与 sandbox，不向远端页面暴露任何 preload API，阻止非 HTTPS 导航与新窗口。
- 提供两个不可删除的预设入口 `deepseek`（`https://chat.deepseek.com`）和 `yuanbao`（`https://yuanbao.tencent.com`），并展示 `settings.json` 中持久化的自定义站点条目。
- 提供自定义 HTTPS 地址输入；用户可选择“记住此站点”使其持久化到 `settings.browserEntries`（唯一 id、label、url），未勾选时仅本次浏览、不写入 settings。架构文档中“自定义地址只用于当前浏览，不写入 browserEntries”的说法将由用户确认后同步修订。
- 站点档案按 `persist:v1:<hostname>` 隔离持久化；同一 hostname 共用档案，应用重启后保留登录态。应用不读取、导出或写入 Cookie 内容到任务目录或日志。
- 提供按单个 hostname 清除站点档案的操作；清除只影响对应站点的持久化登录态，不改动 `settings.json` 或任务文件。
- 新增受信任窄 IPC（`browser:open`、`browser:openCustom`、`browser:clearProfile` 及其必要的浏览器状态查询/隐藏视图能力），preload 只暴露白名单方法；远端页面不获得任何 API。

## Existing Behavior To Preserve

- 现有本地任务界面（设置入口、任务根目录、新建任务、任务列表、七阶段详情、损坏/升级恢复）与 `settings.json`、`task.json` 的 schemaVersion 1 兼容；未知字段透传。
- 现有 `app://video2knowledge` 本地协议、IPC sender origin 校验、单实例锁（`app.exit(0)`、最小化 restore→focus）和 `contextIsolation/sandbox/nodeIntegration` 默认值保持不变。
- 现有设置损坏/未来版本恢复流程、任务去重、canonical URL 规则、七阶段初始 `pending` 和本地依赖边界检查保持不变。
- `project-skeleton` 交付的 `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 命令与测试基线保持不变。

## Acceptance Criteria

1. `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 全部退出 0；现有 59 项基线不回归。
2. 应用窗口保留本地任务面板；用户可在独立浏览器面板选择 DeepSeek 或元宝入口，远端页面在 `WebContentsView` 中加载，主窗口本地界面不被远端内容替换。
3. 远端 `WebContentsView` 的 `webPreferences` 为 `nodeIntegration: false`、`contextIsolation: true`、`sandbox: true`；远端页面无 preload API，尝试 `window.require`/`window.electron` 均不可用（测试或静态断言）。
4. `browser:open` 仅接受已配置 `browserEntries` 中的 `entryId`；未知 entryId 返回稳定错误码，不创建视图。
5. `browser:openCustom` 仅接受解析后的 `https:` URL，并拒绝 `file:`、`http:`、`javascript:`、无法解析的 URL 及空输入，返回稳定错误码；打开后使用 `persist:v1:<hostname>` partition。
6. 自定义 HTTPS 地址默认不写入 `settings.json`；当用户勾选“记住此站点”时，该地址持久化到 `browserEntries`（不覆盖默认 deepseek/yuanbao，重复 hostname 或已有条目按定义去重），重启后仍可见；未勾选时重启后不出现。
7. 预设 DeepSeek 与元宝条目不可删除；`settings.json` 持久化的自定义条目在重启后保留。
8. 按 hostname 清除站点档案：清除 `persist:v1:<hostname>` 后对应站点登录态失效（测试验证 partition 清除调用与状态），清除一个 hostname 不影响其他 hostname 的档案，不改动 `settings.json` 或任务文件。
9. 远端视图拒绝非 HTTPS 导航（包括页面内跳转、链接到 `http:`/`file:` 等）和 `window.open` 新窗口，不在应用内打开其他非预期窗口。
10. 站点档案数据按 hostname 隔离，应用重启后登录态保留（使用 Electron `persist:v1:` partition 语义与测试验证，真实登录由用户人工验收）。
11. 现有本地任务创建、详情、设置恢复与任务存储测试全部保持通过；新增 IPC 与浏览器逻辑有对应单元/集成测试，且不读取或导出 Cookie 内容到任务目录或日志。
12. 现有提交信息 hook 继续生效；新增文件不含 Cookie、Token 或其他凭据。

## Capabilities

### New Capabilities

- `browser-workspace`: 主窗口内独立浏览器面板、远端 WebContentsView 安全边界、预设/自定义 HTTPS 入口、按 hostname 隔离的站点档案与清除档案。

### Modified Capabilities

- `application-settings`: `Default browser entries are persisted` 新增自定义 HTTPS 条目可选持久化到 `settings.browserEntries` 的行为（原需求块保留，补充自定义条目持久/临时语义）。

## Source

- **Document**: `roadmap.md` 第 2 个变更、`prd.md` R7/R8/R12（部分）和 `architecture.md` 的浏览器工作区、站点档案、`settings.json`、IPC 契约。
- **Date or version**: 2026-12-23；PRD 提交 `69717abe53269510b4538de476a04bca702b8a00`，架构提交 `dacf95df43df20ca11fe2b5745429a10078cc273`，roadmap 提交 `229cdde32ded2a72e14b8ef4b1fea0ad696f366d`。
- **Added by clarification**: 用户确认浏览器工作区作为主窗口内独立面板；`browser:clearProfile(hostname)` 仅清除单个 hostname；自定义 HTTPS 地址可选择“记住此站点”持久化或仅临时浏览（需在阶段 2 同步修订架构文档相应措辞）。

## Impact

- 新增 `src/main/browser-workspace.ts`（或同等模块）、共享浏览器契约类型、preload 白名单方法、renderer 浏览器面板与 CSS；修改 `src/main/ipc.ts`、`src/main/window.ts`、`src/preload/index.ts`、`src/renderer/app.ts` 及测试。
- 扩展 `settings.json` 的 `browserEntries` 可含用户自定义条目；保持 schemaVersion 1 与未知字段透传，不破坏现有已保存设置。
- 只影响主窗口本地界面与 `persist:v1:<hostname>` 站点档案；不修改任务目录、不调用 `bili23`、不读取 Cookie 内容、不做自动 DOM 抓取。
- 需同步修订 `architecture.md` 中关于自定义地址不入 `browserEntries` 的句子（阶段 2 确认）；后续 `result-validation`、`task-recovery` 依赖本变更的浏览器状态与入口。
