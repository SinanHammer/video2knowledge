# Verification

任务起点提交：`772fe77`（阶段 1–3 规划产物提交，阶段 4 第一个任务提交之前）

## 任务验证

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/funasr-caption-client.test.ts tests/unit/evidence-contracts.test.ts tests/unit/renderer-settings-panel.test.ts` | 先失败 5 项（resolver 不存在、指引缺 `resources/setup_models.sh`/`asrPythonPath`、设置提示缺便携目录）；实现后 3 文件 28 passed / 1 skipped | 跳过项为既有 Windows POSIX 可执行位用例 |
| 1.2 | `npx vitest run tests/unit/portable-package-config.test.ts` | 先失败 1 项（`extraResource` 缺两个脚本）；实现后 8 passed | 白名单继续忽略 `/scripts/asr_caption.py` 与 `/scripts/setup_models.sh`（不进入 `app.asar`） |
| 1.3 | `$env:VIDEO2KNOWLEDGE_PACKAGING='1'; npx vitest run tests/integration/portable-package.test.ts --maxWorkers=1` | 3 passed / 1 skipped | 真实打包 zip 含 `resources/asr_caption.py`、`resources/setup_models.sh` 且与仓库源文件逐字节一致；`.venv-funasr`/模型权重/顶层 `scripts/` 不存在；`app.asar` 仍只含 `.vite/` 与 `package.json` |
| 2.1 | `npm run make`；检查 zip 大小/SHA-256、`resources` 下脚本哈希与 `out/video2knowledge-win32-x64` 顶层目录 | 退出 0；`video2knowledge-win32-x64-0.1.2.zip` 158,865,091 字节，SHA-256 `b5c81f0ce864337b3bc501ca3aa55479598bc676cd02684fd59bd3cc3f243dd3`；`resources/asr_caption.py` 与 `resources/setup_models.sh` 哈希与仓库脚本一致；无 `.venv-funasr`/模型/顶层 `scripts` | 集成检查依赖的实现（`forge.config.mjs` 与主进程解析）已在任务 1.1/1.2 红灯验证；本任务仅构建与清单核对 |

## 规格一致性

待阶段 5 填写。

## 回归验证

待阶段 5 填写。

## 审查

待阶段 5 填写。

## QA

待阶段 5 填写。

## 验收条件

待阶段 5 填写。

## 未覆盖的范围

待阶段 5 填写。

## 交付

待阶段 6 填写。
