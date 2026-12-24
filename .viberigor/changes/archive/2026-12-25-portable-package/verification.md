# Verification

## QA

阶段 5 QA（本机 Windows 11 / Node 22.23.3 / npm 10.9.9）：真实路径已按命令行/打包方式实测：

- 离线 `npm run make` 成功（`[forge] using cached Electron zip: C:\Users\ThinkPad\AppData\Local\electron\Cache\c2aad344...`），退 0，产物 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`（158,532,753 字节，2026-12-25 00:57:57）；zip 78 条目；`out/video2knowledge-win32-x64/resources/app.asar` 15 条目，`package.json` `main=.vite/build/main.cjs`、无 `devDependencies`、无 `config.forge`。
- 解压到临时目录：`video2knowledge.exe` 存在（250,922,496 字节），`resources/` 仅 `app.asar`、`icon.ico`、`processing-rules/{checklist,instructions,output-template,README}.md`。
- 冒烟启动：`Start-Process video2knowledge.exe` 4 秒后进程存活（`ALIVE`），`taskkill /T /F` 终止；无自动化 GUI 工具，窗口像素/可见标题未自动验证（列入下方人工清单）。
- EXE 元数据实测：PowerShell `(Get-Item video2knowledge.exe).VersionInfo` `ProductName`/`FileDescription` 为 `video2knowledge · 视频知识速览`；二进制版本资源为 UTF-16 code units（`00 B7 00` 为 `.` 间隔符）；`InternalName=video2knowledge`、`OriginalFilename=video2knowledge.exe`、`ProductVersion=0.1.0`（列为集成断言）。
- 已知测试环境现象：Windows 下并行运行多个会重写 `out/` 的打包进程（如并发 vitest + `npm run make`）会因文件占用报 `EBUSY`/`CreateFromDirectory` 找不到文件；这是同一 out 目录被两个进程同时改写导致，测试与运行需串行；门控测试在 `beforeAll` 统一构建。
- 本次未做真实浏览器验证（Electron 桌面应用，无浏览器工具；内置浏览器 GUI 清单归 `browser-workspace` 待用户）。

### 无障碍

不适用：本变更不新增交互控件或页面结构（仅窗口/页面标题、启动日志、既有阶段行文案）。

## 任务验证

| 任务 | 测试先行（失败证据） | 实现后验证 |
|---|---|---|
| 1.1 应用身份常量、图标生成脚本与图标文件 | `npx vitest run tests/unit/portable-package-config.test.ts`：3 failed（模块不存在、`icon.ico`/`icon.png` 不存在） | `node scripts/generate-icon.mjs` 产出 `resources/icon.ico`（16/32/48/256 BMP+PNG 条目）与 `resources/icon.png`（256×256）；`npx vitest run tests/unit/portable-package-config.test.ts` 3/3 通过；`npm run typecheck` 退 0 |
| 1.2 `forge.config.mjs` icon/产品名/ignore/extraResource | 新增用例先失败：`packager.icon` 为 `undefined` 而期望 `resources/icon.ico` | 实现 `forge.config.mjs`：`icon: 'resources/icon.ico'`、`win32metadata.{ProductName,FileDescription}=APP_DISPLAY_NAME`、`extraResource: ['resources/processing-rules','resources/icon.ico']`、`ignore` 根条目白名单正则 `^/(\.vite(/|$)|package\.json$)`（首版含 `node_modules`，1.3 实测后收紧）、`VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` 注入 `electronZipDir`；`npx vitest run tests/unit/portable-package-config.test.ts tests/unit/toolchain.test.ts` 8/8 通过；`npm run typecheck` 退 0（首轮因 `.mjs` 无类型声明失败，改用 URL 动态导入并断言配置对象） |
| 1.3 离线缓存入口与 `npm run make` 实测 | `npm run make` 首次在无缓存网络条件下因 `SHASUMS256.txt` 失败（`baseline.md` 已知失败）；实现缓存探测后重跑 | `scripts/forge.mjs`：`make`/`package` 且未设 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR`/`ELECTRON_MIRROR` 时按 `devDependencies.electron` 精确版本在 `%LOCALAPPDATA%/electron/Cache/*/` 查找 `electron-v45.8.2-win32-x64.zip`，命中则传环境变量；`forge.config.mjs` 非空时注入 `packagerConfig.electronZipDir`。实测 `node scripts/forge.mjs make` 输出 `[forge] using cached Electron zip: ...` 并退 0，产出 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`（165,445,995 字节）。首轮白名单含 `node_modules` 时 asar 726 条目（含 vitest 缓存/空目录，`userPathFilter` 只对单模块 prune），收紧白名单为 `.vite`+`package.json` 后重跑 asar 15 条目、`package.json` 无 `devDependencies`/`config.forge`；zip 78 条目含 `video2knowledge.exe`、`resources/app.asar`、`resources/icon.ico`、`resources/processing-rules/{README,instructions,output-template,checklist}.md`，禁入项（tests/docs/.viberigor/.agents/tools/scripts/src/out/*.log/settings.json/cookie.json/node_modules）0 命中；`npx vitest run tests/unit/portable-package-config.test.ts tests/unit/toolchain.test.ts` 8/8 通过 |
| 1.4 CP1 解压清单与冒烟启动 | （CP1 无独立新测试；由 1.2/1.3 断言与本次实测覆盖） | PowerShell `Expand-Archive` 解压 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip` 到 `%TEMP%/opencode/v2k-unzip`：`video2knowledge.exe` 存在（250,922,496 字节），`resources/` 仅 `app.asar`、`icon.ico`、`processing-rules/{checklist,instructions,output-template,README}.md`；`Start-Process` 启动 exe 4 秒后进程存活（pid 35728），`taskkill /T /F` 后退出码 1（被终止）；临时目录已清理。无自动化 GUI 工具，窗口像素/标题可见性未自动验证（列入干净环境人工清单） |
| 2.1 窗口标题与页面 `<title>` | `npx vitest run tests/unit/window-security.test.ts`：新用例 1 failed（BaseWindow `options.title` 为 `undefined`） | `src/main/window.ts` 导入 `APP_DISPLAY_NAME` 并在 `BaseWindow` 选项加 `title`；`src/renderer/index.html` `<title>` 改为 `video2knowledge · 视频知识速览`；`npx vitest run tests/unit/window-security.test.ts` 10/10 通过（既有开发/打包加载 URL 断言不变）；`npm run typecheck` 退 0 |
| 2.2 启动资源解析 `src/main/app-resources.ts` 与 `index.ts` 日志 | `npx vitest run tests/unit/app-resources.test.ts`：模块不存在，no tests | 实现 `PROCESSING_RULES_FILES = Object.keys(PACKAGE_RULES_MIRROR)`、`resolveProcessingRulesDir`（打包态 `<resourcesPath>/processing-rules`，开发态 `<appPath>/resources/processing-rules`）、`verifyProcessingRulesDir`（逐文件 `readFile` 且 `trim` 非空，失败返回 `{ok:false, code:'PACKAGE_RULES_MISSING', missing:[仅文件名], message:'任务包规则文件缺失或为空：…。请重新解压应用包或重新下载后重试。'}`）；`index.ts` `onShellReady` 调用，失败 `console.error('[resources] …')` 继续启动、不弹窗不加 IPC。`npx vitest run tests/unit/app-resources.test.ts tests/integration/external-boundary.test.ts tests/unit/evidence-contracts.test.ts` 20/20 通过；`npm run typecheck`、`npm run lint` 退 0 |
| 2.3 `BILI23_NOT_FOUND.retryAction` 文案 | `npx vitest run tests/unit/download-contracts.test.ts tests/unit/renderer-task-panel.test.ts`：新用例 2 failed（`retryAction` 不含 `PATH`/`login qr`；阶段行不含该指引） | `src/shared/download-contracts.ts` `BILI23_NOT_FOUND.retryAction` 改为单行 `安装 bili23（pip install bili23-downloader）；确认命令行可运行 bili23 --version，并位于 PATH；需要登录时运行 bili23 --no-color login qr；完成后点击重试。`（`message` 与 `needsUser:false` 不变）；`renderer-task-panel` 环境阶段行沿用 `stage-action` 渲染并带重试按钮。`npx vitest run tests/unit/download-contracts.test.ts tests/unit/renderer-task-panel.test.ts` 39/39 通过；`npm run typecheck`、`npm run lint` 退 0 |
| 2.4 README 更新、门控打包测试与 CP2 全量回归 | 新测试先在 `npx vitest run tests/unit/portable-package-config.test.ts tests/integration/portable-package.test.ts` 中跑出 1 failed（README 仍含“立项阶段”）、门控用例默认 skip；`VIDEO2KNOWLEDGE_PACKAGING=1` 首轮 2 failed（`.vite/renderer/main_window/src` 被 `src` 禁入正则误命中；解压用例 5 秒默认超时） | README 重写（当前状态、首版功能、交付形态、离线打包、`bili23` 外部依赖、开发命令、范围外能力、边界）；`docs/方案-视频知识速览.md` 状态行更新为背景文档；`scripts/forge.mjs` 导出 `findElectronZipDir({cacheRoot,version,platform})` 以便单测直接断言，`main()` 仅在作为入口执行；`tests/unit/portable-package-config.test.ts` 补 `extraResource` 精确值、`package.json` 无 `productName`、README 断言、`findElectronZipDir` 命中/版本不符/非 Windows/缓存目录缺失分支；`tests/integration/portable-package.test.ts` 门控 `describe.skipIf(process.env.VIDEO2KNOWLEDGE_PACKAGING !== '1')`：跑 `node scripts/forge.mjs make` 后断言 zip 必需项（`video2knowledge.exe`、`resources/app.asar`、`resources/icon.ico`、四个规则文件）、resources 下仅 extraResource、无禁入项，asar 顶层仅 `.vite` 与 `package.json`、`main`=`.vite/build/main.cjs`、无 `devDependencies`/`config.forge`；第二用例解压到临时目录并启动 exe 4 秒存活后 `taskkill`。实跑：`VIDEO2KNOWLEDGE_PACKAGING=1 npx vitest run tests/integration/portable-package.test.ts` 2 passed/1 skipped（83.73s）；默认 `npx vitest run --maxWorkers=4` 352 passed/2 skipped（31 files，337 基线 + 15 新增 + 门控 2 skip）；`npm run lint`、`npm run typecheck` 退 0；阶段 1–3 提交 `ad14f66` |
| 2.4（阶段 5 审查后追加修复的重跑） | 代码审查发现 W1–W8/W10/W12；W1 `npm_config_user_agent=npm/undefined` 使 `forge.mjs make` 报 `Could not check npm version "undefined"` 退出 1；W4 `.vite` 白名单不精确；W3 `taskkill` 退出码/旧 zip 复用 | `scripts/forge.mjs` 新增 `normalizeUserAgent()` 并在测试中断言 `npm/undefined` → `npm/10.9.9 node/...`，入口判断改 `fileURLToPath(import.meta.url) === path.resolve(process.argv[1])`；`src/main/app-resources.ts` 非 basename 键按 basename 记入 `missing`；`tests/integration/portable-package.test.ts` 改为 `beforeAll` 一次 `make`、asar 精确白名单（含目录条目与 Vite 构建输入路径）、`readAsarEntries` POSIX 归一化、冒烟脚本 `taskkill` 后 `exit 0`、版本资源 UTF-16 断言；`tests/unit/portable-package-config.test.ts` 补 `normalizeUserAgent` 与 `package.json` 无 `dependencies` 断言。重跑：`VIDEO2KNOWLEDGE_PACKAGING=1 npm test -- --run tests/integration/portable-package.test.ts` 3 passed/1 skipped（100.69s）；全量 `npx vitest run --maxWorkers=4` 353 passed/3 skipped（31 文件）；`npm run lint`、`npm run typecheck` 退 0 |

## 规格一致性

对照 `.viberigor/changes/portable-package/tasks.md`、`specs/portable-package/spec.md`（ADDED 4 需求 11 场景）、`specs/desktop-app-shell/spec.md`（MODIFIED `Local application shell starts` 4 场景）、`specs/bili23-download/spec.md`（MODIFIED `Environment probe records version and credential precheck` 4 场景）与代码/测试：

| 场景/需求 | 代码/测试落点 | 结论 |
|---|---|---|
| Portable Windows zip contains only runtime files and static resources（Zip and asar list / pruned package.json / ignore whitelist） | `forge.config.mjs` `ignore` 白名单 + `MakeZip`；`tests/unit/portable-package-config.test.ts`（ignore 返回值）；`tests/integration/portable-package.test.ts`（zip/asar/package.json 断言） | 一致 |
| Executable carries the product name and icon（ICO magic/256 条目、win32metadata/icon） | `resources/icon.ico`、`scripts/generate-icon.mjs`、`forge.config.mjs`；`portable-package-config.test.ts`；集成测试读取 exe 版本资源（`ProductName`/`FileDescription` UTF-16） | 一致 |
| Processing rules directory is verified at startup（开发/打包路径、PACKAGE_RULES_MISSING、不阻塞启动） | `src/main/app-resources.ts`、`src/main/index.ts`、`tests/unit/app-resources.test.ts`；`index.ts` 失败只 `console.error('[resources] ...')` 继续启动（无 IPC/UI） | 一致（“不阻塞”为日志级，见未解决取舍） |
| Missing bili23 shows actionable guidance（阶段行渲染含 `pip install`/`--version`/`login qr`/重试；单行 sanitized） | `src/shared/download-contracts.ts`、`tests/unit/download-contracts.test.ts`、`tests/unit/renderer-task-panel.test.ts`（环境阶段行断言 `stage-action` 与 `stage-retry`） | 一致 |
| Local application shell starts（dev 启动标题、npm run make、离线构建、窗口/页面标题一致） | `src/main/window.ts`、`src/renderer/index.html`、`tests/unit/window-security.test.ts`（`title`/`<title>`）；`scripts/forge.mjs` 离线缓存；`portable-package-config.test.ts` 断言 scripts；集成测试实跑 `forge.mjs make` | 一致 |
| Environment probe（`CLI missing fails with install guidance` 等） | `download-contracts.ts`、`bili23-client.ts` 映射不变；`download-contracts.test.ts`、`bili23-client.test.ts` | 一致 |

## 验证记录（阶段 5 六类）

- **静态检查**：`npm run typecheck` 退 0；`npm run lint` 退 0（`eslint .`，含 `.mjs` 脚本）。
- **单元**：`npx vitest run --maxWorkers=4` 在审查修复后 353 passed / 3 skipped（31 文件；原 337 基线 + 16 新增/门控 skip）。
- **集成**：`tests/integration/portable-package.test.ts` 默认 skip 门控；`VIDEO2KNOWLEDGE_PACKAGING=1 npm test -- --run tests/integration/portable-package.test.ts` 3 passed / 1 skipped（100.69s，含离线 make、zip/asar 清单、解压冒烟、exe 版本资源）。（并行 `vitest` 与 `npm run make` 同时改写 `out/` 会报 `EBUSY`，须串行。）
- **兼容性回归**：`npm test` 全量 353 passed / 3 skipped；既有契约断言（`toolchain.test.ts`、`window-security.test.ts` 的 `app://video2knowledge`、`evidence-contracts.test.ts` 镜像、`external-boundary.test.ts`）全通过；`task.json`/`settings.json`/`userData`/preload/`localStorage` 键未改；`package.json` 无 `productName`、无 `dependencies`。
- **端到端**：`npm run make` 实测离线退 0；解压 `video2knowledge.exe` 启动 4 秒存活后 `taskkill`；未能自动验证窗口像素/标题与截图（无 GUI 工具，人工清单待用户）。
- **性能与安全**：打包产物 78 条目、asar 15 条目；ignored 含 `tests/docs/.viberigor/.agents/tools/scripts/src/node_modules/*.log/settings.json/cookie.json` 0 命中；`app-resources.ts` 只导入 `node:fs/promises`、`node:path`、`../shared/evidence-contracts.js`，不触碰 `src/external`/`node:child_process` 守卫；启动校验只输出文件名不含路径；`BILI23_NOT_FOUND` 文案无盘符/反斜杠/换行；无网络依赖（图标脚本纯 Node、离线 make 读本地缓存）。
- **提交信息**：`& "D:\Git\bin\sh.exe" tools/check-commit-msg.sh --range 9211452..HEAD` 通过（截至审查修复前的全部提交；修复提交后再次运行）；`node .agents/skills/vr-onboard/scripts/manifest.mjs verify` 输出 `All managed files match the manifest.`。
- **Hook / CI 等价命令**：仓库无 Git Hook 与 CI 流水线配置（`package.json` 的 `lint`/`typecheck`/`test` 为等价本地门禁）；CI 实际结果在推送后读取（推送需用户当次同意）。

## 审查

| 审查者 | 范围 | 结论 | 处理 |
|---|---|---|---|
| 独立子 agent `ses_d5714c4a7ffe6gmZCSIcEedkIZ` | `ad14f66..HEAD`（全部阶段 4 提交；含审查期间未提交的 exe 元数据测试改动） | 无 CRITICAL；WARNING 若干、SUGGESTION 若干 | 已核实并修复 W1–W8、W10、W12（见 `design.md` Review Notes 与「任务验证 2.4 审查后追加修复的重跑」）；W9（启动校验仅日志级、打包 GUI 不可见）为 D6 既定取舍，记入未解决交用户确认；W5 复核类 WARNING（`.vite` 内未来夹带）由 asar 精确白名单（W4）覆盖；W11 顺序固定已由既有排序保证；其余 SUGGESTION 未处理（不影响规格） |

## 验收条件逐条证据

| AC | 证据 | 状态 |
|---|---|---|
| 1 类型检查/lint/全量测试 0，337 基线不回归 | `npm run typecheck` 退 0；`npm run lint` 退 0；`npx vitest run --maxWorkers=4` 353 passed / 3 skipped（31 文件，337 基线全过） | 通过 |
| 2 `forge.config.mjs` 图标/产品名/资源；zip 名与解压目录 ASCII，zip 含可执行/asar/四规则文件/icon.ico | `forge.config.mjs`（`icon`/`win32metadata`/`extraResource`）；`portable-package-config.test.ts`（配置断言）；门控集成测试（必需项断言、exe 存在、zip 路径名）；实测 zip 78 条目 | 通过（真机图标观感待用户） |
| 3 禁入项不在 zip/asar；必需项存在 | 门控集成测试 `forbiddenPattern`、asar 精确白名单；实测 0 命中 | 通过 |
| 4 窗口标题与页面 `<title>` 产品名；图标在配置/文件生效 | `window-security.test.ts`（`BaseWindow.options.title`、`index.html` `<title>`）；`portable-package-config.test.ts`（ICO 多尺寸、PNG）；集成测试 exe 版本资源 `ProductName`/`FileDescription`=产品名；实测 PowerShell VersionInfo 一致 | 通过（图标像素观感待用户） |
| 5 `resources/processing-rules` 打包/开发路径与缺失错误 | `app-resources.test.ts`（5 用例：开发/打包路径、仓库目录通过、缺/空文件 `PACKAGE_RULES_MISSING` 仅文件名、目录不存在）；集成测试解压后四文件存在 | 通过 |
| 6 `bili23` 缺失 `BILI23_NOT_FOUND`（`needsUser:false`）阶段行显示可执行指引且不自动安装/不读 Cookie | `download-contracts.test.ts`（单行 sanitized 文案断言）；`renderer-task-panel.test.ts`（环境阶段行渲染与重试按钮）；`bili23-client.test.ts`（ENOENT→BILI23_NOT_FOUND）；`external-boundary.test.ts` 不读 Cookie | 通过（自动化）；干净环境界面显示待用户人工 |
| 7 离线可复现打包验证路径与记录；README 更新 | 离线 `npm run make` 退 0（`[forge] using cached Electron zip: ...`），zip 158,532,753 字节、78 条目；`README.md` 重写（无“立项阶段”，含产品名、交付形态、离线打包、bili23 外部依赖）；`verification.md` 本文件 | 通过 |
| 8 干净 Windows 运行验收清单写入 `verification.md`，本机未做部分标待用户 | 下方「干净 Windows 人工验收清单」 | 待用户 |

## 干净 Windows 人工验收清单（待用户执行）

- [ ] 在干净 Windows 环境（或新建用户目录/临时目录）解压 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`，确认解压目录为 `video2knowledge-win32-x64`，根含 `video2knowledge.exe`、`resources/{app.asar,icon.ico,processing-rules/4 文件}`。
- [ ] 直接运行 `video2knowledge.exe`（不安装），确认窗口标题为 `video2knowledge · 视频知识速览`，任务栏/窗口图标为自定义图标，且无控制台黑窗。
- [ ] 首次启动选择任务根目录（可写目录）；若未选择时报错应可读。
- [ ] 在 PATH 中无 `bili23` 的情况下创建任务并开始处理：环境阶段 `failed`，显示 `BILI23_NOT_FOUND`、`未找到 bili23 命令行工具。` 与单行指引（`pip install bili23-downloader` / `bili23 --version` / `PATH` / `bili23 --no-color login qr` / 重试按钮），应用未自动安装任何东西。
- [ ] 按指引安装 `bili23`（如 `pip install bili23-downloader`）并确认 `bili23 --version` 可在终端运行；未登录时重试应显示 `CREDENTIALS_MISSING` 与 `bili23 --no-color login qr` 指引；命令行 `bili23 --no-color login qr` 登录后再点重试，环境阶段 `succeeded` 并记录版本。
- [ ] 关闭再打开应用，确认任务列表/任务根目录设置保留（`userData` 目录名未变，旧 `settings.json` 兼容）。
- [ ] 观察启动日志（若可见）无 `[resources] ...` 告警；删除 `resources/processing-rules/checklist.md` 后启动应仍可进入主界面且日志出现 `[resources] 任务包规则文件缺失或为空：checklist.md。请重新解压应用包或重新下载后重试。`（仅日志，不弹窗）。
- [ ] 记录机器信息与结果，回填本清单。

## 未覆盖的范围 / 未解决

- 干净 Windows 真机验收（见上）需用户执行；本机已实测离线 make、解压、启动存活、exe 版本资源与版本资源 UTF-16 内容，未自动验证窗口像素/标题与图标外观。
- 无自动化 GUI 工具；无真实浏览器验证（Electron 桌面应用）。
- W9（D6 既定取舍）：启动资源校验失败仅 `console.error('[resources] ...')`，打包后的 GUI 应用无控制台窗口，用户默认看不到该日志；不新增 IPC/UI/弹窗。若用户希望可见提示，可作为后续增强（不改规格前提下可写 `userData` 下日志文件或设置页提示）。
- 已知环境噪音：Windows 下并行两个会写 `out/` 的进程会 `EBUSY`，需串行执行打包/门控测试。
- 历史遗留（范围外）：`bili23 3.0.0` 本地 `parse --json` 缺 WBI key 退出 4、`--subtitle srt` 附件 `_process_extras()` 占位（均未在本变更处理）；`subtitle-evidence-package` 归档 design D2 的 `.nfo` 兜底口径待核对。

## 阶段 6 规格同步报告

### 一、门禁前要用户处理的

- 阻塞的能力：无。
- 仍为 `TBD` 的 Purpose：无。
- 退役的能力：无。

### 二、本次同步的明细

| 能力路径 | 正式规格路径 | 结果 | 新增需求 | 修改需求 | 删除/改名 |
|---|---|---|---|---|---|
| `portable-package` | `.viberigor/specs/portable-package/spec.md` | 新建（4 条需求，11 个场景） | `Portable Windows zip contains only runtime files and static resources`、`Executable carries the product name and icon`、`Processing rules directory is verified at startup`、`Missing bili23 shows actionable guidance in the task detail` | — | — |
| `desktop-app-shell` | `.viberigor/specs/desktop-app-shell/spec.md` | 合并（其余需求与顺序未动） | — | `Local application shell starts`（整块替换，4 个场景：Development start opens local shell、Build checks complete、Offline build uses a local Electron cache、Window and page titles share the display name） | — |
| `bili23-download` | `.viberigor/specs/bili23-download/spec.md` | 合并（其余需求与顺序未动） | — | `Environment probe records version and credential precheck`（整块替换，4 个场景：Version is recorded on success、Credential missing waits for the user、CLI missing fails with install guidance、Version output unrecognized） | — |

自检：新建的 `portable-package/spec.md` 只有标题、Purpose、`## Requirements` 三部分，4 条需求均以 `### Requirement:` 开头、说明含 MUST/SHALL，每条至少 1 个场景且场景含 GIVEN/WHEN 与 THEN；两份合并规格中修改块与规格变更逐字一致，无 `ADDED/MODIFIED/REMOVED/RENAMED` 标题且无同名需求。

门禁：实际交付范围、正式规格与 `tasks.md` 一致（4 条需求覆盖任务 1.1–2.4 的交付行为）；范围外问题清单：无新增 `.viberigor/issues.md` 条目。

## 交付

变更说明（写给使用者）：

- **改了什么**：Windows 便携交付收口为 Electron Forge `MakerZIP` 便携 zip；应用图标（`resources/icon.ico` 与 256×256 `resources/icon.png`）、产品名 `video2knowledge · 视频知识速览` 显示在窗口标题、页面 `<title>` 与 exe 版本资源；`app.asar` 只含 `.vite/` 构建产物与裁剪后的 `package.json`，`resources/` 只含 `app.asar`、`icon.ico` 与 `processing-rules/*.md`；启动时校验规则文件存在且非空（失败仅记日志 `[resources] ...` 不阻塞）；`bili23` 缺失时的 `BILI23_NOT_FOUND` 改为单行可执行指引（安装、验证、登录、重试）；离线打包可从本机 Electron 缓存读取 zip。
- **对使用有什么影响**：可直接解压 zip 运行 `video2knowledge.exe`，无需安装；未安装 `bili23` 时环境阶段失败并显示指引，按指引安装/登录后点重试即可；`bili23` 仍是外部依赖不随包分发。窗口/页面标题与 exe 元数据为中文展示名，但 zip/解压目录/可执行名保持 ASCII `video2knowledge`。
- **升级时要注意什么**：`task.json` schemaVersion 1、`userData` 目录名、`settings.json`、`app://video2knowledge` 协议、preload API 与 IPC 通道均未改，无需迁移；`package.json` 未新增 `productName`、无运行时 `dependencies`；如删除或清空 `resources/processing-rules` 下任一文件，启动仍可进入主界面但日志会提示 `PACKAGE_RULES_MISSING`。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已完成 | 新建 `.viberigor/specs/portable-package/spec.md`（4 条需求）；合并 `.viberigor/specs/desktop-app-shell/spec.md` 与 `.viberigor/specs/bili23-download/spec.md` 的修改需求 |
| PR | 未做 | 未推送、未开 PR（未获用户当次明确同意） |
| 合并 | 未做 | — |
| 发布 | 未做 | — |
| 发布后验证 | 未做 | — |

本任务记下的范围外问题：无新增（`.viberigor/issues.md` 未新增条目；已知历史遗留见上节）。

