# Tasks

进度只认 `[x]`。每个任务一轮："先写会失败的测试 → 实现 → 运行 Verify → 记录 → 打勾 → 提交"。L2 检查点：CP1（任务组 1 结束，打包配置、图标/产品名元数据、离线缓存入口与忽略规则）、CP2（任务组 2 结束，窗口/页面标题、资源解析、`bili23` 缺失指引、README 与门控打包测试）。用户已授权“完成全部、推荐优先”，按推荐自动推进，记录后继续。

## 1. 打包配置、图标与离线缓存入口（CP1）

- [x] 1.1 应用身份常量、图标资源生成脚本与图标文件
  - Files: `src/shared/app-identity.ts`、`scripts/generate-icon.mjs`、`resources/icon.ico`、`resources/icon.png`、`tests/unit/portable-package-config.test.ts`
  - Steps: 先写失败测试（`APP_DISPLAY_NAME === 'video2knowledge · 视频知识速览'`；`resources/icon.ico` 存在且头 4 字节为 `0,0,1,0`、目录含 16/32/48/256 尺寸条目；`resources/icon.png` 存在且以 PNG 签名 `89 50 4E 47` 开头）→ 实现 `app-identity.ts` 与纯 Node 生成脚本 `scripts/generate-icon.mjs`（无外部依赖、不联网，生成多尺寸 ICO 与 256 PNG，图案自定简洁占位：圆角方块底色 + 字母/播放三角几何图形，256 用 zlib deflate PNG 条目）并运行脚本产出文件 → 运行 `npm test -- portable-package-config`
  - Verify: `npm test -- portable-package-config` 全通过；`npm run typecheck` 退 0
  - No test needed: 否

- [x] 1.2 `forge.config.mjs`：icon、产品名元数据、ignore 白名单与 `extraResource`
  - Files: `forge.config.mjs`、`tests/unit/portable-package-config.test.ts`
  - Steps: 先写失败测试（导入 `forge.config.mjs` 默认导出，存为 `config`；`config.packagerConfig.icon === 'resources/icon.ico'`；`config.packagerConfig.win32metadata` 的 `ProductName` 与 `FileDescription` 均为 `APP_DISPLAY_NAME`；`config.packagerConfig.name === 'video2knowledge'`；`config.packagerConfig.asar === true`；`config.packagerConfig.extraResource` 含 `'resources/processing-rules'` 与 `'resources/icon.ico'`；调用 `config.packagerConfig.ignore` 对样例路径：`/.vite/build/main.cjs`、`/package.json`、`/node_modules/x/index.js` 返回 `false`，`/tests/a.test.ts`、`/docs/prd.md`、`/.viberigor/state/x.md`、`/.agents/x`、`/tools/x`、`/scripts/forge.mjs`、`/src/main/index.ts`、`/out/x`、`/README.md`、`/start-s5.log`、`/package-lock.json` 返回 `true`）→ 实现 `forge.config.mjs`（`electronZipDir` 留到 1.3；`ignore` 用根条目白名单正则 `^\/(\.vite(\/|$)|package\.json$|node_modules(\/|$))`）→ 运行 `npm test -- portable-package-config`
  - Verify: `npm test -- portable-package-config` 全通过；`npm run typecheck` 退 0
  - Depends on: 1.1

- [x] 1.3 离线缓存 Electron zip 入口（`scripts/forge.mjs` + `forge.config.mjs` 动态 `electronZipDir`）并实测 `npm run make`
  - Files: `scripts/forge.mjs`、`forge.config.mjs`
  - Steps: `scripts/forge.mjs` 在 `make`/`package` 且未设 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` 时读取 `package.json` 的 `devDependencies.electron` 版本，在 `%LOCALAPPDATA%/electron/Cache/*/` 下用 `fs.existsSync` 精确匹配 `electron-v<ver>-win32-x64.zip`（取第一个命中目录，找不到不设置），设置 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` 传给子进程；`forge.config.mjs` 顶层读取该环境变量非空时注入 `packagerConfig.electronZipDir`。实测离线 `npm run make`：成功则以 Forge 路径为准，记录 zip 路径/大小/条目清单（含 `resources/icon.ico`、`resources/processing-rules` 4 文件、`resources/app.asar`、`video2knowledge.exe`、无禁入项、asar `package.json` 无 devDependencies）；若 Forge 不认该键导致仍尝试下载失败，停下按范围变更征询用户（不引入第二套打包实现）
  - Verify: `npm run make` 退 0 且产出 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`；`npm test -- portable-package-config toolchain` 全通过
  - Depends on: 1.2

- [ ] 1.4 CP1：解压 zip 到临时目录检查内容清单并冒烟启动
  - Files: `.viberigor/changes/portable-package/verification.md`
  - Steps: 编写 `verification.md`（AC 逐条证据、设计偏离、命令记录）；用 PowerShell 解压 1.3 的 zip 到临时目录，列根目录与 `resources/`，确认条目清单；启动解压出的 `video2knowledge.exe` 约 3 秒观察进程存在后 `taskkill` 终止，记录结果并清理临时目录
  - Verify: 解压条目清单符合 `portable-package` 规格；进程启动记录写入 `verification.md`；`git status` 仅含预期文件
  - Depends on: 1.3

## 2. 窗口/页面标题、资源解析、`bili23` 指引与门控打包测试（CP2）

- [ ] 2.1 窗口标题与本地页面 `<title>` 显示产品名
  - Files: `src/main/window.ts`、`src/renderer/index.html`、`tests/unit/window-security.test.ts`
  - Steps: 先写失败测试（`createApplicationShell` 后 `BaseWindowMock.instances[0].options.title === APP_DISPLAY_NAME`；读取 `src/renderer/index.html` 断言 `<title>video2knowledge · 视频知识速览</title>`；既有 `app://video2knowledge/src/renderer/index.html` 加载断言不变）→ 实现（`window.ts` 导入 `APP_DISPLAY_NAME` 并在 `BaseWindow` 选项加 `title`；`index.html` 改 `<title>`）→ 运行 `npm test -- window-security`
  - Verify: `npm test -- window-security` 全通过；`npm run typecheck` 退 0
  - Depends on: 1.1

- [ ] 2.2 启动资源解析校验 `src/main/app-resources.ts` 与 `index.ts` 日志
  - Files: `src/main/app-resources.ts`、`src/main/index.ts`、`tests/unit/app-resources.test.ts`
  - Steps: 先写失败测试（`PROCESSING_RULES_FILES` 等于 `Object.keys(PACKAGE_RULES_MIRROR)`；`resolveProcessingRulesDir` 开发态返回 `<appPath>/resources/processing-rules`、打包态返回 `<resourcesPath>/processing-rules`；`verifyProcessingRulesDir` 对仓库目录返回 `{ok:true}`、缺失 `checklist.md` 与空 `README.md` 的临时目录返回 `{ok:false, code:'PACKAGE_RULES_MISSING', missing:['README.md','checklist.md']}` 且 message 不含盘符/反斜杠、只含文件名）→ 实现 `app-resources.ts`（只导入 `node:fs/promises`、`node:path`、`../shared/evidence-contracts.js`）与 `index.ts` 在 `onShellReady` 中调用并 `console.error('[resources] ...')` 失败继续启动 → 运行 `npm test -- app-resources external-boundary`
  - Verify: `npm test -- app-resources external-boundary` 全通过；`npm run typecheck` 退 0
  - Depends on: 2.1

- [ ] 2.3 `bili23` 缺失指引文案与任务详情渲染
  - Files: `src/shared/download-contracts.ts`、`tests/unit/download-contracts.test.ts`、`tests/unit/renderer-task-panel.test.ts`
  - Steps: 先写失败测试（`getDownloadError('BILI23_NOT_FOUND')` 为 `needsUser:false`、`message:'未找到 bili23 命令行工具。'`、`retryAction` 含 `pip install bili23-downloader`、`bili23 --version`、`PATH`、`bili23 --no-color login qr`、`重试`，且不匹配 `[A-Z]:\\`、`\\\\`、`\n`；`renderer-task-panel.test.ts` 新增用例：环境阶段 `failed`/`BILI23_NOT_FOUND` 时阶段行渲染该文案且存在重试按钮）→ 实现 `retryAction` 文案更新（单行）→ 运行 `npm test -- download-contracts renderer-task-panel`
  - Verify: `npm test -- download-contracts renderer-task-panel` 全通过；`npm run typecheck` 退 0
  - Depends on: 2.2

- [ ] 2.4 `README.md` 更新、门控打包清单测试与 CP2 全量回归
  - Files: `README.md`、`tests/integration/portable-package.test.ts`、`.viberigor/changes/portable-package/verification.md`
  - Steps: 更新 `README.md`（去掉“立项阶段”与首版范围外能力描述；写当前状态、产品名、交付形态 zip 便携包、离线打包与 `bili23` 外部依赖说明）；写 `tests/integration/portable-package.test.ts`（`describe.skipIf(process.env.VIDEO2KNOWLEDGE_PACKAGING !== '1')`：运行 `node scripts/forge.mjs make` 或读取既有 zip 后解压断言 zip 条目含必需项、无禁入项，`app.asar` 条目仅 `.vite/` 与 `package.json`，`app.asar` 内 `package.json` 无 `devDependencies`/`config.forge`）；实跑 `VIDEO2KNOWLEDGE_PACKAGING=1 npm test -- --maxWorkers=4 portable-package` 记录；运行全量 `npm test -- --maxWorkers=4`、`npm run lint`、`npm run typecheck`；在 `verification.md` 填 AC1–AC8 逐条证据、门控说明、离线 `make` 与解压冒烟结果、干净 Windows 人工验收清单（标待用户）；核对任务起点提交号 `ad14f66`
  - Verify: `npm test -- --maxWorkers=4` 全通过（337 基线 + 新增）；`VIDEO2KNOWLEDGE_PACKAGING=1 npm test -- portable-package` 通过；`npm run lint`、`npm run typecheck` 退 0；`verification.md` 逐条 AC 证据与人工清单齐备
  - Depends on: 2.3
