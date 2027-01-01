# Verification

任务起点提交：`772fe77`（阶段 1–3 规划产物提交，阶段 4 第一个任务提交之前）

## 任务验证

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npx vitest run tests/unit/funasr-caption-client.test.ts tests/unit/evidence-contracts.test.ts tests/unit/renderer-settings-panel.test.ts` | 先失败 5 项（resolver 不存在、指引缺 `resources/setup_models.sh`/`asrPythonPath`、设置提示缺便携目录）；实现后 3 文件 28 passed / 1 skipped | 跳过项为既有 Windows POSIX 可执行位用例 |
| 1.2 | `npx vitest run tests/unit/portable-package-config.test.ts` | 先失败 1 项（`extraResource` 缺两个脚本）；实现后 8 passed | 白名单继续忽略 `/scripts/asr_caption.py` 与 `/scripts/setup_models.sh`（不进入 `app.asar`） |
| 1.3 | `$env:VIDEO2KNOWLEDGE_PACKAGING='1'; npx vitest run tests/integration/portable-package.test.ts --maxWorkers=1` | 3 passed / 1 skipped | 真实打包 zip 含 `resources/asr_caption.py`、`resources/setup_models.sh` 且与仓库源文件逐字节一致；`.venv-funasr`/模型权重/顶层 `scripts/` 不存在；`app.asar` 仍只含 `.vite/` 与 `package.json` |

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
