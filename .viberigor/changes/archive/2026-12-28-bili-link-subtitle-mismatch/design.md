# Design

## Context

- 现状（`src/external/bili23-client.ts:222-282`）：`parseLink(source, episodeNumber)` 先调用 `bili23 --no-color parse <source> --json`，随后只按 `entry.number === episodeNumber` 在 `episodes` 中查找条目，并用解析结果顶层 `title` 作为元数据标题。bili23 3.0.0 在视频属于合集（`ugc_season`）时会把合集跨集展开为 `episodes`，`number` 是全局连续序号（合集第 11 集 `number=11`），不是 URL 的 `p`；顶层 `title` 是合集名。因此 `p=1` 会选中合集第 1 个视频并把合集名写进 `task.source`。
- 现状（`src/external/bili-material-client.ts:24,711-784`）：`BILI_PLAYER_INFO_URL` 是旧接口 `https://api.bilibili.com/x/player/v2`，`writeSubtitles()` 返回 `Promise<void>`，网络异常、非 0 业务码、响应合约不符、字幕 URL 被跳过、字幕体解析失败全部静默 `return`/`continue`，`downloadEpisode()` 仍返回 `{ ok: true }`。旧 `player/v2` 存在返回其他视频/缓存字幕的公开案例；当前未登录 Cookie 下两个 BV 实测均返回 0 条字幕轨道，无法还原运行当时响应，但根因链（旧接口 + 无身份校验 + 无时长校验 + 静默成功）已从代码与外部接口资料核实。
- 已归档经验：
  - `.viberigor/changes/archive/2026-12-26-bili23-material-downloader/knowledge.md`：Cookie 只发 `api.bilibili.com`，字幕 CDN 不带 Cookie；`x/player/v2` 原先被当作字幕来源；错误码映射与 `ENOSPC`/ffmpeg 处理已存在。
  - `.viberigor/changes/archive/2026-12-26-bili23-wbi-keys/knowledge.md`：material 已用 nav 获取 WBI key（失败回退 `config.json`），`encodeWbiParams` 已存在并用于 `view`/`playurl`。
  - `.viberigor/changes/archive/2026-12-24-bili23-link-download/knowledge.md`：失败不得静默成功；诊断需脱敏；短链探测在创建任务前调用同一 `parseLink`。
- 正式规格 `.viberigor/specs/bili23-download/spec.md`：`WBI keys are refreshed before parse and for material download`、`Link stage persists metadata or fails without partial writes`、`Material downloader fetches the target episode into an isolated attempt directory` 三条需求及场景为本次修改对象；`subtitle-evidence-package` 不涉及。
- 调用链已核实：`src/worker/stage-worker.ts:461-486` 的 link 阶段将 `canonicalUrl` 与 `episodeNumber` 传给 `parseLink`，成功将 `metadata` 写回；`stage-worker.ts:140-158` 的 `probe-short-link` 直接传用户短链；`src/main/task-orchestration.ts:2237-2246` 将 `parseLink` 返回的 `title/uploader/durationSeconds/bvid` 写入 `task.source`，`episodeNumber` 由创建任务时的 `p` 决定。material 阶段 `stage-worker.ts:491-502` 在 `downloadEpisode` 失败时发布错误事件且 `artifacts: []`，自动链停止。

## Goals / Non-Goals

**Goals:**

- `parseLink` 对 canonical B 站视频 URL 按输入 BVID 定位唯一目标；合集场景返回目标视频的标题、时长与 BVID，不再被全局 `number` 带偏。
- 短链探测坚持“宁失败不猜错”：单 BV 解析结果沿用既有行为；短链解析结果含多个 BV 且无法确定目标时返回 `LINK_PARSE_FAILED`。
- material 字幕获取切换到 WBI 签名 `x/player/wbi/v2`，先校验响应身份（`cid` + `bvid`），再逐轨校验字幕体与时间轴；全部通过后才写入 SRT 与 NFO，失败返回稳定错误码并中止 material。
- 不静默吞错：字幕网络/鉴权/接口/内容/时长失败均映射到共享错误表；无字幕轨道仍保持成功。
- 回归测试先失败后通过，覆盖合集、多 P、短链、WBI 签名、身份错配、时长错配、无字幕、错误传播与 Cookie 边界。

**Non-Goals:**

- 不解析 `b23.tv` 重定向取得真实 BVID；短链指向合集仍返回 `LINK_PARSE_FAILED`。
- 不处理 `need_login_subtitle` 的额外登录提示映射；空轨道仍按无字幕成功。
- 不改变 `subtitle`/`package` 阶段对人工 SRT 的解析、校验与证据打包规则；不在打包阶段追加内容级防御。
- 不修改存量任务、任务包或问题现场目录 `C:\Users\ThinkPad\Desktop\20261228T013816-BV1QnPszSEq5-p1`。
- 不引入 `subtitle_url_v2` 回退、不新增字幕语言检测或翻译。

## Impact Analysis

- **Direct changes**:
  - `src/external/bilibili-video-url.ts`（新）：共享 `extractBilibiliVideoBvid(source)`，统一 external 层从 canonical B 站视频 URL 提取 BVID 的规则，供 `bili23-client` 与 `bili-material-client` 复用。
  - `src/external/bili23-client.ts`：使用共享 BVID helper；新增条目选择逻辑，重写 `parseLink` 匹配与标题选择。
  - `src/external/bili-material-client.ts`：复用共享 BVID helper；`BILI_PLAYER_INFO_URL` 改为 `/x/player/wbi/v2`；`writeSubtitles` 接收 `keys`、`durationSeconds` 并返回 `MaterialDownloadOutcome`；字幕体解析拆出可复用的 cue 提取与时长校验；`runDownload` 校验 `view` 响应的可选 `bvid` 并在字幕失败时不写 NFO。
  - `src/shared/download-contracts.ts`：新增 `SUBTITLE_MISMATCH`；更新 `LINK_PARSE_FAILED` 文案提示完整视频链接。
  - `tests/unit/bili23-client.test.ts`、`tests/unit/bili-material-client.test.ts`、`tests/unit/download-contracts.test.ts`、`tests/unit/stage-worker.test.ts`、`tests/integration/task-orchestration.test.ts`：新增/调整用例与错误传播断言。
  - 文档同步（阶段 6）：`.viberigor/artifacts/project/architecture/architecture.md` 与 `.viberigor/rules/project.md` 中 `x/player/v2` 描述改为 WBI 签名 `x/player/wbi/v2` 与身份/时长校验；受管文件哈希在阶段 7 用 `manifest.mjs record` 重记。
- **Upstream / downstream and interfaces**:
  - 上游：`stage-worker` 的 `probe-short-link` 与 link 阶段经同一 `parseLink` 调用，无需改签名；`task-orchestration` 写 `task.source` 继续使用返回字段，`SUBTITLE_MISMATCH`/`DOWNLOAD_FAILED` 由共享错误表自动映射 `failed` 状态与文案；`LINK_PARSE_FAILED` 的文案/重试指引由共享表统一更新。补 stage-worker 与 task-orchestration 的 material 失败传播测试，不改契约。
  - 外部接口：新增对 `https://api.bilibili.com/x/player/wbi/v2` 的 WBI 签名请求（`bvid`、`cid`、`wts`、`w_rid`），继续携带 Cookie 到 `api.bilibili.com`；字幕 CDN 请求继续不带 Cookie。需要有效 WBI key；`player/wbi/v2` 通常要求登录态，鉴权码映射 `CREDENTIALS_REQUIRED`。
  - 持久契约不变：`task.json.source`、`artifacts`、`package/source.json` 字段不变，仅写入更可信的值。
- **Existing data and state**:
  - 不迁移、不自动修复存量任务；错误任务包保持原样，由用户后续删除重建。
  - 重试 material 继续使用新的 attempt 目录；字幕校验失败时不写 `.srt` 和 `video.nfo`，已合并的 `video.mp4` 留在失败 attempt 中但不会登记为 `current`。

## Decisions

### D1：`parseLink` 按输入 URL 的 BVID 定位目标，而非 `episode.number`

- 从输入 `source` 提取 BVID：共享 helper `extractBilibiliVideoBvid` 仅接受 `https:` 的 `www.bilibili.com`/`bilibili.com`/`m.bilibili.com` 路径 `/video/(BV[0-9A-Za-z]+)/?`（沿用 `bili-material-client.ts:116-134` 的 canonical 校验，并让两处 external 调用共用同一规则，避免第三份副本漂移）；`b23.tv` 短链或非 B 站 URL 视为“无输入 BVID”。`pipeline/canonical-url.ts` 是生产链路 canonicalize 的既有入口，不在本次合并范围。
- 收集 `episodes` 中合法记录的 `bvid` 集合 `distinctBvids`（非空字符串）。
- 有输入 BVID 时：取 `matches = episodes.filter(e => e.bvid === inputBvid)`，按输入 `episodeNumber`（1-based）取 `matches[episodeNumber - 1]`。
  - `matches.length === 0` → `LINK_PARSE_FAILED`（解析结果与输入不一致，不猜测其他视频）。
  - 下标越界（含单条匹配但 `p > 1`）→ `EPISODE_NOT_FOUND`（该 BV 没有该分 P；避免把无效 `p` 推迟到 material 阶段）。
  - 命中后校验字段，返回的 `episodeNumber` 保留输入 `p`，供 material 用 `view.pages` 的 `page === episodeNumber` 定位（目标单 P 的 `pages` 只有 `page=1`）。
- 无输入 BVID（短链）时：
  - `distinctBvids.size > 1` → `LINK_PARSE_FAILED`（短链指向合集，无法确定目标）。
  - `distinctBvids.size <= 1` → 沿用既有 `entry.number === episodeNumber` 查找；存在但字段非法 → `LINK_PARSE_FAILED`，不存在 → `EPISODE_NOT_FOUND`。这样独立单 P/多 P 短链行为不变。
- 放弃方案：继续按 `number` 且用 `p` 匹配（根因所在）；或当合集时用 `p` 当合集内序号（B 站合集页 URL 的 `p` 仍是分 P 号且目标 BV 独立，语义错误）；或单条匹配时无视 `p > 1` 交给 material 迟失败（会让 link 阶段写入有效元数据但用户输入的分 P 不存在，违背验收 2 的越界错误归属）。

### D2：标题语义与 `uploader` 保持

- `isCollection = distinctBvids.size > 1`。选中后校验 `selected.title` 为非空字符串、`selected.bvid` 非空字符串、`selected.duration` 为有限数字。
- 返回 `title = isCollection ? selected.title : parsed.title`；`uploader = parsed.uploader`（顶层保持，合集下可能为空字符串）。按提案本次不补齐 `task.source.uploader`：material 的 `video.nfo` 从 `view.owner.name` 取 UP 主，后台元数据刷新只回填空的 `task.source.title`，不改 `task.source.uploader`；`package/source.json` 继续使用 `task.source.uploader`，可能为空字符串。此取舍在 Risks 记录，不与提案范围冲突。
- 放弃方案：合集也用顶层 `title`（会把合集名写入 `source.title`）；或所有场景都用 `episode.title`（多 P 场景会退化为分 P 标题，改变既有 `source.title` 语义）。

### D3：字幕接口切换 WBI 签名 `x/player/wbi/v2`

- `BILI_PLAYER_INFO_URL = 'https://api.bilibili.com/x/player/wbi/v2'`。
- `writeSubtitles` 使用 `encodeWbiParams({ bvid, cid: String(cid) }, keys, nowSeconds())` 生成查询串，沿用现有 `apiHeaders`（含 Cookie，仅此 `api.bilibili.com` 请求）。`keys` 来自 `runDownload` 已解析的 `resolveWbiKeys(config)`；无 key 已在下载开始前返回 `NETWORK_ERROR`。
- 放弃方案：继续用旧 `player/v2` 只加校验（外部案例表明旧接口本身可能返回串台内容）；无 WBI 签名手拼查询（与现有 `view`/`playurl` 不一致且接口要求签名）。

### D4：先校验响应身份，再校验字幕轨

- `view` 响应：在现有 `code === 0` 与 `data` 校验后，若 `viewData.bvid` 为非空字符串且 `!== 目标 bvid` → `DOWNLOAD_FAILED`（诊断 `video info bvid mismatch`），在 playurl/下载/字幕前中止；`viewData.bvid` 缺失时不新增失败以保持已确认契约与既有桩兼容，真实 B 站响应包含 `bvid`。
- 字幕播放器响应检查顺序：网络异常 → `NETWORK_ERROR`；响应非对象 → `DOWNLOAD_FAILED`；`body.code` 为鉴权码（-101/-2/-111）→ `CREDENTIALS_REQUIRED`；其它非 0 → `DOWNLOAD_FAILED`（诊断 `player info code <code>`）。
- `player` 响应 `code === 0` 后：`data` 必须为对象且 `data.cid === cid`、`data.bvid === bvid`（数值/字符串严格相等，缺失或不符均失败）→ 否则 `SUBTITLE_MISMATCH`，即使没有字幕轨道亦如此（响应身份不可信）。
- `data.subtitle`：为 `null`/`undefined` 时视为 0 轨（成功）；为对象时 `subtitles` 必须是数组，否则 `DOWNLOAD_FAILED`；为数组/字符串/数字等非对象结构 → `DOWNLOAD_FAILED`。
- 放弃方案：只在 `subtitles` 非空时校验身份（无字幕时无法发现串台响应）；只校验 `cid` 不校验 `bvid`（不满足确认的验收条件 5）；要求 `view` 的 `bvid` 必须存在（会让既有测试桩与部分缓存响应失败，错配由 player 身份校验与可选 view 检查共同兜底）。

### D5：字幕内容与时间轴校验、全轨原子写入

- 对每条轨道：
  - 文件名由 `subtitleFileName(track)` 生成；为空或 URL 缺失/不在 HTTPS 字幕主机白名单 → `DOWNLOAD_FAILED`（不再静默跳过）。
  - 字幕 URL 请求异常 → `NETWORK_ERROR`；响应体不是对象或 `body` 不是数组/没有合法 cue → `SUBTITLE_MISMATCH`。
  - cue 解析沿用 `subtitleBodyToSrt` 的合法性规则（`from`/`to` 有限、`from >= 0`、`to >= from`、`content` 非空），拆出 `extractSubtitleCues()` 与 `cuesToSrt()`。
  - 时长校验：`lastCueEnd = max(to)`，`duration = durationSeconds`；当 `duration` 为有限正数时要求 `lastCueEnd <= duration + 60` 且 `lastCueEnd >= duration * 0.5 - 60`（`SUBTITLE_DURATION_TOLERANCE_SECONDS = 60`）；不满足 → `SUBTITLE_MISMATCH`。`duration` 缺失/非正数时跳过时长下限/上限判断（仅做内容解析）。问题字幕 190.62s 对 1684s 的下限 782s 明显失败；60s 短片任何合法 cue 都满足下限，符合既有测试。
- 所有有效轨道（按文件名去重，沿用先到先得）先全部校验并生成 SRT 字符串放入内存 `pendingWrites`；全部通过后才开始统一写文件。任一轨校验失败直接返回失败结果，不写入任何 `.srt`；`runDownload` 收到失败直接返回，不写 `video.nfo`，worker 发布失败事件（`artifacts: []`）并停止自动链。
- 写入阶段的 I/O 失败（如第二轨写盘时 `ENOSPC`/`EACCES`）沿用 `downloadEpisode` 既有异常映射（`DISK_FULL`/`DOWNLOAD_FAILED`）：失败 attempt 目录可能残留已写入的 `.srt` 与已合并的 `video.mp4`，但均不登记为 `current`，后续重试使用新 attempt 目录。清单位于验证记录的“未覆盖的范围/Risks”。
- 放弃方案：逐轨边校验边写（第二轨校验失败会留下第一轨 SRT）；只做身份校验不做时间轴校验（无法覆盖的视频号相同但字幕仍错的情况）；在 subtitle/package 阶段追加防御（用户确认本次只在 material 校验，避免影响手工 SRT 流程）；为写盘加临时文件+重命名（不能消除 rename 中途 I/O 失败，且现有失败 attempt 语义已隔离）。

### D6：错误码与失败传播

- 在 `DOWNLOAD_ERROR_TABLE` 新增：
  - `SUBTITLE_MISMATCH`：`needsUser: false`，message「返回的字幕与目标视频不匹配，已拒绝写入字幕文件。」，retryAction「检查登录状态后重试下载阶段。」。
- 更新既有 `LINK_PARSE_FAILED` 文案：message「解析视频信息失败，链接可能失效、指向合集或返回内容异常。」，retryAction「检查网络与 bili23 配置，使用完整视频链接（含目标 BV 号）后重试。」，让短链指向合集失败时用户知道改用完整链接；错误码与 `needsUser:false` 不变。
- `writeSubtitles` 返回 `MaterialDownloadOutcome`（`{ ok: true }` 或 `{ ok: false, error, diagnostic }`），`fail()` 复用现有 helper；`runDownload` 在成功合并视频后调用，失败直接 `return`，成功后再写 `video.nfo`。
- 放弃方案：继续 `void` 静默返回；为字幕失败专门抛异常走外层 `DOWNLOAD_FAILED`（会丢失 `SUBTITLE_MISMATCH`/`CREDENTIALS_REQUIRED`/`NETWORK_ERROR` 区分）。

### D7：测试策略

- 新测试先写并确认失败，再实现（阶段 4 每任务一次提交）。
- `bili23-client.test.ts`：合集事实夹具（12 个 BV 或精简 3 个 BV，顶层合集名，目标条目 `number=11`，`p=1`）、多 P 同 BV 的 `p=2`/越界、单条匹配 `p=2` → `EPISODE_NOT_FOUND`、解析不含输入 BV、字段缺损、短链多 BV 不猜测、短链单 BV 仍成功、非合集标题保持顶层、`episodeNumber` 保持输入、`LINK_PARSE_FAILED` 重试文案提示完整链接。
- `bili-material-client.test.ts`：fake HTTP 改为匹配 `/x/player/wbi/v2?`，按请求 query 回显 `data.bvid`/`data.cid`；断言 URL 含 WBI `wts`/`w_rid`、`bvid`、`cid`，不再出现 `/x/player/v2`；身份 cid 错、bvid 错/缺失 → `SUBTITLE_MISMATCH` 且无 `.srt`/`.nfo`；`view` 返回不同 `bvid` → `DOWNLOAD_FAILED`；字幕末条过短/过长 → `SUBTITLE_MISMATCH` 且无 `.srt`；多轨中第二轨失败不写第一轨；无字幕轨成功；播放器鉴权码 → `CREDENTIALS_REQUIRED`；播放器网络异常 → `NETWORK_ERROR`；字幕 CDN 异常 → `NETWORK_ERROR`；空字幕体/非法体 → `SUBTITLE_MISMATCH`；正常短字幕（duration 60s，末条 5.25s）仍成功；Cookie 只发 `api.bilibili.com`。
- `download-contracts.test.ts`：错误条目清单加入 `SUBTITLE_MISMATCH`，断言 `needsUser:false`、中文 message/retryAction；断言 `LINK_PARSE_FAILED` 文案含完整视频链接指引。
- 错误传播：`stage-worker.test.ts` 或 `task-orchestration.test.ts` 增加 material 返回 `SUBTITLE_MISMATCH` 时任务阶段 `failed`、code 透传、自动链不启动 subtitle/package、不生成/更新 package 的断言。
- 既有 `https://example.com` 解析用例继续按“无输入 BVID + 单 BV”回退路径工作；不修改其期望。
- AC10 验证方式：阶段 5 在改动前后对问题现场目录 `C:\Users\ThinkPad\Desktop\20261228T013816-BV1QnPszSEq5-p1` 生成文件清单与关键文件 SHA-256 快照并比对一致；在仓库改动/日志/需求产物中搜索 `SESSDATA` 与 Cookie 字段值确认无匹配。快照结果写入 `verification.md`（不写入 Cookie 值）。
- 真实接口核对（S9）：阶段 5 用本机现有 `cookie.json`（不打印 Cookie）向 `api.bilibili.com/x/player/wbi/v2` 发起一次 WBI 签名请求（目标 `BV1QnPszSEq5`/`cid=36496805631`）与一次 `view` 请求，记录 `code`、`data.bvid`/`data.cid` 是否存在、字幕轨道数、`need_login_subtitle`；若登录态失效导致无轨道，记录为“真实登录态字幕获取未验证”的环境限制，不伪造通过；若字段形状与设计不符，立即回到阶段 2 修订 `data.bvid`/`data.cid` 校验规则。

## Compatibility

- `ParseLinkOutcome` 字段集合不变（`title/uploader/durationSeconds/bvid/episodeNumber`）；`probe-short-link` 与 link 调用签名不变。
- `MaterialDownloadOutcome` 结构不变；新增错误码是向后兼容的字符串扩展，旧任务中不存在该 code。
- `task.json` 与 `package/source.json` 持久字段不变；不新增迁移。
- 无数据库/版本迁移窗口；回滚只需回退本次代码与规格。

## Regression Scope

- `tests/unit/bili23-client.test.ts` 全部用例（含 WBI sync、诊断脱敏）。
- `tests/unit/bili-material-client.test.ts` 全部用例（DASH 选择、备份回退、ENOSPC、ffmpeg、无字幕、Cookie 边界）。
- `tests/unit/stage-worker.test.ts`（link 失败/元数据透传、material 失败传播）。
- `tests/unit/download-contracts.test.ts`（新增错误码与文案）。
- `tests/integration/task-orchestration.test.ts` 与 `tests/integration/local-scaffold-flow.test.ts` 中短链探测、link 元数据写入、material 失败停链相关用例。
- 全量 `npm test -- --maxWorkers=1 --testTimeout=30000`、`npm run lint`、`npm run typecheck`、`D:\Git\bin\sh.exe tools/check-commit-msg.sh --range <起点>..HEAD`、`node .agents/skills/vr-onboard/scripts/manifest.mjs verify`（阶段 7 更新哈希后）。

## Rollback

- 单次 revert 本次阶段 4–6 提交即可恢复旧 `parseLink` 行为与旧 `player/v2` 字幕获取；无外部状态、无数据库迁移、无数据改写。已生成的失败 attempt 目录按既有任务重试/删除机制处理，不需要回滚脚本。回滚后重跑 `npm run lint`、`npm run typecheck` 与对应单测/全量测试确认恢复原行为。

## Checkpoints

- **CP1（任务 1.1 完成后）**：核对合集/多 P/短链 `parseLink` 用例与实现一致，确认没有改变非合集标题、`uploader`、`episodeNumber` 语义；通过后继续字幕任务。
- **CP2（任务 2.1 与 2.2 完成后）**：核对 `player/wbi/v2` URL/签名、身份/时长校验、无 SRT/NFO 写入与错误码传播；通过后进入集成检查。
- 用户已授权「一口气完成，默认按推荐的来」，检查点无阻塞问题即按推荐继续，不额外停下询问。

## Risks / Trade-offs

- 真实 `player/wbi/v2` 响应字段与测试桩假设不一致（如 `data.bvid` 缺失或类型不同）→ 已用公开接口资料核实 `data.bvid`/`data.cid` 存在；验收条件 5 明确要求严格校验，若真机缺字段会显式失败（`SUBTITLE_MISMATCH`），不会静默过。阶段 5 做真实接口核对（现有登录态）并记录结果；若登录态失效导致 0 轨道，则标注“真实登录态字幕获取未验证”。
- 时长容差 `[0.5*duration - 60, duration + 60]` 对极短视频放宽下限；对目标场景（1684s vs 190s）足够严格，且保持既有 60s 测试通过 → 阈值作为常量集中定义并在规格中写明。
- 校验失败时已合并的 `video.mp4` 留在失败 attempt 目录；I/O 失败时可能残留部分 `.srt` → material 阶段失败且 `artifacts` 不登记为 `current`，重试写入新 attempt；说明在验证记录中。
- 短链指向合集由“可能选错”变为 `LINK_PARSE_FAILED` → 更安全且符合确认取舍；错误表文案提示改用完整视频链接。
- `task.source.uploader` 在合集解析顶层为空时仍为空（本次不补齐）→ `video.nfo` 使用 `view.owner.name`；`package/source.json` 的 uploader 可能为空字符串，已按提案范围记录为已知限制，后续如需补齐另开变更。
- 真实登录态与网络不可在自动化测试中稳定复现 → 用 fake HTTP 桩覆盖协议契约，阶段 5 另做一次不打印 Cookie 的真实接口响应形状核对。

## Open Questions

- 无（阶段 1 的 5 项取舍已由用户授权按推荐确认，其余实现细节已在本设计定下）。

## Engineering Review

- 独立只读子 agent 按 `vr-critique` 清单评审初稿：**必须解决 0 项**，建议解决 9 项（S1–S9），可以不管 6 项（N1–N6），结论“可以进入阶段 3”。
- 已吸收全部建议项：
  - S1：D1 改为同 BV 匹配按 `episodeNumber` 1-based 取项，单条匹配且 `p>1` 返回 `EPISODE_NOT_FOUND`；D7 补用例。
  - S2：D2/Risks 如实写 `task.source.uploader` 合集顶层可能为空且本次不补齐（后台刷新只回填 title）。
  - S3：D5/Risks 把“校验失败不写任何 `.srt`”与写盘 I/O 失败残留区分。
  - S4：D4 增加 `view` 响应 `bvid` 可选校验（不同 → `DOWNLOAD_FAILED`）与测试。
  - S5：D6 更新 `LINK_PARSE_FAILED` 文案提示完整视频链接。
  - S6：提案与设计补 `WBI keys` 需求变更；阶段 6 同步 `architecture.md`、`rules/project.md`。
  - S7：D7 补 `download-contracts`/stage-worker/任务层传播测试与 AC10 现场快照、Cookie 字符串检查方式。
  - S8：新增共享 `src/external/bilibili-video-url.ts` 统一 external 层 BVID 提取。
  - S9：D7/验证计划加入阶段 5 真实 `player/wbi/v2` 与 `view` 响应形状核对（不输出 Cookie）。
- 可以不管项（N1–N6）维持实现细节处理：单条非法 cue 仍跳过、无合法 cue 失败；同名轨先到先得；`data.subtitle` 非对象结构按 `DOWNLOAD_FAILED`；测试桩按请求 query 回显身份；`page.duration` 优先于 `viewData.duration`；回滚后重跑全量回归已写入 Rollback。
