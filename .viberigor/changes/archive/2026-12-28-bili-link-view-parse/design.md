# Design

## Context

- 现场任务 `20261228T082046-BV1E7wtzaEdq-p1`：`bili23 3.0.0` 的 `parse` 对单 P 视频走 `single_parser()`，引用已不存在的 `Translator.EPISODE_TYPE`，退出码 4；应用将其映射为 `LINK_PARSE_FAILED`。同一版本的 `download` 已确认是占位实现、合集按全局展示 `number` 选错 BV、WBI key 缺失时 `parse` 崩溃。
- 现状入口：`src/worker/stage-worker.ts` 的 `link` 与 `probe-short-link` 都调用 `Bili23Client.parseLink()`；`parseLink()` 先取 `nav` WBI key 写 `config.json`，再调用 `bili23 --no-color parse`，按输入 BVID 过滤 `episodes` 后按 1-based 序号选取；短链由 `src/main/task-orchestration.ts` 在创建任务前探测，规范化 URL 后创建任务。
- 现有可复用能力：`src/external/bili-login-client.ts` 的 `requestJson()` 已统一 HTTPS/代理/超时/错误处理，`bili-metadata-client.ts` 与 `bili-material-client.ts` 已匿名或带凭据调用 B 站 API；`bili-wbi-client.ts` 只在 material 阶段使用。`src/external/bilibili-video-url.ts` 已能从完整视频 URL 提取 BVID。
- 归档经验 `2026-12-28-bili-link-subtitle-mismatch/knowledge.md`：不要把展示序号当目标分 P；响应的身份字段必须与目标严格核对；所有外部内容异常必须返回稳定错误码并传播，不能静默成功；Cookie 只允许留在 `src/external` 且只在确需认证的请求里发送。本次用 `x/web-interface/view` 的 `data.bvid` 与 `data.pages[].page` 定位目标，匿名请求不带 Cookie，字段校验失败一律显式失败；同时 `probe-short-link` 只信任重定向后的完整视频 URL，不猜合集目标。

## Goals / Non-Goals

**Goals:**

- `link` 阶段和 `probe-short-link` 改走应用内 B 站公开接口，彻底移除 `bili23 parse` 与 WBI key 同步到 `bili23 config.json` 的依赖。
- `b23.tv` 短链在应用内通过 HTTPS 重定向解析出 BVID 与分 P，再按同一 `view` 规则校验。
- 统一错误语义和 `LINK_PARSE_FAILED` 文案，保留 `environment` 与 `material` 既有行为。

**Non-Goals:**

- 不删除 `bili23` 的 `environment` 探测（版本、配置路径、配置初始化、`cookie.json` 存在性）。
- 不改 `material` 的 WBI 签名、Cookie 读取、媒体下载与字幕校验。
- 不自动重建、迁移或重试存量失败任务；不修改用户任务现场目录。
- 不改 `canonicalizeVideoInput` 对完整 URL/BV 的本地规范化与去重行为。

## Impact Analysis

- **Direct changes**:
  - 新增 `src/external/bili-link-client.ts`：`parseVideoLink(source, episodeNumber)` 与 `probeShortLink(source, episodeNumber, episodeSpecified)`，共享 `view` 校验与短链 HTTPS 重定向。
  - `src/external/bili-login-client.ts`：`requestJson()` 响应补充 `location?: string`，用于读取重定向 `Location`，保持原有代理/超时/412/错误映射。
  - `src/external/bili23-client.ts`：删除 `parseLink()`、`syncWbiKeys()` 与 WBI 依赖，保留 `probeEnvironment`、`resolveConfigPath`、`snapshotAttemptDir`、`verifyArtifacts`。
  - `src/shared/download-contracts.ts`：更新 `LINK_PARSE_FAILED` 文案；`probe-short-link` 请求增加可选 `episodeSpecified` 布尔（未提供按 `true` 兼容旧调用）。
  - `src/worker/stage-worker.ts`：`StageWorkerClient` 增加 `probeShortLink`；`link` 与 `probe-short-link` 作业改接新客户端。
  - `src/main/task-orchestration.ts`：短链探测请求带上短链是否显式给出 `p`；规范化 URL 的分 P 采用探测结果中的 `episodeNumber`（支持重定向 URL 的 `p`）。
  - 测试：新增 `tests/unit/bili-link-client.test.ts`；更新 `bili23-client`、`bili-login-client`、`download-contracts`、`stage-worker`、`task-orchestration`、`external-boundary` 相关用例。
  - 文档：更新 `.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/rules/project.md`；阶段 6 同步正式规格与 `prd.md`。
- **Upstream / downstream and interfaces**:
  - `probe-short-link` 结果契约不变（`bvid`、`episodeNumber`），请求新增可选字段；旧调用无该字段时按显式分 P 处理，行为兼容。
  - `run-stage` 的 `link` 结果元数据字段不变；`task.json` schema 不变。
  - `BiliMetadataClient` 与 `BiliMaterialClient` 的接口不变。
- **Existing data and state**:
  - 无存量数据迁移；已有失败任务保留原状，用户可手动重试 `link`。
  - 不再写入 `bili23 config.json` 的 `img_key`/`sub_key`；已有配置值不删除（material 的 fallback 仍可用）。

## Decisions

1. **新增独立 `BiliLinkClient`，不复用带认证的 `BiliMaterialClient`**
   - 匿名 `GET https://api.bilibili.com/x/web-interface/view?bvid=<BVID>`（`skipBilibiliCodeCheck: true`），固定发送 `User-Agent`、`Referer: https://www.bilibili.com/`、`Accept: application/json`，不读取、不发送 Cookie；默认超时 15 秒，沿用 `requestJson()` 的代理与 HTTPS 处理。
   - 被放弃的选项：复用 `bili-material-client` 的 WBI 签名 view（需要读取 `cookie.json` 和 config，超出 link 匿名解析需求）；继续调用 `bili23 parse`（上游 3.0.0 单 P 必崩且字段语义不可靠）。
   - HTTP 通过可注入的 `BiliLinkHttp` 抽象以便单测；默认真实实现调用 `requestJson()`。
2. **`view` 响应校验与目标定位**
   - 要求 `code === 0`、`data` 为对象、`data.bvid === 请求 BVID`、`data.title` 为去除首尾空白后非空的字符串（落盘保留原字符串）、`data.pages` 为非空数组且每个元素是对象；目标分 P 按 `page === episodeNumber` 查找，匹配页要求 `cid` 为正安全整数；目标时长取匹配页有限正数 `duration`，`duration` 缺失（`undefined`/`null`）时回退有限正数 `data.duration`，页面上存在但非正数/非有限值的 `duration` 直接判非法；`owner.name` 非字符串或 `owner` 缺失时为空字符串。
   - `pages` 数组结构合法但无匹配页（含单 P `p > 1`）返回 `EPISODE_NOT_FOUND`；`pages` 缺失/非数组/为空、条目非法、`cid` 非法、时长均缺失或非正数、身份/标题不符、响应非对象、API 业务码非 0、HTTP 非 2xx/412 等返回 `LINK_PARSE_FAILED`。
   - `uploader` 取 `data.owner.name`，缺失时为空字符串；`title` 取目标 BVID 的 `data.title`，合集内目标也返回目标视频自身标题，不引入合集名或其他 BV；`bvid` 为请求 BVID，`episodeNumber` 保持请求分 P。
   - 被放弃的选项：按 `episodes[].number` 或页面显示序号猜目标（上一变更已证明会串台）；字段缺失时回填旧值或静默成功（会产生不可信任务）。
3. **短链重定向解析**
   - 只接受 `https://b23.tv/...` 输入；用 `requestJson()` 带 `acceptRedirectStatus: true` 逐跳读取 `301/302/303/307/308` 的 `Location`（相对 `Location` 以当前 URL 解析），最多 5 跳；缺失 `Location`、其他 3xx 状态或无法解析的地址判非法。每一跳只允许 `b23.tv` 或受支持的完整视频主机（`www.bilibili.com`/`bilibili.com`/`m.bilibili.com`），必须仍为 HTTPS、端口为空或 443、且不带 `userinfo`。目标必须是 `/video/BV...`，从最终 URL 取 BVID 与 `p`。
   - 短链探测设置 45 秒总 deadline，每跳请求超时取 `min(15 秒, 剩余预算)`；预算耗尽返回 `NETWORK_ERROR`，worker 的 60 秒超时仅作兜底。
   - 分 P 优先级：短链显式 `?p=` > 重定向最终 URL 的 `p` > 1。重定向 URL 的 `p` 多重或非法按非法重定向返回 `LINK_PARSE_FAILED`；短链自身多重/非法 `p` 仍在探测前由编排层返回 `INVALID_EPISODE`。
   - 拿到 BVID 与分 P 后调用同一 `view` 校验（探测阶段只返回 `bvid`/`episodeNumber`，不落盘）；`link` 阶段再按规范化 URL 获取并落盘元数据。
   - 被放弃的选项：跟随任意跳转主机（可被引到非 B 站或非视频站点）；只靠重定向不校验 `view`（无法保证目标视频与分 P 存在）；短链无 `p` 固定为 1（会忽略重定向目标的分 P 信息）。
4. **错误映射**
   - `requestJson()` 抛出的 `BILI_LOGIN_NETWORK` / `BILI_LOGIN_PROXY_FAILED` 与未知传输异常映射 `NETWORK_ERROR`；`BILI_LOGIN_RISK_CONTROL`（HTTP 412）、`BILI_LOGIN_HTTP_ERROR`、`BILI_LOGIN_ERROR`（API 业务码）、非 2xx、非 JSON、API 非 0、字段/身份非法、重定向非法与超跳数映射 `LINK_PARSE_FAILED`；目标分 P 不存在映射 `EPISODE_NOT_FOUND`。错误只返回共享错误表中的稳定文案，不把内部异常原文带给用户。
   - `LINK_PARSE_FAILED` 文案改为「解析视频信息失败，链接可能失效或返回内容异常。」，重试动作提示确认链接有效且视频可访问、或改用含目标 BV 号的完整视频链接后重试，接口风控或临时异常可稍后再试；不再提 `bili23` 配置。`bili23ExitCodeToError(4)` 仍映射 `LINK_PARSE_FAILED`，供保留的 CLI 命令映射使用。
   - 被放弃的选项：把网络错误也归为 `LINK_PARSE_FAILED`（不利于用户判断网络问题）；在文案中保留 `bili23` 配置提示（新链路不依赖它，会误导）。
5. **移除 `bili23 parse` 与 WBI 同步**
   - 删除 `Bili23Client.parseLink()` 与 `syncWbiKeys()`，并清理相关字段/导入；`stage-worker` 的 `link` 调用新客户端 `parseVideoLink`，`probe-short-link` 调用 `probeShortLink`。
   - `environment` 阶段仍调用 `bili23 --version`、`config path`、必要时 `config set`，只用文件存在性判断 `cookie.json`；`material` 仍通过 `BiliMaterialClient.resolveWbiKeys()` 自己取 key 或回退 `config.json`。
   - 被放弃的选项：在 `Bili23Client` 里保留委托适配层（增加无价值间接层，且容易让 `parse` 调用残留）；保留 WBI 同步（新链路无需写用户配置）。

## Compatibility

- `task.json`、`Settings` 与 IPC 形状不变；`probe-short-link` 请求仅新增可选字段，旧请求缺省按 `episodeSpecified = true` 解释。
- 行为变化仅在提案已列出的范围：短链无显式 `p` 时采用重定向目标的 `p`；`LINK_PARSE_FAILED` 提示文案更新；短链可直接展开合集内的目标 BV，不再一律失败。
- 存量失败任务不自动处理，重试 `link` 时走新链路；旧 `bili23 config.json` 中的 WBI 字段保留但不再由 link 写入。

## Regression Scope

- `link` 元数据落盘、失败不写部分字段、阶段失败/重试/停链与元数据回填队列。
- `probe-short-link` 超时（60 秒 `WORKER_TIMEOUT`）、创建前探测、失败不建目录/记录、`source.input` 保留原始短链、`INVALID_EPISODE`。
- `environment` 探测、配置初始化、`CREDENTIALS_MISSING`、`BILI23_NOT_FOUND`。
- `material` 下载、WBI 签名、Cookie 边界、字幕校验、产物校验。
- 规范化 URL、去重、任务列表/详情展示、IPC 安全边界与 external 依赖方向。

## Rollback

- 按 Git 提交回退到任务起点 `cc176c5`；无数据库或外部系统写入变更，无数据迁移。回退后 `bili23 parse` 在 3.0.0 单 P 上仍会失败，但不会破坏已有任务记录。无需备份/恢复步骤。

## Checkpoints

- L3 检查点 1：完成 `BiliLinkClient`、错误契约与单测（任务 1.1），运行定向测试、typecheck、lint 后提交代码检查点。
- L3 检查点 2：完成 worker/编排接线与 `bili23 parse` 移除、更新全部相关测试（任务 1.2），运行定向测试、typecheck、lint 后提交代码检查点。
- L3 检查点 3：更新架构/规则并完成集成验证（任务 1.3/2.1），进入阶段 5 全量回归、审查与 QA。
- 本次用户已授权「一口气完成，按默认处理」，检查点按默认自动确认并保留独立提交作为恢复点。

## Risks / Trade-offs

- 公开 `view` 接口无登录态可能触发 HTTP 412 或返回异常 → 映射 `LINK_PARSE_FAILED` 并提示稍后重试/检查链接；测试注入桩，验收用真实匿名请求核对形状。
- 重定向被恶意或异常目标利用 → 仅白名单主机、仅 HTTPS、最多 5 跳、最终必须匹配 `/video/BV...`。
- 移除 WBI 同步可能影响依赖 `config.json` 中 key 的其他工具 → material 每次优先重新获取 nav key 并保留旧字段 fallback，行为不变。
- 短链无显式 `p` 时重定向 `p` 改变既有默认 → 属于提案已确认的行为变化，规格和测试同步更新。
- 真实 B 站接口字段或风控变化 → 严格校验字段并在失败时给出稳定错误码，不静默成功；`probe-short-link` 保留 60 秒 worker 超时兜底。

## Engineering Review

- 2026-12-28 独立评审（只读）：无必须解决问题；已采纳建议，补充短链 45 秒总 deadline、更严格重定向校验（301/302/303/307/308、相对 Location、端口/userinfo）、错误抛出码清单、字段校验细节（空白标题、cid 正安全整数、duration 回退边界），并在任务中补 `episodeSpecified` 缺省兼容、重定向 `p` 优先级、`I-002` 回写、真实匿名接口/短链与 Cookie 扫描验证。

## Open Questions

None
