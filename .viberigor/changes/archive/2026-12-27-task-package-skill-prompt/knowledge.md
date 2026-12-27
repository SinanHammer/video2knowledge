---
modules: main, shared, resources
tags: package-prompt, processing-rules, rules-version, clipboard, checklist
---

# Knowledge

- 网页提示词规则统一维护在 `resources/processing-rules/{README,instructions,output-template,checklist}.md`，并由 `PACKAGE_RULES_MIRROR` 镜像；`tests/unit/evidence-contracts.test.ts` 逐文件比对，改规则文本必须两边同步（`src/shared/evidence-contracts.ts` 用 Prettier 单引号多行字符串格式）。
- 网页适配版完整 v0.6.2 规范全部内嵌 `instructions.md`，不新增任务包文件，保持固定七文件与启动资源四文件；`report-profiles` 的内容类型表、阅读目标表、默认「系统学习」和自动路由规则均在提示词中，网页 AI 不执行 Python 脚本、不引用 `source.json`/`evidence.json`/`evidence/*.md` 等未随提示词提供的文件。
- `composePackagePrompt` 顺序固定为：处理规则 → 输出模板 → 自检清单 → 视频信息 → 本块字幕证据；`loadPackagePrompt` 需读取 `checklist.md`，缺失返回 `PACKAGE_UNREADABLE`。每块都附完整规范，单块复制或分次粘贴仍自包含。
- `PACKAGE_RULES_VERSION` 从 `1.0.0` 升到 `1.1.0` 会改变 `evidenceSha256` 指纹，并让旧任务包在结果校验时因 `source.rulesVersion !== PACKAGE_RULES_VERSION` 返回 `PACKAGE_VERIFY_FAILED`；旧任务需点击任务面板「重新生成任务包」走已有版本回退分支（归档旧最终笔记、递增 `packageRevision`）。不自动迁移。
- 提示词长度：固定规范约 5.7k 字符；40 分钟 5000 cue 样例首块（1251 条字幕）约 70k 字符，整体约 76k 字符，仍在剪贴板 1 MB 上限内。
- 用户看到的结果校验错误是 `${code}: ${message}`（`src/renderer/task-panel.ts`），不展示 `retryAction`；旧任务包因规则版本不一致被拒时，用户可见的「重新生成任务包」指引必须写在 `RESULT_ERROR_TABLE.PACKAGE_VERIFY_FAILED.message`（`src/shared/result-contracts.ts`）里。
- `tests/unit/task-lock.test.ts` 的 R2 计时用例在高并发全量运行时偶发失败（期望 `occupied` 实际 `corrupt`），单文件或 `--maxWorkers=1` 稳定；与提示词改动无关，不要据此改任务锁实现。
- `npm run make` 前必须关闭正在运行的 `out/video2knowledge-win32-x64/video2knowledge.exe`，否则 `app.asar` 被锁报 `EBUSY`。
