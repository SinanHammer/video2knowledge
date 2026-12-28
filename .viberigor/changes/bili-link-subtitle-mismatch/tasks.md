# Tasks

## 1. 链接解析修复（检查点 CP1）

- [x] 1.1 共享 BVID 提取与 `parseLink` 合集/多 P/短链匹配
  - Files: `src/external/bilibili-video-url.ts`（新增）、`src/external/bili23-client.ts`、`src/shared/download-contracts.ts`、`tests/unit/bili23-client.test.ts`、`tests/unit/download-contracts.test.ts`
  - Steps: 先写失败的测试：
    - 合集夹具（顶层 `title` 为合集名、eps 含多个不同 BVID、目标 BVID 在 `number=11`/`duration=1684`/`title` 为视频标题）：输入 `https://www.bilibili.com/video/BV1QnPszSEq5?p=1` 返回目标 BVID、目标标题、1684、`episodeNumber=1`；
    - 同 BV 多 P：`p=2` 取第二个同 BV 条目；`p` 越界、单条匹配 `p=2` 均返回 `EPISODE_NOT_FOUND`；解析结果不含输入 BV 返回 `LINK_PARSE_FAILED`；选中条目的 `title`/`bvid`/`duration` 非法返回 `LINK_PARSE_FAILED`；
    - 短链（`b23.tv`/非 B 站 URL）：解析结果含多个不同 BV 返回 `LINK_PARSE_FAILED`；单 BV 仍按 `entry.number` 匹配且既有 `https://example.com` 错误码用例保持；非合集 `title` 保持顶层；`episodeNumber` 保持输入 `p`；
    - `download-contracts` 断言 `LINK_PARSE_FAILED` 文案/重试指引提示完整视频链接且 `needsUser:false` 不变。
  - 实现：新增共享 `extractBilibiliVideoBvid(source)`（`https:`、`www.bilibili.com`/`bilibili.com`/`m.bilibili.com`、`/video/(BV[0-9A-Za-z]+)/?`）；`parseLink` 按输入 BVID 过滤并 1-based 取项，合集取选中条目 `title`、非合集保留顶层 `title`，无输入 BVID 的多 BV 结果直接 `LINK_PARSE_FAILED`；更新 `LINK_PARSE_FAILED` 文案。
  - Verify: `npx vitest run tests/unit/bili23-client.test.ts tests/unit/download-contracts.test.ts` 通过，`npm run typecheck` 通过
  - Depends on: 无

## 2. 字幕获取修复（检查点 CP2）

- [x] 2.1 切换 WBI `player/wbi/v2`、响应身份校验与 `SUBTITLE_MISMATCH` 错误码
  - Files: `src/external/bili-material-client.ts`、`src/shared/download-contracts.ts`、`tests/unit/bili-material-client.test.ts`、`tests/unit/download-contracts.test.ts`
  - Steps: 先写失败的测试（fake HTTP 改为匹配 `/x/player/wbi/v2?` 并按请求 query 回显 `bvid`/`cid`）：
    - 断言字幕请求为 `https://api.bilibili.com/x/player/wbi/v2` 且带 `wts`、`w_rid`、`bvid`、目标 `cid`，不再出现 `/x/player/v2`；
    - 播放器响应 `data.cid`/`data.bvid` 缺失或不符 → `SUBTITLE_MISMATCH`，不写 `.srt`/`video.nfo`；
    - `view` 响应非空 `bvid` 与目标不符 → `DOWNLOAD_FAILED` 且不请求 playurl/字幕；
    - 播放器 `code` 为 `-101`/`-2`/`-111` → `CREDENTIALS_REQUIRED`，其他非 0 → `DOWNLOAD_FAILED`，网络异常 → `NETWORK_ERROR`，响应非对象/`data.subtitle` 结构非法 → `DOWNLOAD_FAILED`；
    - `download-contracts` 错误表加入 `SUBTITLE_MISMATCH`（`needsUser:false`、中文 message/retryAction）；
    - 既有正常字幕用例适配新接口与身份字段，Cookie 仍只发 `api.bilibili.com`。
  - 实现：复用共享 `extractBilibiliVideoBvid`；`BILI_PLAYER_INFO_URL` 改为 `/x/player/wbi/v2`；`writeSubtitles` 接收 `keys`、`durationSeconds`、`userAgent` 并返回 `MaterialDownloadOutcome`，用 `encodeWbiParams({ bvid, cid: String(cid) }, keys, nowSeconds())` 签名；按设计 D4 顺序映射错误；`runDownload` 校验 `viewData.bvid` 并检查 `writeSubtitles` 结果，失败时返回且不写 NFO；`DOWNLOAD_ERROR_TABLE` 新增 `SUBTITLE_MISMATCH`。
  - Verify: `npx vitest run tests/unit/bili-material-client.test.ts tests/unit/download-contracts.test.ts` 通过，`npm run typecheck` 通过
  - Depends on: 1.1

- [ ] 2.2 字幕内容与时长校验、全轨原子校验与无字幕/失败传播
  - Files: `src/external/bili-material-client.ts`、`tests/unit/bili-material-client.test.ts`
  - Steps: 先写失败的测试：
    - 字幕末条结束时间不在 `[duration*0.5 - 60, duration + 60]`（如 190.62s 对 1684s，或超过 duration+60）→ `SUBTITLE_MISMATCH`，无 `.srt`/`.nfo`；
    - 双轨中第一轨合法、第二轨空/非法 cue 或无有效 cue → `SUBTITLE_MISMATCH`，第一轨 `.srt` 也不写；
    - 字幕体响应非对象或 `body` 非数组/空 → `SUBTITLE_MISMATCH`；字幕 URL 不在 HTTPS 白名单或文件名无效 → `DOWNLOAD_FAILED`；字幕 CDN 请求异常 → `NETWORK_ERROR`；
    - 无字幕轨道（`subtitles=[]` 或 `subtitle` 为 null/undefined）且身份匹配 → 成功，无 `.srt`；
    - 目标时长 60s、末条 5.25s 的正常字幕仍成功；覆盖时长的正常字幕写出 `.srt` 和 `video.nfo`。
  - 实现：拆分 `extractSubtitleCues`/`cuesToSrt`（沿用 `subtitleBodyToSrt` 合法性规则）；逐轨解析、校验文件名/URL/内容/时长并生成待写内容到内存，全部通过后统一写 `.srt`，再写 `video.nfo`；常量 `SUBTITLE_DURATION_TOLERANCE_SECONDS = 60`；校验失败返回失败结果不写任何 `.srt` 和 `.nfo`。
  - Verify: `npx vitest run tests/unit/bili-material-client.test.ts` 通过，`npm run typecheck` 通过
  - Depends on: 2.1

## 3. 集成检查

- [ ] 3.1 错误传播与集成回归检查
  - Files: `tests/unit/stage-worker.test.ts`、`tests/integration/task-orchestration.test.ts`（按需）、`tests/unit/download-contracts.test.ts`
  - Steps: 先写失败测试（如缺覆盖）：worker 的 material 作业返回 `SUBTITLE_MISMATCH` 时发布失败事件且 `artifacts: []`；任务编排在 material 失败后阶段为 `failed`、保留 code `SUBTITLE_MISMATCH`、自动链不启动 `subtitle`/`package`、不生成或更新 package；补充 material 正常字幕场景的集成断言（如现有用例仅用旧桩则适配）；运行全量验证。
  - Verify: `npx vitest run tests/unit/stage-worker.test.ts tests/integration/task-orchestration.test.ts tests/unit/download-contracts.test.ts` 通过，`npm test -- --maxWorkers=1 --testTimeout=30000` 通过，`npm run lint` 与 `npm run typecheck` 退出码 0
  - Depends on: 2.2

## 4. 文档回写

- [ ] 4.1 同步架构文档与项目规则中的字幕接口描述
  - Files: `.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/rules/project.md`
  - Steps: 将 `x/player/v2` 描述改为 WBI 签名 `x/player/wbi/v2` 与响应 `cid`/`bvid` 身份校验、字幕内容/时长校验及 `SUBTITLE_MISMATCH` 失败语义，与 `design.md` 和规格变更一致；不改正式规格（阶段 6 同步）。
  - Verify: `git diff --check` 无输出，人工核对两份文档与 `design.md`/规格变更一致
  - No test needed: 只改说明文档，不改变运行行为
  - Depends on: 3.1

## 检查点

- CP1（任务 1.1 完成后）：核对合集/多 P/短链 `parseLink` 用例与实现一致，无非合集标题、`uploader`、`episodeNumber` 语义回退。
- CP2（任务 2.1、2.2 完成后）：核对 `player/wbi/v2` 签名、身份/时长校验、无 SRT/NFO 写入与错误码传播。
- 用户已授权「一口气完成，默认按推荐的来」：检查点无阻塞问题即按推荐继续，不额外停等确认。
