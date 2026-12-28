---
modules: [external, worker, shared]
tags: [bili23, bilibili, parse, collection, bvid, wbi, subtitle, mismatch, player-wbi-v2, error-contract, cookie-boundary]
problem_type: 缺陷
---

# 经验记录：bili-link-subtitle-mismatch

## 现象

- 任务 `20261228T013816-BV1QnPszSEq5-p1` 的 `video.mp4` 与 `video.nfo` 属于 `BV1QnPszSEq5`《秦始皇…》（1684s，cid `36496805631`），但 `task.json.source` 与 `package/source.json` 记录了合集第 1 集 `BV1QS3TzHEca`《古墓.风水》（2075s），`ai-zh.srt` 则是「镜头膜」视频字幕（102 cues，末条 190.62s），全阶段却均为 `succeeded`。
- 触发输入是带合集/分 P 的 B 站视频链接和登录态字幕获取；表现是元数据、字幕与真实下载内容错配，且任务包仍被标记成功。

## 根因

- `bili23 --no-color parse "<url>" --json` 对合集展开 12 个不同 BV 的分集时，`episodes[].number` 是跨集合的全局显示序号，不是 URL 的 `p` 参数。实测目标 `BV1QnPszSEq5` 在 `episodes[10]`（`number=11`、`duration=1684`、`cid=36496805631`），顶层 `title` 是合集名「古墓.风水」、`uploader` 为空；旧 `parseLink` 用 `entry.number === p` 取到 `number=1` 的 `BV1QS3TzHEca`，并写入顶层合集标题。
- 旧字幕实现请求非 WBI 的 `x/player/v2`，不核对返回 `data.cid`/`data.bvid` 是否等于目标，也不校验字幕时间轴与目标视频时长；`writeSubtitles()` 返回 `void`，请求失败、非 0、解析失败全部 `return`/`continue` 静默吞掉，`downloadEpisode()` 仍成功。公开案例（yt-dlp PR #11708 等）记录旧接口可能返回其他视频的字幕。

## 失败的尝试

- 不修复而依赖旧 `x/player/v2` 并静默跳过异常字幕：会继续产出看似成功却内容错配的任务包；本次改为 WBI 签名接口 + 身份/时长硬校验 + 失败传播。
- 尝试用当前环境真实请求 `x/player/wbi/v2` 核对字幕响应形状时，B 站风控返回 HTTP 412 / `code=-412`，未取得 `data.bvid`/`data.cid`/字幕字段形状；`nav` 与 `x/web-interface/wbi/view` 的真实形状已核对成功。不能用假响应冒充实测通过。
- 不解析 `b23.tv` 重定向来猜合集目标：按已确认取舍，输入无 BVID 且解析结果含多个不同 BV 时直接 `LINK_PARSE_FAILED`，要求改用完整视频链接。

## 有效的方案

- 共享 `extractBilibiliVideoBvid` 提取完整 B 站视频 URL 的 BVID；`parseLink` 先在 `episodes` 中筛选 `bvid === 输入 BVID`，再按输入 `p`（1-based）取同 BV 的第 `episodeNumber` 项；0 条匹配返回 `LINK_PARSE_FAILED`，单条匹配但 `p>1` 或越界返回 `EPISODE_NOT_FOUND`。无 BVID 可提取（短链）时，解析结果含多个不同 BV 返回 `LINK_PARSE_FAILED`，否则保持按 `entry.number` 匹配。合集（多个不同 BV）的 `source.title` 取目标条目标题，非合集保留顶层标题；返回的 `episodeNumber` 保留输入 `p` 供 material 按 `view.pages[].page` 匹配。
- 字幕请求改用 WBI 签名 `x/player/wbi/v2`（`bvid` + 目标 `cid` + `wts`/`w_rid`），Cookie 仍只发往 `api.bilibili.com`。`code===0` 时要求 `data` 为对象且 `data.cid`/`data.bvid` 与目标完全相等，否则 `SUBTITLE_MISMATCH`；`x/web-interface/wbi/view` 返回非空 `bvid` 且不同则提前 `DOWNLOAD_FAILED`（缺失 `bvid` 保持兼容成功）。
- 对每条列出的字幕轨解析 `body[{from,to,content}]`：单条非法 cue 跳过，全无合法 cue 则 `SUBTITLE_MISMATCH`；用 `lastCueEnd = max(to)` 与目标页时长校验，要求落在 `[duration*0.5 - 60, duration + 60]` 内（时长容差 `SUBTITLE_DURATION_TOLERANCE_SECONDS = 60`）。全轨先校验并只在内存生成 SRT，全部通过后才统一写盘；失败不写任何 `.srt` 和 `video.nfo`，已合并的 `video.mp4` 留在失败 attempt 不登记 `current`。
- 新增共享错误码 `SUBTITLE_MISMATCH`（`needsUser:false`，提示拒绝写入并检查登录状态后重试）；播放器鉴权码 `-101`/`-2`/`-111` 映射 `CREDENTIALS_REQUIRED`，网络失败 `NETWORK_ERROR`，其余接口/内容异常 `DOWNLOAD_FAILED`；`data.subtitle` 缺失/为 null 或 `subtitles=[]` 仍成功（无字幕由后续 subtitle 阶段处理）。stage-worker 失败时返回 `artifacts: []`，编排停在 material，subtitle/package 不运行，任务包不更新。

## 验证证据

- `tests/unit/bili23-client.test.ts` 与 `download-contracts.test.ts`：45 项通过，覆盖合集按输入 BVID/target title、多 P、越界、缺 BV、非法字段、短链合集失败与单 BV 兼容、错误文案。
- `tests/unit/bili-material-client.test.ts`：25 项通过，覆盖 WBI `/x/player/wbi/v2` 参数与错误接口不请求、Cookie 边界、身份缺失/不符、view bvid 不匹配/缺失兼容、时长过短/过长、双轨第二轨失败原子回滚、非法轨道/URL/字幕体、空/无字幕成功、鉴权/网络错误、无 .srt/.nfo 断言。
- `tests/unit/stage-worker.test.ts`、`tests/integration/task-orchestration.test.ts`：`SUBTITLE_MISMATCH` 透传、`artifacts: []`、停链、package 不变断言通过；任务 3.1 目标 3 文件 82 项通过。
- 真实 `bili23 --no-color parse "https://www.bilibili.com/video/BV1QnPszSEq5?p=1" --json`：12 集、12 个不同 BV、顶层标题「古墓.风水」、目标 `BV1QnPszSEq5` 为 `number=11`/1684s/`cid=36496805631`，与回归夹具一致。
- 阶段 5：规格一致性第 1 轮发现 `code=0` 缺 `data`/`data.cid` 错误返回 `DOWNLOAD_FAILED`，按 `SUBTITLE_MISMATCH` 修正（W1 修复 `dd6dbf8`，第 2 轮无 CRITICAL/WARNING）；独立审查 0 CRITICAL/0 WARNING/2 SUGGESTION（非对象字幕轨过滤记为已知限制；补 `view` 无 `bvid` 兼容测试）。`npm run lint`、`npm run typecheck`、`npm run make` 退出 0；全量 48 文件中 47 通过（596 通过、3 跳过），仅基线已知 `tests/unit/task-lock.test.ts` 的 R2 计时敏感用例失败（与本次无关）。
- 安全与现场：问题任务目录 11 个文件改动前后大小/SHA-256 完全一致；工作区、临时目录与需求产物扫描本机 4 个 Cookie 字段值均 0 匹配；`Cookie` 测试断言仅向 `api.bilibili.com` 发送。
- 未覆盖：真实登录态字幕字段形状被 HTTP 412 风控阻拦未验证；真实桌面 GUI 未自动化走查。

## 预防

- 解析外部平台的合集/分集时，必须用稳定标识（BVID/cid）定位目标，不要把展示序号（`number`）当作 URL 参数；对无法确定目标的短链合集直接失败而不是猜第 1 集。
- 外部字幕/内容接口的响应必须同时做身份（`cid`/`bvid`）与内容合理性（合法 cue、覆盖目标时长）校验；所有轨道先校验/内存转换，全部通过后再统一写盘，避免半成品和静默成功。
- 所有外部内容异常应返回稳定错误码并传播到阶段失败与停链；不要把 catch 后 `continue`/`return` 当作降级成功。
- 在交付验收中区分真实接口核对与测试桩；风控 412 等未验证路径如实写入「未覆盖的范围」，不要伪造通过。
- Cookie 只允许在 `src/external` 读取并向 `api.bilibili.com` 发送；测试与验收扫描不得打印 Cookie 值。真实登录态字幕获取待在低风控环境或人工本地任务中复验（可用目标任务重建验证）。
