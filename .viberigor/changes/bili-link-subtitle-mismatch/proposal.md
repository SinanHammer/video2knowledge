# Proposal

## Why

任务 `20261228T013816-BV1QnPszSEq5-p1` 生成了「视频内容正确、源元数据与提取证据却属于另一个视频」的任务包：

- 实际 `video.mp4`（ffprobe 1683.711667s）与 `video.nfo` 是 `BV1QnPszSEq5`《秦始皇真的是暴君吗？…》（1080P，1684s，UP 主脑洞乌托邦）。
- `task.json.source`、`package/source.json` 却记录 `bvid=BV1QS3TzHEca`、`title=古墓.风水`、`durationSeconds=2075`。
- `ai-zh.srt` 是「苹果手机镜头膜」视频的字幕（102 条，末条结束于 `00:03:10,620`，SHA-256 `2c2c2710…e0e9`），`package/evidence/CHUNK-001.md`、`evidence.json` 均基于该字幕生成；全阶段却均为 `succeeded`，任务包不可信。

复现与根因：

1. `bili23 --no-color parse "https://www.bilibili.com/video/BV1QnPszSEq5?p=1" --json` 把带合集的视频展开为 12 个不同 BV 的分集，顶层 `title` 为合集名「古墓.风水」，目标 `BV1QnPszSEq5` 是 `episodes[10]`（`number=11`、`cid=36496805631`、`duration=1684`）。`src/external/bili23-client.ts` 的 `parseLink` 直接按 `entry.number === episodeNumber` 取 `p=1` 对应的第 1 条，得到 `BV1QS3TzHEca`（`cid=30823288663`、`duration=2075`），并把合集标题写进 `task.source.title`。`number` 在 bili23 3.0.0 中是全局显示序号（合集跨集连续），不是 URL 的 `p` 参数。
2. `src/external/bili-material-client.ts` 使用旧接口 `https://api.bilibili.com/x/player/v2` 获取字幕，不核对返回的 `cid`/`bvid` 是否等于目标，不校对字幕时间轴与目标视频时长，`writeSubtitles()` 返回 `void` 且把请求失败、非 0 返回、解析失败全部 `return`/`continue` 静默吞掉，`downloadEpisode()` 仍返回成功。B 站旧 `player/v2` 接口存在返回过期/串台字幕的公开案例（如 yt-dlp PR #11708 及多个开源客户端记录），推荐改用 WBI 签名的 `/x/player/wbi/v2`。当前 Cookie 下实测两个 BV 的 `player/v2` 字幕轨道均为 0（`nav` 返回 `code=-101, isLogin=False`），任务运行当时的接口响应没有日志留存，因此「当时具体返回了哪条串台 URL」无法直接复现，但代码层面的缺陷链是确定的：旧接口 + 无身份/时长校验 + 静默成功。

不修会继续产出看似成功却内容错配的任务包，污染下游提取结果，用户也无法从阶段状态判断字幕不可信。本次同时修复链路解析选错目标和字幕获取无校验两个缺陷。

## Classification

- **Type**: bug
- **Level**: L3（C3/R3：改 `external` 层的链接解析与字幕获取逻辑，新增共享错误码并触及 B 站外部接口与登录态；影响核心产物可信度，需阶段 2 方案评审与阶段 5 独立审查）

## What Changes

1. **按输入 URL 的 BVID 定位目标条目**
   - `parseLink` 从输入 B 站视频 URL 提取 BVID，在 `episodes` 中先按 `bvid` 过滤：
     - 按同 BV 条目顺序取第 `episodeNumber` 项（1-based），不再用 `entry.number === episodeNumber` 与合集全局序号比较；单 P（单条匹配）时 `p=1` 选中该条，`p>1` 越界返回 `EPISODE_NOT_FOUND`；返回的 `episodeNumber` 仍是输入 `p` 值，供后续 material 按目标视频分 P 定位。
     - 多 P（多个同 BV 匹配）：按同 BV 条目顺序取第 `episodeNumber` 项（1-based）；越界返回 `EPISODE_NOT_FOUND`。
     - 匹配列表为空（解析结果不含输入 BVID）：返回 `LINK_PARSE_FAILED`，不再猜测其他视频。
   - 输入源无法提取 BVID（`b23.tv` 短链探测）时：解析结果只有一个 BV（独立单 P/多 P）仍按既有 `number` 规则匹配，保持短链创建流程；解析结果包含多个不同 BV（短链指向合集视频）时无法确定目标，返回 `LINK_PARSE_FAILED`，不再猜测合集第 1 集。本次不新增短链重定向解析。
   - 选中条目的 `title`/`bvid`/`duration` 字段不合法时返回 `LINK_PARSE_FAILED`。
   - `title` 语义：解析结果包含多个不同 BV（合集场景）时，返回选中的目标条目 `title`（目标视频标题），不再用合集顶层标题；非合集（单视频/多 P）保持顶层 `title`。
2. **字幕获取改用 WBI 签名接口并强校验**
   - `BILI_PLAYER_INFO_URL` 改为 `https://api.bilibili.com/x/player/wbi/v2`，用既有 `encodeWbiParams({ bvid, cid }, keys, nowSeconds())` 签名，请求携带 `bvid` 与目标 `cid`；Cookie 仍只发往 `api.bilibili.com`，字幕 CDN 请求不带 Cookie。
   - 校验播放器响应身份：`code === 0` 时要求 `data.cid === 目标 cid` 且 `data.bvid === 目标 bvid`；任一缺失或不符即判定字幕校验失败。
   - 校验字幕内容与时间轴：仍只使用既有 HTTPS 字幕主机白名单；对每个列出的字幕轨道解析 `body[{from,to,content}]`，空/不可解析视为校验失败；令 `lastCueEnd = max(to)`、`duration = 目标页 durationSeconds`，当 `lastCueEnd > duration + 60` 或 `lastCueEnd < duration * 0.5 - 60`（视频时长不足一半且差距超过 60 秒容差）时判定字幕与目标视频时长不匹配。
   - 新增共享错误码 `SUBTITLE_MISMATCH`（`needsUser: false`，文案说明返回字幕与目标视频不匹配、已拒绝写入，重试指引为可重试下载阶段并检查登录状态）。
   - `writeSubtitles` 改为返回结构化成功/失败结果；`downloadEpisode` 在字幕请求失败、非 0 返回、响应身份不符、字幕内容/时长校验失败时返回失败，不再静默跳过或仍然成功：
     - 播放器接口鉴权错误码映射 `CREDENTIALS_REQUIRED`；网络失败映射 `NETWORK_ERROR`；其他接口/内容异常按既有映射或 `DOWNLOAD_FAILED`；身份/时长不符返回 `SUBTITLE_MISMATCH`。
     - 校验失败的轨道不写入任何 `.srt`，不生成后续 NFO/成功产物记录，material 阶段失败并停止自动链（不进入 subtitle/package）。
   - 当播放器接口返回 `code=0` 且确实没有任何字幕轨道时，保持「字幕缺失仍允许 material 成功」的既有行为（不生成 SRT，由后续 subtitle 阶段处理）。

## Existing Behavior To Preserve

- 单 P、多 P 视频的 `parseLink` 既有字段输出：`uploader` 取自解析结果顶层，`durationSeconds` 取自目标条目，返回的 `episodeNumber` 等于输入 `p`；非合集的 `title` 仍取顶层标题。
- `b23.tv` 短链探测与任务创建流程本身不变；独立单 P/多 P 短链仍可创建任务。仅短链指向合集（解析结果含多个 BV）时不再静默选错，改为 `LINK_PARSE_FAILED`。
- material 阶段其余行为不变：`x/web-interface/wbi/view` 定位 `page === episodeNumber` 的 `cid`、`x/player/wbi/playurl` 选流（`qn=80`、`fnval=4048`、优先 `avc1` 等）、DASH 下载与备份回退、`ffmpeg` 合并 `video.mp4`、写入 `video.nfo`、媒体请求不带 Cookie、字幕主机白名单、字幕文件名 `ai-<lang>.srt`/`human-<lang>.srt`、失败/重试使用新 attempt 目录。
- 既有错误码及映射（`CREDENTIALS_REQUIRED`、`NETWORK_ERROR`、`DISK_FULL`、`FFMPEG_MISSING`、`DOWNLOAD_FAILED` 等）与阶段失败展示方式不变；仅新增 `SUBTITLE_MISMATCH`。
- 无字幕轨道时 `material` 仍成功；手动放置 SRT、字幕发现/排序/解析与证据包打包规则（`subtitle-processor`、`evidence-package`、`subtitle-evidence-package` 规格）本次不改。
- 不修改问题现场任务目录 `C:\Users\ThinkPad\Desktop\20261228T013816-BV1QnPszSEq5-p1` 及其产物，也不自动迁移/重建存量任务。

## Acceptance Criteria

1. 合集场景测试：输入 `https://www.bilibili.com/video/BV1QnPszSEq5?p=1` 的解析结果含多个 BV、顶层标题为合集名时，`parseLink` 返回 `bvid=BV1QnPszSEq5`、目标条目的 `durationSeconds` 与目标视频标题（不返回第 1 集 `BV1QS3TzHEca`，不返回合集标题）。
2. 多 P 同 BV 场景：`p=2` 选中该 BV 的第 2 个条目；`p` 超出该 BV 条目数返回 `EPISODE_NOT_FOUND`；解析结果不含输入 BV 返回 `LINK_PARSE_FAILED`；选中条目字段缺损返回 `LINK_PARSE_FAILED`。
3. 短链探测：单 BV 解析结果仍能探测成功；解析结果含多个 BV 且输入为 `b23.tv` 短链时返回 `LINK_PARSE_FAILED`，不创建指向错误 BV 的任务。
4. 字幕接口：请求 `https://api.bilibili.com/x/player/wbi/v2` 且带 WBI 签名（`w_rid`、`wts`）、`bvid`、目标 `cid`；不再请求 `/x/player/v2`；`Cookie` 只出现在发往 `api.bilibili.com` 的请求，字幕 CDN 请求无 Cookie。
5. 身份校验：播放器响应 `data.cid` 或 `data.bvid` 与目标不符/缺失时，material 阶段失败并返回 `SUBTITLE_MISMATCH`，不写入任何 `.srt`；`view` 响应携带与目标不同的 `bvid` 时 material 失败并返回 `DOWNLOAD_FAILED`，不下载或写入字幕。
6. 时长校验：字幕末条结束时间超出目标时长 60 秒以上，或低于目标时长一半且差距超过 60 秒时，material 阶段失败并返回 `SUBTITLE_MISMATCH`，不写入 `.srt`；覆盖目标时长的正常字幕成功写出 `.srt`。
7. 字幕失败传播：`SUBTITLE_MISMATCH` 在共享错误表中定义（`needsUser:false`、message、retryAction），任务阶段显示为 `failed` 且带该错误码，自动链停在 material，不进入 subtitle/package，任务包不更新。
8. 无字幕轨道场景：播放器响应 `code=0` 且 `subtitles=[]` 时 material 仍成功；播放器接口鉴权错误映射 `CREDENTIALS_REQUIRED`、网络失败映射 `NETWORK_ERROR`，不静默假装成功。
9. 回归与质量：新增测试先失败再通过；`npm run lint`、`npm run typecheck` 退出 0；`bili23-client`、`bili-material-client` 相关单测与全量测试通过（计时类偶发失败按基线复跑确认）。
10. 安全与现场保护：仓库、日志和本需求产物中不出现 Cookie 值；问题现场任务目录内容未被修改。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `bili23-download`:
  - 修改需求 `WBI keys are refreshed before parse and for material download`（material 的字幕请求也改用 WBI 签名 `x/player/wbi/v2`，三个 B 站 API 请求均带 `wts`/`w_rid`）。
  - 修改需求 `Link stage persists metadata or fails without partial writes`（按输入 BVID 定位目标条目、合集标题语义、短链合集不猜测、失败错误码场景）。
  - 修改需求 `Material downloader fetches the target episode into an isolated attempt directory`（改用 `x/player/wbi/v2`、响应 `cid`/`bvid` 与字幕时长校验、失败返回 `SUBTITLE_MISMATCH` 并中止而非静默跳过、无字幕轨道仍成功；`view` 返回不同 `bvid` 时失败）。

## Impact

- 直接修改：`src/external/bili23-client.ts`、`src/external/bili-material-client.ts`、`src/shared/download-contracts.ts`、对应单测；如签名调整需要，同步 `src/worker/stage-worker.ts`。`src/main/task-orchestration.ts` 预期通过共享错误表自然展示 `SUBTITLE_MISMATCH`，仅在测试需要时补充。
- 规格变更：阶段 3 在需求目录生成 `specs/bili23-download/spec.md` 的 MODIFIED/场景变更；`subtitle-evidence-package` 不改。
- 调用方/外部接口：仅 `stage-worker` 调用两个客户端；外部依赖从旧 `player/v2` 改为 WBI 签名的 `player/wbi/v2`，需有效 WBI key 与登录态才能获取真实字幕；旧接口串台风险由新接口和校验共同兜底。
- 存量数据：不迁移、不修复、不删除已有任务与任务包；受影响的错误任务包需用户后续自行删除并重建。
- 行为变化：`b23.tv` 短链指向合集视频时由「可能选错第 1 集」变为 `LINK_PARSE_FAILED`，需用户改用完整视频链接或后续另行扩展短链重定向解析。

**阶段 1 已确认取舍（2026-12-28，按用户「一口气完成，默认按推荐的来」确认）**
- 新增错误码名称定为 `SUBTITLE_MISMATCH`（`needsUser:false`）。
- 时长容差采用「末条结束时间须在 `[duration*0.5 - 60, duration + 60]` 内」。
- 短链指向合集时不猜测并返回 `LINK_PARSE_FAILED`（本次不解析 `b23.tv` 重定向取得真实 BV）。
- 合集场景 `source.title` 取目标条目标题，非合集保持顶层标题。
- 仅在 material 获取字幕时校验，不改 subtitle/package 阶段对手工 SRT 的既有规则。
