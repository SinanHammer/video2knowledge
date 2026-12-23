# 验证记录：bili23-link-download

任务起点提交：f25f6c2（阶段 3 规格与任务提交；阶段 5 审查范围自此处起算）

## 任务验证

每个任务完成时追加一行。只有这里有通过记录的任务才能在 `tasks.md` 里打勾。

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1 | `npm test -- download-contracts`（空导出下 9/9 失败 → 实现后 9/9）；`npm run typecheck`；`npx eslint … --fix`（2 处 prettier 格式）；`npm run lint`；`npm test` | 通过：download-contracts 9/9，全量 14 文件 143/143，lint/typecheck 退出 0 | 覆盖退出码映射（3/4/5/6/7/8/9/70、未知码与负数 → `BILI23_OTHER`）、退出 0 非错误、非零不静默成功、退出 5 → `CREDENTIALS_REQUIRED` needs_user 含登录指引、凭据类 needs_user 归类、21 个错误码 message/retryAction 非空、产物扩展名分类（大小写不敏感）、`DOWNLOAD_STAGE_NAMES` 三阶段；另导出 `Bili23JobRequest`/`Bili23JobOutcome`/`Bili23WorkerEvent`/`DownloadArtifactManifestEntry` 类型供 1.2/1.3/2.1 使用（typecheck 校验） |
