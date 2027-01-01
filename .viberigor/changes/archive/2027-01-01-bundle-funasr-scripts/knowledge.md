---
modules: [packaging, funasr-transcription, main]
tags: [electron-forge, extraResource, funasr, portable-package, path-resolution]
problem_type: 架构
---

# 经验记录：bundle-funasr-scripts

## 现象

打包便携版此前只含 `.vite/` 与 `package.json`（及 `resources/processing-rules`、`resources/icon.ico`），不含 FunASR 安装与转写脚本，导致便携版无法准备本地转写环境、点击「FunASR 转写」只能返回 `ASR_ENV_MISSING`。

## 根因

1. `forge.config.mjs` 的 `extraResource` 只列了处理规则目录和图标，没有随包携带 `scripts/asr_caption.py` 与 `scripts/setup_models.sh`。
2. 主进程直接以开发态 `FunAsrCaptionClient` 默认值运行，只从项目根/`appPath` 解析 `scripts/asr_caption.py` 与 `.venv-funasr`；打包后 `appPath` 指向 `app.asar`，脚本位于 `<resourcesPath>`，便携根是 `<resourcesPath>` 的父目录。
3. `ASR_ENV_MISSING.retryAction` 只指引 `scripts/setup_models.sh`，对便携用户不适用。

## 失败的尝试

无（方案一次成型，未走弯路）。

## 有效的方法

1. `extraResource` 追加 `'scripts/asr_caption.py'`、`'scripts/setup_models.sh'`；`@electron/packager` 按 basename 复制到 `resources/<文件名>`，不改变 `app.asar` 白名单与根目录复制范围。`setup_models.sh` 原有的 `ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"` 在 `resources/` 下天然解析到便携目录根，无需改安装逻辑。
2. 新增纯函数 `resolveFunAsrCaptionClientOptions({ isPackaged, resourcesPath, appPath })`：打包模式返回 `{ projectRoot: path.dirname(resourcesPath), scriptPath: join(resourcesPath, 'asr_caption.py') }`；开发模式返回项目根与 `scripts/asr_caption.py`。`src/main/index.ts` 仅通过它注入 `FunAsrCaptionClient`，主进程仍不 spawn。
3. `ASR_ENV_MISSING.retryAction` 固定单行，同时给出源码 `scripts/setup_models.sh --with-funasr`、便携 `resources/setup_models.sh --with-funasr` 与 `asrPythonPath` 指引，不含绝对路径或原始异常。

## 验证证据

- `tests/unit/funasr-caption-client.test.ts`：开发/打包 resolver、便携目录 fake `.venv-funasr` + `resources/asr_caption.py` 探测成功、缺 Python/缺脚本返回脱敏 `ASR_ENV_MISSING`。
- `tests/unit/evidence-contracts.test.ts`：`retryAction` 含两脚本路径与 `asrPythonPath`，且跨错误码脱敏断言通过。
- `tests/unit/portable-package-config.test.ts`：`extraResource` 精确数组断言；ignore 仍忽略 `/scripts/asr_caption.py` 与 `/scripts/setup_models.sh`（不进入 `app.asar`）。
- `tests/integration/portable-package.test.ts`（`VIDEO2KNOWLEDGE_PACKAGING=1`）：真实 zip 含两脚本且与仓库源逐字节一致，无 `.venv-funasr`/模型权重/顶层 `scripts/`；3 passed / 1 skipped。
- 全量 `npm test -- --maxWorkers=1 --testTimeout=30000`：62 文件 987 passed / 4 skipped / 0 failed；`npm run typecheck`、`npm run lint`、`npm run make` 退出 0。最终 zip 158,865,191 字节（较旧包 +54,810 字节，约 0.035%）。

## 预防

- 打包随包脚本放 `resources/` 时，先确认脚本内部根目录计算以自身所在目录为基准（`dirname/..`），避免新增脚本路径分支。
- 便携版路径解析做成纯函数并以 `{ isPackaged, resourcesPath, appPath }` 注入，便于在单测中构造临时便携目录验证，不依赖真实 Electron `app`。
- 打包集成测试同时断言「资源存在且逐字节一致」与「环境/模型/顶层 `scripts/` 禁止项不存在」，防止白名单或 `extraResource` 变更导致回归。
- 错误指引如涉及两种运行形态，固定文案必须同时覆盖两种路径且保持单行、无绝对路径。
