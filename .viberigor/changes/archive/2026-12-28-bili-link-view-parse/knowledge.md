---
modules: [external, worker, main, shared]
tags: [bili23, parse, single-page, view, b23.tv, redirect, anonymous, link-stage, episode-not-found, error-contract]
problem_type: 缺陷
---

# 经验记录：bili-link-view-parse

## 现象

- 截图任务 `20261228T082046-BV1E7wtzaEdq-p1`（`BV1E7wtzaEdq`，UP 主“马克的技术工作坊”）在 `link` 阶段失败，任务状态为 `failed`、错误码 `LINK_PARSE_FAILED`。
- 手动执行 `bili23 --no-color parse "https://www.bilibili.com/video/BV1E7wtzaEdq?p=1" --json` 退出码 4，stderr 为 `AttributeError: type object 'Translator' has no attribute 'EPISODE_TYPE'`，位置在 bili23 3.0.0 包内 `src/util/parse/episode/video.py:38` 的 `single_parser()`；同命令对多 P/合集视频 `BV1KSKwzJEEV` 退出 0。
- 该失败与链接、网络、Cookie 或 WBI key 配置无关，凡是单 P 且非合集的视频都会在 `link` 阶段必然失败。

## 根因

- 外部 `bili23` 3.0.0 的上游缺陷：`parse` 走单 P 分支时引用已不存在的 `Translator.EPISODE_TYPE`，进程直接抛 `AttributeError`；应用旧实现 `src/external/bili23-client.ts` 的 `parseLink` 把链接解析与 `b23.tv` 短链探测都委托给 `bili23 parse`，退出码 4 被统一映射为 `LINK_PARSE_FAILED`。
- 更根本的原因是核心链路把视频身份、标题、分 P 解析交给外部 CLI：除本次单 P 崩溃外，此前已因 `bili23 parse` 先后出现 WBI key 缺失崩溃、合集按全局 `number` 选错 BV 并写错合集标题、`uploader` 为空等字段语义不可靠问题（见归档 `bili23-wbi-keys`、`bili-link-subtitle-mismatch`），而 `bili23 download` 也早已确认为占位实现并由应用内媒体客户端替代。

## 失败的尝试

- 在 `link` 阶段调用 `bili23 parse` 前刷新 WBI key（`bili23-wbi-keys`）：只能避免 WBI 缺失崩溃，无法绕过 `single_parser()` 对 `Translator.EPISODE_TYPE` 的引用。
- 用输入链接里的 BVID 在 `bili23 parse` 返回的 `episodes` 中匹配目标（`bili-link-subtitle-mismatch`）：解决了合集/分 P 选错，但单 P 视频仍根本拿不到任何 JSON。
- 没有尝试修改或热补丁上游 `bili23` 包：它是外部工具，版本由用户环境决定，应用不应依赖或改写其安装目录。

## 有效的方案

- 新增 `src/external/bili-link-client.ts`，`link` 阶段匿名调用 `GET https://api.bilibili.com/x/web-interface/view?bvid=<BVID>`（仅固定 `User-Agent`/`Referer`/`Accept`，不读取和发送 Cookie），按 `data.bvid` 一致、非空 `title`、非空对象数组 `pages`、`page === episodeNumber` 找到目标页并校验数字 `cid` 与正时长（缺省回退 `data.duration`），上传者取 `data.owner.name`；API 返回自身视频的标题与时长，不再有合集全局序号/合集名问题。
- `b23.tv` 短链改由应用内 HTTPS 重定向探测：初始 URL 与每一跳都校验 HTTPS、端口为空或 443、无 userinfo，跳转只允许 `b23.tv` 与支持的 bilibili.com 主机，最多 5 跳、总 deadline 45 秒、不发送 Cookie，最终从 `/video/<BVID>` 取 BVID；分 P 优先级为短链显式 `p` > 重定向 URL 的 `p` > 1，探测成功后调用同一匿名 `view` 校验视频和目标分 P 存在。
- 错误映射：网络/超时 `NETWORK_ERROR`，非法链接/非白名单或非法重定向/响应结构与身份校验失败/API 非 0/HTTP 412 `LINK_PARSE_FAILED`，目标分 P 缺失 `EPISODE_NOT_FOUND`；`LINK_PARSE_FAILED` 文案改为检查链接有效性与可访问性，移除过时的 `bili23` 配置提示。
- 删除 `Bili23Client.parseLink`/`syncWbiKeys` 及 `link`/短链路径的 WBI 同步；`Bili23Client` 只保留 `environment` 探测与产物工具，`material` 下载链路的 WBI 签名与 Cookie 边界保持不变；`task.json` schema 与任务状态契约不变，无需数据迁移。

## 验证证据

- 单测：`tests/unit/bili-link-client.test.ts` 30 项（含单 P 匿名 view、多 P 按 `page` 选取、`p` 越界 `EPISODE_NOT_FOUND`、字段/身份/HTTP/API 失败不写元数据、短链显式 `p` 优先、相对 `Location`、5 跳上限、45 秒总 deadline、非白名单/非 HTTPS/端口/userinfo 拒绝）；`tests/unit/stage-worker.test.ts` 21 项（含真实 `BiliLinkClient` 经桩 HTTP 运行 `link` 与 `probe-short-link` 作业，断言只请求匿名 `view`/短链、无 `Cookie` 头、临时 `config.json` 内容不变）。
- 集成：`task-orchestration` 短链探测先于建任务、无显式 `p` 使用重定向 `p`、探测失败返回映射错误且不创建任务目录；`external-boundary` 安全边界用例通过；`bili23-client`、`download-contracts`、`bili-material-client` 等既有回归通过。
- 真实接口（匿名，无 Cookie）：`view` 对 `BV1E7wtzaEdq`（1951s、cid `36694721904`）、`BV1KSKwzJEEV`（2021s）、`BV1QnPszSEq5`（1684s）均 HTTP 200/`code=0` 且字段与标题/UP 主/时长一致；`b23.tv/BV1E7wtzaEdq` 302 到 `https://www.bilibili.com/video/BV1E7wtzaEdq`，`b23.tv/BV1KSKwzJEEV?p=1` 302 到不带 `p` 的完整视频 URL。
- 回归：`npm run lint`、`npm run typecheck`、`npm run make` 退出 0；全量 49 文件 618 通过、3 跳过、仅 1 项基线已知 `task-lock` 计时敏感失败；Cookie 四字段值扫描仓库与临时目录 879 个文件 0 匹配；独立审查两轮无未处理 CRITICAL/WARNING（第 1 轮 WARNING 过时文档与 SUGGESTION 初始 URL 校验均已修复并复查关闭）。

## 预防

- `link` 阶段与短链探测不再仅因 bili23 退出码是 4 就判失败：任何 `view` 响应都要校验业务码、`data.bvid`、非空 `title`、非空对象数组 `pages`、目标 `cid` 与正时长，校验失败不写部分元数据；网络/超时与数据错误分别映射 `NETWORK_ERROR` 与 `LINK_PARSE_FAILED`。
- 外部 URL 输入（短链）的校验要覆盖初始 URL 和每一跳：仅 HTTPS、端口为空/443、无 userinfo、主机白名单、最多 5 跳且总超时受控；校验函数应复用而非只校验协议和主机名，并补“不发起请求”的负向测试。
- 涉及外部 CLI 的核心链路改造前先确认该命令在真实环境可用；本项目的 `b23.tv` 短链和 `link` 解析边界已写入 `.viberigor/rules/project.md` 的外部接口约束和 `.viberigor/artifacts/project/architecture/architecture.md`，后续变更沿用匿名 `view` 契约与这些限制。
