# Tasks

## 1. 自包含提示词与面板文案

- [x] 1.1 让 `packagePrompt:get` 返回包含规则、模板、清单、视频信息和全部分块字幕的自包含提示词
  - Files: `src/main/package-prompt.ts`, `tests/unit/package-prompt.test.ts`, `tests/integration/package-prompt-ipc.test.ts`
  - Steps: 先改写并新增失败测试（覆盖 `composePackagePrompt` 固定拼装顺序、三份规则全文、全片输入说明、视频信息、全部 chunk cue 行与可区分标题、禁止 `SKILL.md`/`references/`/`scripts/`/`source.json`/`evidence.json`/`evidence/CHUNK-*.md` 引用；`loadPackagePrompt` 任意合法 `chunkIndex` 返回同一 prompt 且 `chunkId` 随参数变化；非整数/越界返回 `CHUNK_OUT_OF_RANGE`；缺规则文件/缺 chunk/非法 `source.json`/chunk id 路径越界返回 `PACKAGE_UNREADABLE`；1.2.0 与 1.1.0 旧包读取；IPC `packagePrompt:get` 返回自包含提示词并写入剪贴板） → 实现 `PackagePromptParts`、`composePackagePrompt`、`loadPackagePrompt` 的读取、路径校验与错误分支 → 运行定向测试与 lint
  - Verify: `npx vitest run tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts && npx eslint src/main/package-prompt.ts tests/unit/package-prompt.test.ts tests/integration/package-prompt-ipc.test.ts`

- [ ] 1.2 更新浏览器面板提示文案为自包含提示词说明
  - Files: `src/renderer/browser-panel.ts`, `tests/unit/renderer-browser-panel.test.ts`
  - Steps: 先把面板提示文案测试改为断言不再要求手动上传 `package/`、说明提示词已含完整规则/模板/清单/视频信息/全部字幕且强调不自动发送 → 替换 `UPLOAD_SCOPE_HINT` 并更新提示词栏注释 → 运行定向渲染测试、lint 与类型检查
  - Verify: `npx vitest run tests/unit/renderer-browser-panel.test.ts && npx eslint src/renderer/browser-panel.ts tests/unit/renderer-browser-panel.test.ts && npm run typecheck`
