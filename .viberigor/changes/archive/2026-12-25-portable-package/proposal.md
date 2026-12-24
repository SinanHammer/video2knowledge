# Proposal

## Why

前六个变更已交付应用壳、内置浏览器、`bili23` 下载、字幕证据任务包、结果校验与任务恢复，但应用的交付形态尚未收口：`forge.config.mjs` 只有 `name: 'video2knowledge'` 与 `extraResource: ['resources/processing-rules']`，没有应用图标、正式产品名和包内容边界检查；打包窗口标题/页面标题仍是英文标识 `video2knowledge`；`npm run make` 在当前离线环境因 Forge 下载 `SHASUMS256.txt` 失败，尚无离线可复现的打包验证路径；也未验证在干净 Windows 环境中从 zip 解压运行一次、以及 `bili23` 缺失时界面给出可执行指引。

本变更交付 `roadmap.md` 第 7 个变更 `portable-package`：Electron Forge Windows zip 便携构建、应用图标与产品名、包内容只含必要静态资源（含 `resources/processing-rules`）、干净 Windows 运行验收与 `bili23` 缺失指引验证。架构已确认交付形态（zip 便携包，不提供安装器和自动更新），不新增 PRD 核心能力。

## Classification

- **Type**: feature
- **Level**: L2（复杂度 C2：改动 `forge.config.mjs`、打包辅助脚本与静态图标资源、`window.ts`/页面标题等展示文案，并核对打包产物内容清单与 `bili23` 缺失提示链路；风险 R2：涉及可执行文件、asar 与 `extraResource` 打包内容，进入 `process.resourcesPath` 的资源读取路径，打包错误会直接影响全部用户，但不涉及核心状态机、用户数据删除或安全边界改写）
- 说明：`roadmap.md` 已把本变更的范围与交付形态定死，不重复追问；按推荐 L2 执行，阶段 5 仍做规格一致性检查、代码审查与完成前验证。

## What Changes

- **Windows zip 便携构建**：保持 `MakerZIP` 输出 `out/make/zip/win32/x64/<产品名>-win32-x64-0.1.0.zip`，不引入安装器、自动更新、代码签名或云发布；补充离线环境下可复现的打包验证入口（优先在 `scripts/forge.mjs`/配置中支持使用本机 Electron 缓存，不修改已有 `npm start`/`npm test` 语义；若 Forge 的 `electronZipDir` 不可直接配置，则用仓库内辅助脚本读取本机缓存 Electron zip 调用 `@electron/packager` 并生成同构 zip，同时在 `README`/验证记录说明）。
- **应用图标**：新增应用图标资源（`resources/icon.ico` 及构建用的 PNG/ICO 源或仓库内脚本可再生成），在 `forge.config.mjs` 的 `packagerConfig.icon` 与主窗口/任务栏图标处使用；不依赖网络或运行时生成。
- **产品名**：`packagerConfig.name` 保持 ASCII 可执行名与 zip 目录名（`video2knowledge`），与 `package.json` 展示名对齐；窗口标题与本地页面 `<title>` 用正式中文产品名（「video2knowledge · 视频知识速览」）；可执行文件名与 zip 名保持 ASCII 可移植（`video2knowledge`）；各展示处与配置一并断言。
- **包内容边界**：打包产物根目录只含 Electron 运行必需文件、`resources/app.asar`（主进程/preload/renderer/worker 构建产物与 `package.json` 运行依赖）与 `resources/processing-rules`（4 个 Markdown 规则文件）及必要静态资源；**不包含** `tests/`、`docs/`、`.viberigor/`、`.agents/`、`src/` 源码、`tools/`、`scripts/`、日志、`node_modules` 源码树、任何用户任务目录、Cookie/配置、真实样本或开发缓存；产物清单测试断言这些禁入项不存在、必备项存在。
- **资源解析**：主进程与打包后运行路径核对 `resources/processing-rules` 从 `process.resourcesPath` 可读（开发态从仓库 `resources/processing-rules`），缺失时给出明确错误而不是静默使用空模板。
- **`bili23` 缺失指引**：打包运行（或干净环境无 `bili23`）时，任务环境阶段失败为 `failed`，机器码 `BILI23_NOT_FOUND`（沿用既有契约与文案），界面在任务详情显示可执行指引：安装 `bili23`（`pip install bili23-downloader`）、确认 `bili23 --version` 可运行且在 `PATH` 中、登录命令 `bili23 --no-color login qr`，并提供重试入口；指引文案可读，不自动下载或安装 `bili23`。
- **干净 Windows 环境运行验收**：从 zip 解压到干净临时目录运行一次，确认窗口启动、首次选择任务根目录、创建任务、环境阶段检测到 `bili23` 缺失并显示指引；验收清单写入 `verification.md`（本机无法提供干净 Windows 虚拟机/用户本机人工步骤时，记录自动化可验证部分与待用户人工执行清单，不谎称已跑干净机）。
- **保留既有行为**：`npm start`、`npm run package`、`npm run make`（联网时）、`npm test`、`npm run lint`、`npm run typecheck` 及 337 项测试基线不回归。

## Existing Behavior To Preserve

- `settings.json`、`task.json` schemaVersion 1 与全部持久化契约、任务目录、SHA-256 清单、`package/` 结构、Cookie 边界、IPC origin 校验、单实例与恢复/取消/删除语义不变。
- 现有 337 项测试全部通过；`app://video2knowledge` 本地协议与 `window.video2knowledge` preload API 名称属于对外契约，改名需同步改测试与规格（若保留协议 host 名 `video2knowledge` 仅改展示产品名，则不改契约）。
- `resources/processing-rules` 四个 Markdown 文件内容不变（证据/任务包模板的既有规格与测试依赖它们）。
- 不新增 PRD 范围外的安装器、自动更新、云发布、遥测；不打包 `bili23` 可执行文件（属外部依赖，由用户安装）。
- 应用启动不依赖网络；不读取或导出 Cookie。

## Acceptance Criteria

1. `npm run typecheck`、`npm run lint`、`npm test -- --maxWorkers=4` 全部退 0，337 项现有基线不回归。
2. `forge.config.mjs` 配置应用图标、正式产品名与 `resources/processing-rules` 静态资源；构建产物 zip 名（`video2knowledge-win32-x64-0.1.0.zip`）与解压目录（`video2knowledge-win32-x64`）保持 ASCII 可移植并在测试中断言，zip 存在且含可执行文件、`resources/app.asar`、`resources/processing-rules/{README,instructions,output-template,checklist}.md`、应用图标资源 `resources/icon.ico`。
3. 打包产物内容清单测试断言：`tests/`、`docs/`、`.viberigor/`、`.agents/`、`src/`、`tools/`、`scripts/`、`*.log`、`node_modules` 源码树、用户任务目录、`settings.json`、`cookie.json` 等禁入项均不在 zip 与 `app.asar` 中；必需项均存在。
4. 窗口标题与本地页面 `<title>` 显示正式产品名；应用图标在主窗口与可执行文件资源中生效（自动化断言配置与文件存在，真机图标观感由用户人工确认）。
5. `process.resourcesPath` 解析 `resources/processing-rules` 的测试覆盖打包态路径与缺失时错误；开发态与打包态均能读取四个规则文件。
6. 在 `bili23` 缺失（PATH 中无 `bili23`）时，环境阶段失败为 `BILI23_NOT_FOUND`（`needsUser:false`），任务详情阶段行显示中文可执行指引（含 `pip install bili23-downloader` 安装、`bili23 --version` 验证、`bili23 --no-color login qr` 登录、点击重试），且应用不自动下载/安装 `bili23`，不读取 Cookie 内容。
7. 提供离线可复现的打包验证路径（本机缓存 Electron zip），并在 `verification.md` 记录：联网 `npm run make` 通过或离线替代验证通过、zip 产物大小、内容清单、从解压目录启动的自动化/人工结果；`README.md` 已更新当前状态、产品名、交付形态与离线打包说明（不再写“立项阶段”或首版范围外的能力）。
8. 干净 Windows 运行验收清单写入 `verification.md`：解压 zip 到干净目录、首次启动选择任务根目录、创建任务、`bili23` 缺失时显示指引、按指引安装后可重试通过；本机无法执行的部分明确标为待用户人工执行，不虚报。

## Capabilities

### New Capabilities

- `portable-package`: 应用打包交付形态——Forge Windows zip 构建与离线验证入口、产品名与图标、打包内容边界与资源解析、干净环境运行与 `bili23` 缺失指引、打包禁入项清单。

### Modified Capabilities

- `desktop-app-shell`: `Local application shell starts`（`npm run make` 的产物名与内容边界；窗口/页面标题显示正式产品名；图标配置）与打包后资源路径。
- `bili23-download`: 环境阶段 `bili23` 缺失（`ENOENT`）的稳定错误与可执行安装/登录指引文案在打包运行中保持一致。

## Source

- **Document**: `roadmap.md` 第 7 项、`prd.md` R3（下载环境检查）与「约束与依赖」、`architecture.md`「Electron Forge zip maker」与「兼容约束与已确认的决策」（首版交付 zip 便携包，不提供安装器和自动更新）。
- **Date or version**: 2026-12-24；范围已在首版拆分中确定，直接按 PRD 与 roadmap 转写，无额外追问。
- **现有事实核对**：`forge.config.mjs` 当前仅 `asar: true`、`name: 'video2knowledge'`、`extraResource: ['resources/processing-rules']`、`MakerZIP`；`resources/processing-rules/` 有 4 个 Markdown 文件；`src/renderer/index.html` `<title>video2knowledge</title>`；`window.ts` 无 `title`/`icon` 选项；`baseline.md` 记录离线 `npm run make` 因 `SHASUMS256.txt` 下载失败（已知失败），本地 Electron 缓存可用。

## Impact

- 修改 `forge.config.mjs`（`icon`、产品名、`extraResource` 复核）、`package.json`（如有展示名/脚本调整）、`src/main/window.ts`（窗口标题/图标）、`src/renderer/index.html`（`<title>`）、`README.md`（产品名/交付说明；当前仍写“立项阶段”已过时，顺带更新当前状态与离线打包说明）。
- 新增 `resources/icon.ico`（及可选 PNG 源、生成脚本）、打包内容清单验证脚本/测试（如 `tests/integration/portable-package.test.ts` 或 `tests/unit/`）、`scripts/` 辅助打包入口（如离线缓存参数）、`bili23` 缺失指引文案/测试；`verification.md` 增加干净 Windows 人工验收清单。
- 不改 `task.json`/`settings.json` 契约、任务目录或 IPC 通道；不改 `app://video2knowledge` 协议与 preload API 名称（除非阶段 2 明确论证并同步改规格与测试）。
- `bili23` 仍为外部依赖，不随包分发；`portable-package` 交付后首版 roadmap 全部变更完成。
