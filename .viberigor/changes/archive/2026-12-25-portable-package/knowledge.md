---
modules: [portable-package, forge, app-resources, window, download-contracts, renderer-task-panel]
tags: [portable-package, electron-forge, zip, asar, icon, win32metadata, offline-cache, npm-config-user-agent, package-rules, bili23-not-found]
problem_type: 工具
---

# 经验记录：portable-package

## 现象

阶段 4/5 打包与验证暴露一组 Electron Forge 在 Windows 离线环境下的具体问题：

- 首次 `npm run make` 在离线环境失败：Forge 尝试下载 `SHASUMS256.txt`（`fetch failed`），无法使用本机已有的 Electron zip 缓存（`%LOCALAPPDATA%/electron/Cache/<hash>/electron-v45.8.2-win32-x64.zip`）。
- `forge.config.mjs` 的 `ignore` 若按黑名单排除 `src`/`tests` 等，会误伤 Vite renderer 构建输入路径 `.vite/renderer/main_window/src/renderer/index.html`；而若改为允许 `node_modules`，asar 会膨胀到 726 条目（vitest 缓存/空目录）。最终白名单只保留 `/.vite` 与 `/package.json`，asar 15 条目。
- `scripts/forge.mjs` 通过 `npm test` 启动时继承 `npm_config_user_agent=npm/undefined`（无真实 npm 版本），Forge 的 “Checking package manager version” 报 `Could not check npm version "undefined"` 退出 1；而 `npx vitest` 下环境不同，未复现。
- 门控集成测试在同一 `out/` 上多次 `forge make` 或与并行 vitest 同时改写 `out/` 时出现 `EBUSY resource busy or locked, unlink '...resources.pak'` / `CreateFromDirectory` 找不到文件；第一用例失败后第二用例仍解压旧 zip，报 `ENOENT processing-rules`。
- `@electron/asar` 4.3.4 `listPackage` 在 Windows 返回反斜杠条目；`require('@electron/asar')` 当前在 Node 22 可用但依赖传递包未在 `package.json` 声明。
- PowerShell 读取 exe 版本资源时，`resedit` 对非 ASCII `ProductName`/`FileDescription` 的字符串解析不可靠；直接读二进制确认 UTF-16 code units 含 `video2knowledge · 视频知识速览`（`00 B7 00` 为间隔符）。

## 根因

- Forge 默认用 `@electron/get` 在线下载/校验 Electron zip；`packagerConfig.electronZipDir` 可直接指向本地解压缓存目录，但需要按 `devDependencies.electron` 精确版本找到 `<hash>/electron-v<ver>-win32-x64.zip`。
- `ignore` 是“根路径正则黑名单”模型，对 Vite 输出路径的 `src` 段误判；按最小白名单收口才同时满足“不含源码/测试却包含构建产物”。
- Forge 的 npm 版本检查正则接受 `npm/undefined`（`/^npm\/\d/` 判定为有效）导致跳过重写；实际需要校验出具体版本号。
- 集成测试的失败清理/重建契约缺失：没有 `beforeAll` 统一构建、没有 `taskkill` 后强制 `exit 0`、没有按精确 asar 白名单断言；并发进程写同一 `out/` 属环境约束。
- 版本资源是 UTF-16 字符串表，中文在多字节解码下被截断，不能用 `resedit` 的 `getStringValues` 校验。

## 失败的尝试

- ignore 白名单首版保留 `node_modules`：实测 asar 726 条目、含 vitest 缓存，超范围；随后收紧为只保留 `.vite` 与 `package.json`（asar 15 条目）。
- 在测试里用 `forbiddenPattern` 对 asar 全量断言后再对 `.vite/` 只查 `.log`：放宽了 `.vite` 内部禁入约束，代码审查 W4 要求改为精确白名单（显式列出允许的目录与文件），并覆盖目录条目本身。
- 试图用 `resedit` 解析 exe `ProductName`：返回空对象或乱码，改为直接读取二进制中的 UTF-16 字符串表并断言 `ProductName`/`FileDescription` 后 80 字节窗口包含目标编码。

## 有效的方案

- `scripts/forge.mjs`：导出 `findElectronZipDir({cacheRoot, version, platform})`（非 win32/找不到/版本不符返回 `undefined`），`make`/`package` 且未设 `VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR`/`ELECTRON_MIRROR` 时自动探测并设置环境变量；`normalizeUserAgent()` 把无效或 `npm/undefined` 重写为 `npm/<version> node/<ver> <platform> <arch>`；入口判断 `fileURLToPath(import.meta.url) === path.resolve(process.argv[1])`，从其他目录调用也生效。
- `forge.config.mjs`：`icon: 'resources/icon.ico'`、`win32metadata.{ProductName,FileDescription}: APP_DISPLAY_NAME`、`extraResource: ['resources/processing-rules','resources/icon.ico']`、`ignore` 根条目白名单 `^/(\.vite(/|$)|package\.json$)`；`VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` 非空时注入 `packagerConfig.electronZipDir`；保留 `asar: true`、`prune` 默认，不新增 `productName`/`dependencies`。
- 门控集成测试（`VIDEO2KNOWLEDGE_PACKAGING=1`）：`beforeAll` 只跑一次 `forge make`；asar 用精确白名单（含 `.vite`、`.vite/build`、`.vite/renderer/main_window` 等目录与 `main/preload/worker/evidence-package-*.cjs`、`index.html`、`index-*.js/.css`、Vite 输入路径 `src/renderer/index.html`）；`readAsarEntries` 统一 POSIX 归一化；冒烟脚本 `taskkill` 后显式 `exit 0`；解压后断言 exe 版本资源 UTF-16。
- 启动资源校验 `src/main/app-resources.ts`：`PROCESSING_RULES_FILES = Object.keys(PACKAGE_RULES_MIRROR)`；`resolveProcessingRulesDir` 打包/开发路径；`verifyProcessingRulesDir` 逐文件读且 `trim()` 非空，失败返回 `PACKAGE_RULES_MISSING` 与仅文件名的 `missing`、message 提“重新解压应用包或重新下载后重试”；`index.ts` 只 `console.error('[resources] ' + message)`，不阻塞、不加 IPC/UI。
- `BILI23_NOT_FOUND.retryAction` 单行指引：`安装 bili23（pip install bili23-downloader）；确认命令行可运行 bili23 --version，并位于 PATH；需要登录时运行 bili23 --no-color login qr；完成后点击重试。`；`message` 与 `needsUser:false` 不变，阶段行沿用 `stage-action`/`stage-retry`。
- Windows 打包/门控测试须串行执行（同一 `out/` 不能并行写）；`npm test` 默认只保留轻量门控说明用例，真实打包断言只在 `VIDEO2KNOWLEDGE_PACKAGING=1` 运行。

## 验证证据

- 离线 `npm run make` 退 0，输出 `[forge] using cached Electron zip: ...`，产物 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip` 158,532,753 字节、78 条目；asar 15 条目、`package.json` `main=.vite/build/main.cjs`、无 `devDependencies`/`config.forge`；zip 禁入项 0 命中。
- `VIDEO2KNOWLEDGE_PACKAGING=1 npm test -- --run tests/integration/portable-package.test.ts` 3 passed/1 skipped（约 100s；`npm_config_user_agent=npm/undefined` 场景通过）；全量 `npx vitest run --maxWorkers=4` 353 passed/3 skipped（31 文件）；`npm run lint`、`npm run typecheck` 退 0；提交信息与 `manifest.mjs verify` 通过。
- 解压冒烟：`video2knowledge.exe` 250,922,496 字节启动 4 秒存活后 `taskkill`；PowerShell `VersionInfo.ProductName`/`FileDescription` 为 `video2knowledge · 视频知识速览`；二进制版本资源 UTF-16 断言通过。
- 独立代码审查（`ad14f66..HEAD`）0 CRITICAL；W1–W8/W10/W12 已修复并重跑，W9（启动校验仅日志级）为 D6 既定取舍记入未解决。

## 预防

- Electron Forge 离线打包先查本地缓存（按 `devDependencies.electron` 精确版本），不要依赖 `SHASUMS256.txt` 联网；调用 Forge 的 wrapper 要规范 `npm_config_user_agent`，不能只做宽松正则。
- 打包 `ignore` 用最小根白名单而非黑名单；新增运行时 `dependencies` 前必须同步改白名单并补单测（当前单测断言 `dependencies` 为空）。
- Windows 打包与门控集成测试串行运行，测试失败要快速失败并清理子进程与临时目录；`taskkill` 后显式 `exit 0` 避免 `taskkill` 非零退出码污染冒烟用例。
- 校验 Windows PE 版本资源的中文字符串用 UTF-16 二进制窗口断言，不依赖 `resedit` 字符串读取。
- 启动资源校验保持“只日志、不阻塞、仅文件名”，若未来需要用户可见提示，先改规格再新增日志文件/UI。
