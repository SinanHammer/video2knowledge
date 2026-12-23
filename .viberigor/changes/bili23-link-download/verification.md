# 验证记录：bili23-link-download

任务起点提交：f25f6c2（阶段 3 规格与任务提交；阶段 5 审查范围自此处起算）

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- download-contracts`（空导出下 9/9 失败 → 实现后 9/9）；`npm run typecheck`；`npx eslint … --fix`（2 处 prettier 格式）；`npm run lint`；`npm test` | 通过：download-contracts 9/9，全量 14 文件 143/143，lint/typecheck 退出 0 | 覆盖退出码映射（3/4/5/6/7/8/9/70、未知码与负数 → `BILI23_OTHER`）、退出 0 非错误、非零不静默成功、退出 5 → `CREDENTIALS_REQUIRED` needs_user 含登录指引、凭据类 needs_user 归类、21 个错误码 message/retryAction 非空、产物扩展名分类（大小写不敏感）、`DOWNLOAD_STAGE_NAMES` 三阶段；另导出 `Bili23JobRequest`/`Bili23JobOutcome`/`Bili23WorkerEvent`/`DownloadArtifactManifestEntry` 类型供 1.2/1.3/2.1 使用（typecheck 校验） |
| 1.2 | `npm test -- bili23-client`（占位导出下 20/20 失败 → 实现后 20/20）；`npm run typecheck`；`npm run lint`；`npm test` | 通过：bili23-client 20/20，全量 15 文件 163/163，lint/typecheck 退出 0 | 另改了 `eslint.config.mjs`：为 `tests/fixtures/**/*.mjs` 补 node 全局（process/Buffer/console）——fixture 为本任务新增文件类型，任务 `Files` 漏列的必要配套。覆盖：`probeEnvironment` 版本记录/ENOENT→`BILI23_NOT_FOUND`/版本不匹配/`cookie.json` 存在性 spy（内容 `TOPSECRET` 不出现在结果且仅一次存在性调用）；`parseLink` 成功字段（中文元数据）/退出 4 带诊断/JSON 损坏与缺字段/`EPISODE_NOT_FOUND`/退出 70；`downloadEpisode` argv 逐参断言（`--episodes`/`-o`/画质/字幕/元数据，无弹幕封面）/退出 6 映射/stderr 警告仍成功；`verifyArtifacts` 差集+真实 SHA-256 与大小/缺视频→`ARTIFACTS_MISSING`（已出现文件作为 partial 候选）/字幕可选/不可读→`ARTIFACT_UNREADABLE`/空差集/快照外文件不计入；诊断脱敏（过滤 cookie 行、去控制字符、截断 200）与 GBK 回退解码（fixture 预编码字节——Node Buffer 不支持 'gbk' 直转）。过程备注：测试辅助函数初版把 env 放错参数致 6 项失败已修；一次 `Set-Content` 误用错误编码损坏源文件中文，已整文件重写并经 lint/typecheck/全量测试复核 |
| 1.3 | `npm test -- stage-worker`（占位导出下 10/11 失败 → 实现后 11/11）；`npm run typecheck`；`npm run lint`；`npm test`；`npm run make`（检查 `.vite/build/worker.cjs` 与 zip 产物） | 通过：stage-worker 11/11，全量 16 文件 174/174，lint/typecheck 退出 0；`npm run make` 退出 0，`.vite/build/` 含 `worker.cjs`，生成 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.0.zip` | `ignores malformed messages without a jobId` 为约束类测试（占位导出即通过，未看到失败），备注按记录规范写明。契约扩展：`probe-short-link` 作业带 `episodeNumber`、失败事件带 `artifacts` partial 候选（对应架构“退出非零标 partial”）、`Bili23Client.snapshotAttemptDir` 公开快照入口。worker 分发 environment/link/material 与探测作业；`cookie.json` 缺失在此映射为 `CREDENTIALS_MISSING`（needs_user）；环境成功 `message` = `bili23 <version>`；material 建 attempt 目录→快照→下载→校验，失败携带 partial 候选；未知作业 `STAGE_NOT_AVAILABLE`；完成后 `exit(0)`（注入 fake 断言）。`forge.config.mjs` 主构建 entry 增加 worker 入口。打包后 worker 真实加载验证按设计留给 CP2 的 make+启动检查 |
