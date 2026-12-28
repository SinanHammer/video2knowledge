# Proposal

## Why

任务 `20261228T082046-BV1E7wtzaEdq-p1` 在 `link` 阶段第 2 次尝试失败，错误码 `LINK_PARSE_FAILED`：

- 目标视频 `BV1E7wtzaEdq?p=1`（《从 LLM 到 Agent Skill，一期视频带你打通底层逻辑！》）经 B 站公开接口核实为单 P 视频（`pages=1`、无 `ugc_season`、时长 1951s）。
- 手动运行 `bili23 --no-color parse "https://www.bilibili.com/video/BV1E7wtzaEdq?p=1" --json` 退出码 4，stderr 为 `AttributeError: type object 'Translator' has no attribute 'EPISODE_TYPE'`，位置在 bili23 3.0.0 包内 `src/util/parse/episode/video.py:38` 的 `single_parser()`；同命令对多 P/合集视频 `BV1KSKwzJEEV` 退出 0。
- 根因是 bili23 3.0.0 上游缺陷：所有单 P 且非合集的视频在 `link` 阶段必然崩溃，与链接、网络、Cookie、WBI key 配置无关；该缺陷已登记为范围外问题 `I-002`（退出码实测为 4，原记录为 1）。
- `task.json` 中 `source.uploader` 为空、`durationSeconds` 为 `null`；界面标题正常是因为同时段的匿名元数据抓取成功并回填了 `source.title`，掩盖了 `link` 失败。应用把退出码 4 统一映射为 `LINK_PARSE_FAILED`，提示「检查网络与 bili23 配置」具有误导性。

bili23 3.0.0 已多次在主链路上造成缺陷：WBI key 缺失时 `parse` 崩溃（`bili23-wbi-keys`）、`download` 为必然退出 4 的占位实现（`bili23-material-downloader`）、合集按全局 `number` 选错 BV 并写错标题（`bili-link-subtitle-mismatch`）、单 P `parse` 崩溃（`I-002`），且 `parse` 输出中 `uploader` 为空、字段语义不可靠。只要 `link` 入口继续依赖 `bili23 parse`，整个任务创建流程就不可控。本次把 `link` 解析和 `b23.tv` 短链展开改为应用内直接调用 B 站接口，统一视频身份校验，并让 `bili23` 退出核心业务链路（仅保留 `environment` 阶段的只读探测）。

## Classification

- **Type**: bug
- **Level**: L3（C3/R3：改 `external` 层的 `link` 解析与短链探测、核心任务入口链路、共享错误语义与外部 B 站接口；影响所有新建任务，需阶段 2 工程评审与阶段 5 独立审查）

## What Changes

1. **link 阶段改用应用内 B 站公开 `view` 接口，不再调用 `bili23 parse`**
   - 新增/复用 `src/external` 的链接解析客户端，匿名请求 `https://api.bilibili.com/x/web-interface/view?bvid=<BVID>`（仅固定 HTTPS 主机与 UA/Referer/Accept，不读取、不发送 Cookie），读取 `data.title`、`data.owner.name`、`data.bvid`、`data.duration`、`data.pages[]`（`page`、`cid`、`part`、`duration`）。
   - 校验响应身份与结构：`code === 0`、`data` 为对象、`data.bvid` 与请求 BVID 严格一致；`data.title` 为非空字符串；`data.pages` 必须为非空数组；目标分 P 按 `entry.page === episodeNumber` 查找（存在匹配页时要求页面 `cid` 为数字，目标页 `duration` 缺失时回退 `data.duration`，两者均须为有限正数）。`pages` 数组内无匹配页返回 `EPISODE_NOT_FOUND`；身份、标题、`pages` 结构或目标页字段不合法返回 `LINK_PARSE_FAILED`。
   - 落盘字段：`title` 取 `data.title`（按目标 BV 查询，合集/合集内单集返回目标视频自身标题，不会带入合集名或其他 BV 标题；多 P 保持视频标题语义）；`uploader` 取 `data.owner.name`（缺失时为空字符串，保持现有字符串字段类型）；`durationSeconds` 取目标分 P 时长；`bvid` 为请求 BVID；`episodeNumber` 为请求 `p`。
   - 失败不写入任何部分元数据；`link` 阶段不再调用 `bili23 parse`，不再为 parse 同步/写入 `config.json` 的 WBI key。
   - 复用现有 HTTP/超时/代理与错误契约；`link` 解析与匿名视频元数据共用同一 `view` 接口响应形状。

2. **`b23.tv` 短链改为应用内 HTTPS 重定向解析**
   - `probe-short-link` 作业不再调用 `bili23 parse`：在 `external` 层用 HTTPS GET 跟随 `b23.tv` 重定向（不发送 Cookie，限制只允许 `b23.tv` 与受支持的 `bilibili.com` 视频主机、限制最大跳数与单次超时、拒绝非 HTTPS/非白名单主机），从最终 B 站 URL 提取 BVID 与 `p`。
   - 分 P 判定优先级：短链自身显式 `?p=` > 重定向最终 URL 的 `p` > 1（短链多个/非法 `p` 仍在调用探测前返回 `INVALID_EPISODE`）。
   - 拿到 BVID 后同样用匿名 `view` 接口校验并读取元数据；探测阶段只返回 `bvid` 与 `episodeNumber`，随后创建规范 URL `https://www.bilibili.com/video/<BVID>?p=<N>`；失败时不创建任务目录、不写任务记录，`source.input` 仍保留用户原始短链。
   - 错误映射：重定向/接口网络失败或超时 → `NETWORK_ERROR`；重定向超跳数、跳转到非白名单/非视频 URL、无 BVID、`view` 业务错误或字段非法 → `LINK_PARSE_FAILED`；目标分 P 不存在 → `EPISODE_NOT_FOUND`。

3. **更新错误契约与提示**
   - 修改共享错误表中 `LINK_PARSE_FAILED` 的 `message` / `retryAction`，移除「检查网络与 bili23 配置」等过时指引，改为检查链接有效性与视频可访问性、可改用含目标 BV 号的完整链接；错误码、`needsUser:false` 与阶段失败展示形态不变。
   - `NETWORK_ERROR` 保持现有映射；HTTP 412/非 2xx/API 非 0 归 `LINK_PARSE_FAILED`（提示检查链接或稍后重试）。
   - `bili23` 的 `environment` 阶段行为不变（版本探测、`config path`、缺配置初始化、`cookie.json` 存在性判断与安装/登录指引），`material` 阶段现有应用内下载链路不变。

## Existing Behavior To Preserve

- `environment` 阶段：`bili23 --version`、`bili23 --no-color config path`、`config.json` 缺失时 `config set video_quality_id 80` 初始化、仅判断 `cookie.json` 是否存在而不读取内容；`ENOENT` → `BILI23_NOT_FOUND`、版本不可识别 → `BILI23_VERSION_UNKNOWN`、凭据缺失 → `CREDENTIALS_MISSING`（`needs_user:true`，登录指引不变）。
- `material`、`subtitle`、`package`、`manual`、`result` 阶段行为、WBI 签名、Cookie 仅用于 `api.bilibili.com`、attempt 目录与产物校验、字幕身份/时长校验、错误码映射与重试机制全部不变。
- BV 号与受支持完整 URL 的本地规范化仍不访问网络；规范 URL 格式 `https://www.bilibili.com/video/<BVID>?p=<N>`、同 URL 去重、七阶段初始记录、`source.input` 保存原始输入不变。
- `link` 成功后的元数据回填排队、自动链继续到 `material`、`link` 失败时阶段为 `failed`、`source.title/uploader/durationSeconds/bvid/episodeNumber` 不被部分改写、失败阶段展示错误码/文案/重试动作不变。
- 短链探测仍发生在任务创建前；探测失败不创建任务目录与记录；短链仅接受 `https:`；`http://b23.tv` 仍按不支持的主机拒绝；`probe-short-link` 60 秒超时 → `WORKER_TIMEOUT` 不变；短链创建成功后 `source.input` 为原始短链。
- 多 P 的 `p` 超出目标视频分 P 数 → `EPISODE_NOT_FOUND`；单 P 的 `p>1` 同样返回 `EPISODE_NOT_FOUND`。
- 不修改用户已有的任务现场目录（含 `C:\Users\ThinkPad\Desktop\20261228T082046-BV1E7wtzaEdq-p1`），不自动重建或迁移存量任务；已失败的存量单 P 任务可在修复后由用户重试 `link` 阶段。
- 凭据边界不变：仓库、日志、错误信息与任务产物不出现 Cookie 值；主进程与 renderer 不直接访问 B 站网络接口。

## Acceptance Criteria

1. 单 P 回归：对 `BV1E7wtzaEdq?p=1` 的 `view` 响应夹具，`link` 解析返回 `bvid=BV1E7wtzaEdq`、标题、UP 主、`durationSeconds=1951`、`episodeNumber=1`；生产代码路径与测试断言均不再调用 `bili23 parse`（`link` 与短链探测不依赖 `config.json` 的 WBI key）。
2. 多 P 场景：`pages` 含多个分 P 时，`p=2` 选中 `page === 2` 的时长，`title` 仍为 `data.title`；`pages` 数组内无匹配页或 `p` 超出分 P 数返回 `EPISODE_NOT_FOUND`；`pages` 缺失/非数组/为空返回 `LINK_PARSE_FAILED`。
3. 合集目标：目标 BV `BV1QnPszSEq5` 的 `view` 响应夹具返回该视频自身标题与目标时长，不写入合集名或合集其他 BV 的信息。
4. 身份与字段校验：`data.bvid` 缺失或与请求不一致、`title` 为空、`pages` 结构不合法、匹配页 `cid` 非数字、目标页时长与 `data.duration` 均缺失/非有限正数、响应非 JSON、HTTP 非 2xx 或 API `code !== 0` 时，`link` 阶段失败为 `LINK_PARSE_FAILED`；网络失败/超时失败为 `NETWORK_ERROR`；失败时 `task.json.source` 的 `title/uploader/durationSeconds` 保持原值。
5. 短链解析：`https://b23.tv/<code>` 通过 HTTPS 重定向（不发送 Cookie、白名单主机、有限跳数）得到 BVID 与分 P；短链显式 `p` 优先，否则取重定向 URL 的 `p`，否则为 1；成功创建规范任务并保留原始 `source.input`；重定向网络失败/超时返回 `NETWORK_ERROR`，超跳数、非法目标、无 BVID、`view` 失败返回 `LINK_PARSE_FAILED`，目标分 P 不存在返回 `EPISODE_NOT_FOUND`，且都不创建任务目录和记录。
6. 错误文案：`getDownloadError('LINK_PARSE_FAILED')` 的文案不再包含 bili23 配置字样，说明链接失效/接口异常并给出有效重试指引；`needsUser` 仍为 `false`；既有错误码映射/场景测试同步更新且通过。
7. 文档与检查：阶段 6 同步 `.viberigor/specs/bili23-download/spec.md` 与 `.viberigor/specs/local-task-workspace/spec.md` 的相关需求/场景，并同步架构、规则与 PRD 相关描述；仓库检索不再有「`link` 阶段调用 `bili23 parse`」「短链探测走 bili23 parse」的现行约定；`I-002` 状态回写为已修复（本变更名）。
8. 真实接口验证：用真实匿名 `https://api.bilibili.com/x/web-interface/view` 核对 `BV1E7wtzaEdq`（单 P）、`BV1KSKwzJEEV`（多 P）、`BV1QnPszSEq5`（合集内目标）返回字段与解析结果一致；如网络允许，验证一个真实 `b23.tv` 短链重定向目标；验证过程不打印 Cookie 值。
9. 质量与回归：新增测试先失败再通过；`npm run lint`、`npm run typecheck`、`npm test`、`npm run make` 结果记录到 `verification.md`（基线已知计时偶发失败单独列出并复跑确认）；`external-boundary`、`stage-worker`、`task-orchestration`、`local-scaffold-flow`、`bili23-client`、`download-contracts` 相关既有用例全部回归。
10. 安全与现场：测试与验证产物中 Cookie 值扫描 0 匹配；`link`/短链探测请求不携带 Cookie；不修改用户已有任务现场目录。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `bili23-download`:
  - 修改需求 `WBI keys are refreshed before parse and for material download`（移除 `link`/短链探测为 `bili23 parse` 同步并写入 `config.json` WBI key 的要求；保留 `material` 的 WBI 获取与 fallback）。
  - 修改需求 `Link stage persists metadata or fails without partial writes`（改为匿名 `view` 接口、按输入 BVID 与 `pages[].page` 定位、身份/字段校验、错误映射与新版 `LINK_PARSE_FAILED` 文案；移除 `bili23 parse` 与 `episodes[].number` 选择规则）。
  - 修改需求 `CLI exit codes map to stable error codes and next actions`（适用范围收窄为仍由 `bili23` CLI 执行的 `environment` 探测与保留的 `BILI23_*` 错误码；场景改用剩余的 CLI 调用）。
- `local-task-workspace`:
  - 修改需求 `Supported video identifiers are normalized locally`（短链改为 HTTPS 重定向解析 + `view` 校验，不再使用 `bili23 parse` 探测；分 P 优先级短链 `p` > 重定向 URL `p` > 1）。
  - 修改需求 `Unsupported or ambiguous inputs are rejected`（短链探测失败的错误码与不建任务条件按新映射更新）。
  - 修改需求 `Task scaffold performs no external work`（短链探测场景说明改为 HTTP 探测，仍保证 BV/完整 URL 创建不做外部调用、探测失败不建记录）。

## Impact

- 直接修改（阶段 2 细化）：
  - 新增 `src/external/bili-link-client.ts`（或等价命名的应用内 `view` + 短链重定向解析客户端）及单测；从 `src/external/bili23-client.ts` 移除 `parseLink` 与 WBI 同步（保留环境探测、产物校验等），或保留适配层委托新客户端。
  - `src/external/bili-login-client.ts`：如需跟随重定向，补充可读取 `Location` 的 HTTPS 请求能力（沿用代理/超时/错误处理，不为此引入新依赖）。
  - `src/external/bilibili-video-url.ts`：按需补充从完整视频 URL 提取 BVID 与分 P 的共享 helper。
  - `src/worker/stage-worker.ts`：`link` 与 `probe-short-link` 接线到新客户端，`StageWorkerClient` 契约按需调整。
  - `src/main/task-orchestration.ts`：短链创建改用探测返回的 `episodeNumber`（支持重定向 URL 的 `p`），保持失败不建目录与 `source.input` 原样。
  - `src/shared/download-contracts.ts`：`LINK_PARSE_FAILED` 文案；错误码集合与阶段状态契约不变。
  - 测试：新增链接客户端单测，更新 `bili23-client`、`stage-worker`、`task-orchestration`、`local-scaffold-flow`、`external-boundary`、`download-contracts` 等用例。
- 规格与文档：阶段 6 同步 `bili23-download`、`local-task-workspace` 正式规格；更新 `architecture.md`、`rules/project.md` 中 link/短链调用 bili23 的现行描述，并按需回写 `prd.md` R1 来源；`I-002` 状态回写为已修复。
- 外部接口与依赖：新增/扩展匿名 B 站 `GET x/web-interface/view` 与 `b23.tv` HTTPS 重定向；不新增第三方依赖；`bili23` 仅剩 `environment` 版本/配置路径/配置初始化探测与既有产物校验工具方法，后续可继续评估彻底移除。
- 存量数据：`task.json` schema 不变；无迁移、无自动重试；现有失败单 P 任务可由用户手动重试 `link`；首页元数据卡片、列表展示逻辑不变。
- 行为变化：短链无显式 `p` 时若重定向目标带 `p` 将采用目标 `p`（旧行为固定为 1）；`LINK_PARSE_FAILED` 提示文案变化；短链解析能力对合集目标从必然失败变为可正确展开。

**阶段 1 待确认取舍（2026-12-28）**
- `link` 解析使用匿名 `x/web-interface/view`，不读取 Cookie、不需要 `bili23` 配置。
- 短链分 P 优先级：短链显式 `?p=` > 重定向最终 URL 的 `p` > 1。
- 错误映射：网络/超时 → `NETWORK_ERROR`；非法重定向/无 BVID/`view` 业务错误/字段非法 → `LINK_PARSE_FAILED`；目标分 P 缺失 → `EPISODE_NOT_FOUND`。
- `LINK_PARSE_FAILED` 文案移除 bili23 配置提示，改为链接/可访问性指引。
- `bili23` 仅保留 `environment` 探测与既有产物工具方法，`material` 不动。
