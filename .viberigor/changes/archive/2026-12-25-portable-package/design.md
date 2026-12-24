# Design

## Context

- 架构已确认交付形态：Electron Forge `MakerZIP` 输出 Windows 便携 zip，不做安装器和自动更新（`architecture.md`「Electron Forge zip maker」「兼容约束与已确认的决策」）；`app://video2knowledge` 协议 host 与 `window.video2knowledge` preload API 属于对外契约，本变更不改名。
- 当前事实核对：
  - `forge.config.mjs`：`packagerConfig: { asar: true, name: 'video2knowledge', extraResource: ['resources/processing-rules'] }`，`makers: [new MakerZIP({})]`；`package.json` 无 `dependencies` 与 `productName`。Forge 默认 ignore 只有 `/out/` 与 lockfile，未显式排除 `tests/`、`docs/`、`.viberigor/`、`.agents/`、`tools/`、`scripts/`、`*.log`。
  - 既有 zip 实测（`task-recovery` 阶段用本地 Electron 缓存 zip 经 `@electron/packager` 生成，`out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`）：77 个条目，根目录只有 Electron 运行时文件 + `video2knowledge.exe`，`resources/` 下只有 `app.asar`（15 个条目：`.vite/build/{main,preload,worker,download-contracts-*}.cjs`、renderer 产物、`package.json`）与 `processing-rules/` 四个文件；asar 中未出现 `tests`/`docs`/`src`/`.viberigor` 等。这是当前 `prune` 后无运行依赖的结果，需用显式 `ignore` 与产物清单断言让边界可回归。
  - `@electron-forge/plugin-vite` 的 `resolveForgeConfig`（`VitePlugin.js:256-275`）：若用户未设置 `packagerConfig.ignore`，插件注入 `(file) => !file.startsWith('/.vite')`（即只保留 `/.vite`）；用户若设置 `ignore`，插件打印警告并原样保留用户函数。`@electron/packager` 的 `copy-filter.js:58-60`：`ignore(file)` 返回 `true` 表示忽略；`file` 是归一化后的绝对路径片段（以 `/` 开头，如 `/package.json`、`/.vite/build/main.cjs`）；`common.js:114-121` 的 `validateElectronApp` 要求复制后的 `resources/app/package.json` 存在（否则报 `Application manifest was not found`）。**注意**：插件默认 ignore 会把 `/package.json` 判为忽略，Forge 的 `package.js` 在 `afterCopy` 阶段用 `readMutatedPackageJson` + `writeJson` 把 `package.json` 写回 `buildPath`（`package.js:7732` 附近），所以 `package.json` 由 Forge 自己写回，不依赖 packager 复制；但我们的自定义 ignore 仍应**允许** `/package.json`（`^/package\.json$`）以便 `validateElectronApp` 在包创建阶段通过，且 Forge 后续会重写为去 devDependencies 的版本。
  - `@electron/packager` 支持 `electronZipDir`（目录下含 `electron-v<ver>-win32-x64.zip` 即跳过下载，`packager.js` `getElectronZipPath`）；Forge `package.js` 的 `packageOpts = { asar: false, overwrite: true, ignore: [/^\/out\//g], quiet: true, ...forgeConfig.packagerConfig, dir, arch, platform, ... }` 会把 `packagerConfig.electronZipDir` 透传给 packager；`isValidProcessedOptions` 不拒绝未知键。本机缓存 `%LOCALAPPDATA%/electron/Cache/c2aad34434acbffb06318138c20482c4532e30f5e9d9a8bf9a1e7937e1073288/electron-v45.8.2-win32-x64.zip` 存在。**任务 1.1 用真实 `npm run make` 实测**。
  - `src/renderer/index.html` `<title>video2knowledge</title>`；`src/main/window.ts` `new BaseWindow({ width: 1280, height: 800, show: false })` 无 `title`；`electron.d.ts:4382` `BaseWindowConstructorOptions.icon`、`:4496` `title`；网页 `<title>` 会覆盖窗口 `title` 选项（`electron.d.ts:4493-4496`），两处须同值。运行代码不直接读磁盘 `resources/processing-rules`（规则镜像在 `src/shared/evidence-contracts.ts` 的 `PACKAGE_RULES_MIRROR`，由 `tests/unit/evidence-contracts.test.ts` 断言与 `resources/processing-rules/` 四个文件一致）。
  - `src/shared/download-contracts.ts` 已有 `BILI23_NOT_FOUND`：`message: '未找到 bili23 命令行工具。'`，`retryAction: '安装 bili23（pip install bili23-downloader）并确认命令行可运行 bili23 --version 后重试。'`；`ENOENT` 映射为 `BILI23_NOT_FOUND`（`bili23-client.ts:328`）；UI 在任务阶段行用 `textContent` 渲染 `stage.retryAction`（`task-panel.ts:387-391`，单行）；登录指引为 `运行 bili23 --no-color login qr 登录后重试。`。
  - `@electron/get` 无缓存时访问 GitHub 下载 Electron zip 与 `SHASUMS256.txt`（离线失败，`baseline.md` 已知失败 #1）；本机缓存存在。`node_modules/cross-zip` 是 `@electron-forge/maker-zip` 的传递依赖，未在 `package.json` 声明，不能直接 import。
  - `tests/unit/toolchain.test.ts` 精确断言 `package.json` scripts 为 `node scripts/forge.mjs start|package|make`、`main` 为 `.vite/build/main.cjs`；`tests/unit/window-security.test.ts` 的 `BaseWindowMock` 记录构造参数并断言 `app://video2knowledge/src/renderer/index.html`；`tests/unit/renderer-task-panel.test.ts:1283-1303` 已有阶段行 `retryAction` 展示用例；`tests/integration/external-boundary.test.ts:170-184` 禁止 `src/main` 导入 `src/external` 与 `node:child_process`（`app-resources.ts` 只用 `fs`/`path`，不需改守卫）。
- 归档经验：`baseline.md` 已知失败 #1（离线 make）与覆盖缺口；`task-recovery/knowledge.md` 无打包相关条目。本变更不触碰任务编排/恢复逻辑。

## Goals / Non-Goals

**Goals:**
- Windows zip 便携构建可复现：联网时 `npm run make` 走 Forge；离线时 `scripts/forge.mjs` 自动使用本机 Electron 缓存 zip（`electronZipDir`）产出同构 zip，不改 `npm start`/`npm test`。
- 正式产品名与图标：窗口标题与本地页面 `<title>` 显示「video2knowledge · 视频知识速览」；可执行文件与 zip 目录名保持 ASCII `video2knowledge`（兼容已有脚本与路径与 `userData` 目录），可执行文件 `ProductName`/`FileDescription` 用中文产品名；`resources/icon.ico` 作为 `packagerConfig.icon`。
- 包内容边界：`packagerConfig.ignore` 显式只保留 `.vite/` 与根 `package.json`；`extraResource` 只有 `resources/processing-rules` 与 `resources/icon.ico`；zip 中不得出现 `node_modules/`、`tests/`、`docs/`、`.viberigor/`、`.agents/`、`tools/`、`scripts/`、`src/`、`out/`、`dist/`、`coverage/`、`*.log`、`.git`、用户任务目录、`settings.json`、`cookie.json` 等禁入项。
- 资源解析：新增 `src/main/app-resources.ts`，`PROCESSING_RULES_FILES` 直接取 `Object.keys(PACKAGE_RULES_MIRROR)`；提供开发态/打包态 `resources/processing-rules` 目录解析与四文件存在性/非空校验（缺失或为空返回稳定错误码 `PACKAGE_RULES_MISSING` 并列出缺失文件名，不含绝对路径）；应用启动时调用校验，失败仅 `console.error('[resources] ...')`、不阻塞启动、不新增 IPC/UI（`verification.md` 记录该取舍）。
- `bili23` 缺失指引：保持 `BILI23_NOT_FOUND` 码与 `message` 不变，扩展 `retryAction` 为单行分步指引（无换行、无盘符/反斜杠）：`安装 bili23（pip install bili23-downloader）；确认命令行可运行 bili23 --version，并位于 PATH；需要登录时运行 bili23 --no-color login qr；完成后点击重试。`；阶段行沿用已有 `retryAction` 渲染；应用不自动下载/安装 `bili23`、不读 Cookie。
- 自动化验证打包产物（zip/asar 条目清单、图标合法、规则资源存在、禁入项不存在）与 `bili23` 缺失指引、窗口/页面标题、资源解析；`README.md` 更新当前状态、产品名、交付形态与离线打包说明；干净 Windows 人工验收清单写入 `verification.md`。

**Non-Goals:**
- 不做安装器/MSI/NSIS、自动更新、代码签名、CI 发布流水线。
- 不打包 `bili23`、FFmpeg、Python 或转写组件。
- 不改 `app://video2knowledge` 协议 host、preload API 名称、`task.json`/`settings.json` 契约、IPC 通道、`userData` 目录名（不新增 `productName` 到 `package.json`，避免 `app.getName()`/`userData` 漂移）。
- 不改 `resources/processing-rules` 四个文件内容（`evidence-contracts.test.ts` 镜像断言）。
- 不改 `evidence-package.ts` 的规则镜像生成逻辑（运行时不读磁盘规则文件，本变更只做启动时资源一致性校验与日志）。

## Decisions

- **D1 产品名与可执行名分离**：`packagerConfig.name` 保持 `'video2knowledge'`（决定 `out/video2knowledge-win32-x64/`、`video2knowledge.exe`、zip 名 `video2knowledge-win32-x64-0.1.0.zip`、`app.getName()` 与 `userData` 目录）；**不在 `package.json` 增加 `productName`**（`@electron/packager` 在 `name` 未显式给出时用 `productName ?? name`，我们显式给了 `name`；Electron 的 `app.getName()`/`app.getPath('userData')` 依赖 `productName`/`name`，新增中文 `productName` 会让 `userData` 目录变成中文产品名，丢失旧 `settings.json` 与登录态，故列为 Non-Goal）；新增 `src/shared/app-identity.ts` 导出 `APP_DISPLAY_NAME = 'video2knowledge · 视频知识速览'`；`window.ts` `new BaseWindow({ width: 1280, height: 800, show: false, title: APP_DISPLAY_NAME })`；`src/renderer/index.html` `<title>` 改为该产品名（两者同值，网页 `<title>` 会覆盖窗口 `title` 选项）；`forge.config.mjs` `packagerConfig.win32metadata = { ProductName: APP_DISPLAY_NAME, FileDescription: APP_DISPLAY_NAME }`（resedit 写 exe 元数据，不影响 `app.getName()`/`userData`）。`app://video2knowledge` 与 `window.video2knowledge` 不变。测试同时断言 `BaseWindowMock.instances[0].options.title === APP_DISPLAY_NAME` 与 `index.html` 的 `<title>`。
- **D2 图标**：仓库内提交静态 `resources/icon.ico`（多尺寸 ICO：16/32/48/256，256 为 PNG 压缩条目）与 `resources/icon.png`（256×256，文档/预览用）；用 `scripts/generate-icon.mjs`（纯 Node 生成，无外部依赖/不联网）产生，脚本保留以便再生成。`forge.config.mjs` `packagerConfig.icon = 'resources/icon.ico'`（resedit 嵌入 exe，PNG 压缩条目被 `IconFile.js:114-118` 支持）；Windows `BaseWindow` 图标来自 exe 内嵌，`window.ts` 不传 `icon`（避免开发/打包路径分叉）。`extraResource: ['resources/processing-rules', 'resources/icon.ico']`，包内 `resources/icon.ico` 存在，作为“图标资源随包交付”的自动化断言点（注明无运行用途）。测试断言 ICO 头部 magic `0,0,1,0` 与 256 尺寸条目存在、`icon.png` 为 PNG、`forge.config.mjs` 的 `icon` 指向 `resources/icon.ico`。
- **D3 包内容忽略规则**：`forge.config.mjs` 的 `packagerConfig.ignore` 改为函数，**按根条目白名单匹配**（`file` 以 `/` 开头）：
  ```js
  ignore: (file) => {
    if (!file) return false;
    return !/^\/(\.vite(\/|$)|package\.json$)/.test(file);
  }
  ```
  即只保留 `/.vite/...` 与 `/package.json`（当前 `dependencies` 为空，`node_modules` 整体排除；Forge `prune` 对目录不生效、只对单模块调用，把 `/node_modules` 放进白名单实测带入 726 条目含 vitest 缓存，故最终收紧为仅 `.vite` 与 `package.json`，实际 asar 为 15 条目），其余根条目一律忽略（返回 `true`）。保留 `prune: true` 与 `asar: true`。`/package.json` 被允许复制以便 `validateElectronApp` 找到 `resources/app/package.json`；Forge 的 `afterCopy` 阶段会再用 `readMutatedPackageJson` 写回去掉 devDependencies/forge 配置的 `package.json`。`.vite/` 是 Vite 构建输出目录（产物在 `.vite/build`、`.vite/renderer`），Forge 的 Vite 插件在打包前已构建完成。任务 1.3 实测确认 `validateElectronApp` 与 asar 内容；打包后用 zip/asar 条目清单断言禁入项不存在。
- **D4 离线打包入口（仅 Forge 路径）**：`scripts/forge.mjs` 在 `make`/`package` 子命令且未设 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` 时，读取 `package.json` 的 `devDependencies.electron` 版本，在 `%LOCALAPPDATA%/electron/Cache/*/` 下按精确版本找 `electron-v<ver>-win32-x64.zip`（用 `fs.existsSync` 确认文件存在；多份同版本目录取第一个；找不到则不设置，保持默认下载；非 Windows 平台跳过），把该 zip 所在目录设为 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` 传给子进程；`forge.config.mjs` 顶层读取该环境变量并在非空时注入 `packagerConfig.electronZipDir`。Forge 的 `packageOpts` 展开会透传该键；任务 1.1 实测若成功则以本路径为准并**不引入** `scripts/offline-package.mjs`（不依赖未声明的 `cross-zip`，也不复现一套 packager 规则）。若实测 Forge 不认该键导致离线仍失败：按范围变更停下询问用户，不私自回退到第二套打包实现。`npm start`/`npm test` 不受影响；联网时该键仅替代 Electron 二进制来源，产物一致。
- **D5 `bili23` 缺失指引**：`BILI23_NOT_FOUND.retryAction` 改为单行分步（无换行）：`安装 bili23（pip install bili23-downloader）；确认命令行可运行 bili23 --version，并位于 PATH；需要登录时运行 bili23 --no-color login qr；完成后点击重试。`；`message` 保持 `未找到 bili23 命令行工具。` 不变。界面沿用阶段行渲染 `stage.retryAction`（`task-panel.ts:387-391` 用 `textContent`，单行）。测试断言 `getDownloadError('BILI23_NOT_FOUND')` 文案包含 `pip install bili23-downloader`、`bili23 --version`、`PATH`、`bili23 --no-color login qr`、`重试`，并符合既有约束 `not.toMatch(/[A-Z]:\\|\\\\|\n/)`；`renderer-task-panel.test.ts` 用 `BILI23_NOT_FOUND` 的 `retryAction` 渲染环境阶段行并断言文案显示。应用不自动下载/安装 `bili23`、不读 Cookie。
- **D6 资源解析**：新增 `src/main/app-resources.ts`：
  - `PROCESSING_RULES_FILES = Object.keys(PACKAGE_RULES_MIRROR)`（复用 `src/shared/evidence-contracts.ts` 的镜像键，避免两处漂移）。
  - `resolveProcessingRulesDir({ isPackaged, resourcesPath, appPath }): string`：`isPackaged ? path.join(resourcesPath, 'processing-rules') : path.join(appPath, 'resources', 'processing-rules')`。
  - `verifyProcessingRulesDir(dir): Promise<{ ok: true } | { ok: false; code: 'PACKAGE_RULES_MISSING'; message: string; missing: string[] }>`：逐个 `fs.readFile` 读取四文件，缺失/读取失败/空文件（`trim()` 后为空）列入 `missing`（只含文件名，不含绝对路径）；失败时 `message: '任务包规则文件缺失或为空：<文件名列表>。请重新解压应用包或重新下载后重试。'`（zip 交付，不写“安装”）。
  - `src/main/index.ts` 在 `onShellReady` 中调用，失败时 `console.error('[resources] ' + result.message)` 并继续启动（不弹窗、不新增 IPC、不阻止其他面板；`verification.md` 记录“规则缺失为日志级告警、不阻断启动”，运行时规则镜像不读磁盘，任务包生成仍可用）。测试覆盖 `resolveProcessingRulesDir` 的打包态/开发态路径、`verifyProcessingRulesDir` 的通过/缺失/空文件分支，以及 `PROCESSING_RULES_FILES` 与 `PACKAGE_RULES_MIRROR` 键一致。
- **D7 干净环境验收与打包测试门控**：自动化：任务 1.1 用离线缓存 `npm run make` 产出 zip → 解压到临时目录 → 检查条目清单（`resources/processing-rules` 4 文件、`resources/icon.ico`、`resources/app.asar`、`video2knowledge.exe`、无禁入项）→ 直接启动解压出的 `video2knowledge.exe` 约 3 秒观察进程存活后终止（`taskkill`），记录结果（无自动化 GUI 工具，窗口像素不验证）。测试门控：默认 `npm test` 中放**不重打包的轻量断言**（`forge.config.mjs` 配置/`ignore` 函数对样例路径的判定、图标文件合法、`APP_DISPLAY_NAME`/`index.html` 标题、资源解析、`bili23` 文案）；**真实重打包**的 `tests/integration/portable-package.test.ts` 用 `VIDEO2KNOWLEDGE_PACKAGING=1` 门控（未设置时 `describe.skip`，避免 337 基线依赖本机缓存与耗时），并在 `verification.md` 写清门控与实跑命令/结果。人工清单（写入 `verification.md`，标待用户）：解压 zip 到干净目录/干净 Windows 机器、首次启动选择任务根目录、创建任务、无 `bili23` 时环境阶段失败并显示 `BILI23_NOT_FOUND` 与指引、安装 `bili23` 3.0.0 后重试通过、窗口标题与图标可见。

## Impact Analysis

- 修改：`forge.config.mjs`（`icon`、`ignore` 白名单函数、`win32metadata`、`electronZipDir` 动态注入、`extraResource` 增 `icon.ico`）、`scripts/forge.mjs`（缓存探测传环境变量）、`src/main/window.ts`（`title: APP_DISPLAY_NAME`）、`src/renderer/index.html`（`<title>`）、`src/main/index.ts`（启动资源校验日志）、`src/shared/download-contracts.ts`（`BILI23_NOT_FOUND.retryAction` 文案）、`README.md`（当前状态、产品名、交付形态与离线打包说明；删除过时的“立项阶段”与匹次范围外能力描述）。
- 新增：`src/shared/app-identity.ts`、`src/main/app-resources.ts`、`resources/icon.ico`、`resources/icon.png`、`scripts/generate-icon.mjs`、`tests/unit/app-resources.test.ts`、`tests/unit/portable-package-config.test.ts`（配置/ignore 白名单样例/图标/identity/标题断言）与 `tests/integration/portable-package.test.ts`（门控的真实打包/zip/asar 条目清单）；补 `tests/unit/window-security.test.ts`（`BaseWindowMock.instances[0].options.title === APP_DISPLAY_NAME`，`app://video2knowledge` URL 不变）、`tests/unit/download-contracts.test.ts`（指引文案与无绝对路径/换行断言）、`tests/unit/renderer-task-panel.test.ts`（环境阶段行显示 `BILI23_NOT_FOUND` 指引）。`toolchain.test.ts` 断言 scripts 不变（若不新增 scripts 则无需改；若需新增 scripts 必须同步该测试）。
- 上游/下游：无 API/契约变化；`desktop-app-shell` 规格 `Local application shell starts`（`npm run make` 产物名/内容边界；窗口标题显示正式产品名）修改、新能力 `portable-package` 新增需求、`bili23-download` 规格 `Environment probe records version and credential precheck`（`CLI missing fails with install guidance` 场景）修改。
- 安全与合规：图标生成不联网；打包不含用户数据/凭据/任务文件/日志；新增启动校验只读安装目录文件并只输出文件名；`app-resources.ts` 不导入 `src/external`/`node:child_process`，`external-boundary.test.ts` 守卫不变。

## Compatibility Strategy

- `packagerConfig.name` 保持 `video2knowledge`，zip 名与解压目录名不变；不新增 `productName`，`app.getName()` 与 `userData` 目录不变；产品名只改变窗口/页面标题与 exe 元数据。
- `app://video2knowledge` 与 `window.video2knowledge` 不变；`settings.json`/`task.json` 不变；数据目录不变。
- 离线 `electronZipDir` 只替代 Electron 二进制来源，不改变 zip 内文件结构；联网时 `npm run make` 仍为官方路径；离线入口只用 Forge 路径，不引入第二套打包实现。
- `BILI23_NOT_FOUND` 仅 `retryAction` 文案更具体，错误码与 `message` 不变；新增断言文案。

## Regression Scope

- 全量 `npm test -- --maxWorkers=4`（337 基线 + 新增）不回归；`npm run lint`、`npm run typecheck` 退 0；`npm start` 主窗口仍以 `app://video2knowledge/src/renderer/index.html` 加载。
- 重点回归：`window-security.test.ts`（窗口构造参数与加载 URL）、`evidence-contracts.test.ts`（规则镜像与磁盘一致）、`download-contracts.test.ts`、`protocol.test.ts`、`toolchain.test.ts`（scripts 断言）、`external-boundary.test.ts`（`src/main` 导入约束）、`task-orchestration`/`task-recovery-flow`（不触碰）。

## Rollback

- 纯配置/展示/文案/资源与新增测试；回退为撤销上述文件改动并删除 `resources/icon.*`、新增源码与测试即可；无数据 schema 或迁移风险。

## Checkpoints

- CP1（任务 1.1 后）：`forge.config.mjs`（icon、ignore 白名单、win32metadata、`electronZipDir` 注入）与 `scripts/forge.mjs` 离线缓存探测完成；实际 `npm run make`（离线缓存）产出 zip；zip 与 asar 清单确认禁入项排除（`/package.json` 存在且无 devDependencies）、图标与规则资源在包内。
- CP2（任务 2.1–2.3 后）：窗口/页面标题、资源解析校验、`bili23` 缺失指引、`README.md` 与测试全部通过；解压 zip 冒烟启动；全量测试与 lint/typecheck 通过，进入阶段 5。

## Review Notes

- 阶段 2 独立工程评审（子 agent `ses_d5734e363ffeOqgi96zHSz5jz8`）结论“有条件通过”，已处理：M1（ignore 函数改为根条目白名单正则，允许 `/package.json` 由 Forge 写回、允许 `/.vite`；`node_modules` 经实测从白名单移除）、M2（删去 `cross-zip` 回退，只用 Forge 路径；实测失败按范围变更停下询问）、M3（文案改“重新解压或重新下载”、补缺失/空文件分支测试）、M4（README 更新纳入 AC7/AC8 验证记录）、S1/S2/S3/S4/S5/S7/S8/S10 已并入 D1/D2/D3/D4/D5/D6/D7。
- 阶段 5 独立代码审查（子 agent `ses_d5714c4a7ffe6gmZCSIcEedkIZ`，`ad14f66..HEAD`）结论无 CRITICAL；WARNING 处理：W1（`scripts/forge.mjs` 继承 `npm_config_user_agent=npm/undefined` 时 Forge 报 `Could not check npm version "undefined"` 退出 1）→ 新增 `normalizeUserAgent()` 重写为 `npm/<version> node/<ver> <platform> <arch>`，并补单测；W2（门控测试 `beforeAll` 统一 `make`、不再重复打包）与 W3（`taskkill` 后显式 `exit 0`、冒烟用例独立重建失败即快速失败、`taskkill` 退出码不再误伤）→ 重构 `tests/integration/portable-package.test.ts`；W4/W6/W7/W8（asar 精确白名单：仅 `package.json`、`.vite/build/{main,preload,worker,evidence-package-*.cjs}`、`.vite/renderer/main_window/{index.html,assets/**}` 与 Vite 构建输入路径 `.vite/renderer/main_window/src/renderer/index.html`，`readAsarEntries` 统一 POSIX 归一化）→ 已改；W5（`package.json` 无 `dependencies` 断言）→ 单测新增；W9（资源校验仅日志级、打包 GUI 不可见）→ 记录取舍不改（design D6 已明确“只记日志、不阻塞启动”）；W10（`missing` 仅文件名保证）→ `verifyProcessingRulesDir` 对非 basename 键按 basename 记入 `missing`；W11（`missing` 顺序固定）→ 既有排序已按 `PROCESSING_RULES_FILES` 索引；W12（`forge.mjs` 入口判断改用 `fileURLToPath(import.meta.url)` 与 `path.resolve(process.argv[1])` 比较，跨目录调用也可靠）→ 已改。修正 `design.md` Context 事实句：无需要改动的决定或事实句（D4 的 `make`/`package` 条件与实现一致）。修复后重跑：`npm test -- --run tests/integration/portable-package.test.ts`（`VIDEO2KNOWLEDGE_PACKAGING=1`）3 passed/1 skipped（100.69s，npm 继承 `npm_config_user_agent=npm/undefined` 场景通过）；全量 `npx vitest run --maxWorkers=4` 353 passed/3 skipped（31 文件）；`npm run lint`、`npm run typecheck` 退 0。
