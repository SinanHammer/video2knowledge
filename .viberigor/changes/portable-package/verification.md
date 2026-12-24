# Verification

## QA

待阶段 5 记录。

## 任务验证

| 任务 | 测试先行（失败证据） | 实现后验证 |
|---|---|---|
| 1.1 应用身份常量、图标生成脚本与图标文件 | `npx vitest run tests/unit/portable-package-config.test.ts`：3 failed（模块不存在、`icon.ico`/`icon.png` 不存在） | `node scripts/generate-icon.mjs` 产出 `resources/icon.ico`（16/32/48/256 BMP+PNG 条目）与 `resources/icon.png`（256×256）；`npx vitest run tests/unit/portable-package-config.test.ts` 3/3 通过；`npm run typecheck` 退 0 |
| 1.2 `forge.config.mjs` icon/产品名/ignore/extraResource | 新增用例先失败：`packager.icon` 为 `undefined` 而期望 `resources/icon.ico` | 实现 `forge.config.mjs`：`icon: 'resources/icon.ico'`、`win32metadata.{ProductName,FileDescription}=APP_DISPLAY_NAME`、`extraResource: ['resources/processing-rules','resources/icon.ico']`、`ignore` 根条目白名单 `/^\/(?:\.vite(?:\/|$)|package\.json$|node_modules(?:\/|$))/`、`VIDEO2KNOWLEDGE_ELECTRON_ZIP_DIR` 注入 `electronZipDir`；`npx vitest run tests/unit/portable-package-config.test.ts tests/unit/toolchain.test.ts` 8/8 通过；`npm run typecheck` 退 0（首轮因 `.mjs` 无类型声明失败，改用 URL 动态导入并断言配置对象） |
