# Verification

## QA

待阶段 5 记录。

## 任务验证

| 任务 | 测试先行（失败证据） | 实现后验证 |
|---|---|---|
| 1.1 应用身份常量、图标生成脚本与图标文件 | `npx vitest run tests/unit/portable-package-config.test.ts`：3 failed（模块不存在、`icon.ico`/`icon.png` 不存在） | `node scripts/generate-icon.mjs` 产出 `resources/icon.ico`（16/32/48/256 BMP+PNG 条目）与 `resources/icon.png`（256×256）；`npx vitest run tests/unit/portable-package-config.test.ts` 3/3 通过；`npm run typecheck` 退 0 |
| 1.2 `forge.config.mjs` icon/产品名/ignore/extraResource | 新增用例先失败：`packager.icon` 为 `undefined` 而期望 `resources/icon.ico` | 实现 `forge.config.mjs`：`icon: 'resources/icon.ico'`、`win32metadata.{ProductName,FileDescription}=APP_DISPLAY_NAME`、`extraResource: ['resources/processing-rules','resources/icon.ico']`、`ignore` 根条目白名单正则 `^/(\.vite(/|$)|package\.json$)`（首版含 `node_modules`，1.3 实测后收紧）、`VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` 注入 `electronZipDir`；`npx vitest run tests/unit/portable-package-config.test.ts tests/unit/toolchain.test.ts` 8/8 通过；`npm run typecheck` 退 0（首轮因 `.mjs` 无类型声明失败，改用 URL 动态导入并断言配置对象） |
| 1.3 离线缓存入口与 `npm run make` 实测 | `npm run make` 首次在无缓存网络条件下因 `SHASUMS256.txt` 失败（`baseline.md` 已知失败）；实现缓存探测后重跑 | `scripts/forge.mjs`：`make`/`package` 且未设 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR`/`ELECTRON_MIRROR` 时按 `devDependencies.electron` 精确版本在 `%LOCALAPPDATA%/electron/Cache/*/` 查找 `electron-v45.8.2-win32-x64.zip`，命中则传环境变量；`forge.config.mjs` 非空时注入 `packagerConfig.electronZipDir`。实测 `node scripts/forge.mjs make` 输出 `[forge] using cached Electron zip: ...` 并退 0，产出 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip`（165,445,995 字节）。首轮白名单含 `node_modules` 时 asar 726 条目（含 vitest 缓存/空目录，`userPathFilter` 只对单模块 prune），收紧白名单为 `.vite`+`package.json` 后重跑 asar 15 条目、`package.json` 无 `devDependencies`/`config.forge`；zip 78 条目含 `video2knowledge.exe`、`resources/app.asar`、`resources/icon.ico`、`resources/processing-rules/{README,instructions,output-template,checklist}.md`，禁入项（tests/docs/.viberigor/.agents/tools/scripts/src/out/*.log/settings.json/cookie.json/node_modules）0 命中；`npx vitest run tests/unit/portable-package-config.test.ts tests/unit/toolchain.test.ts` 8/8 通过 |
| 1.4 CP1 解压清单与冒烟启动 | （CP1 无独立新测试；由 1.2/1.3 断言与本次实测覆盖） | PowerShell `Expand-Archive` 解压 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip` 到 `%TEMP%/opencode/v2k-unzip`：`video2knowledge.exe` 存在（250,922,496 字节），`resources/` 仅 `app.asar`、`icon.ico`、`processing-rules/{checklist,instructions,output-template,README}.md`；`Start-Process` 启动 exe 4 秒后进程存活（pid 35728），`taskkill /T /F` 后退出码 1（被终止）；临时目录已清理。无自动化 GUI 工具，窗口像素/标题可见性未自动验证（列入干净环境人工清单） |
| 2.1 窗口标题与页面 `<title>` | `npx vitest run tests/unit/window-security.test.ts`：新用例 1 failed（BaseWindow `options.title` 为 `undefined`） | `src/main/window.ts` 导入 `APP_DISPLAY_NAME` 并在 `BaseWindow` 选项加 `title`；`src/renderer/index.html` `<title>` 改为 `video2knowledge · 视频知识速览`；`npx vitest run tests/unit/window-security.test.ts` 10/10 通过（既有开发/打包加载 URL 断言不变）；`npm run typecheck` 退 0 |
