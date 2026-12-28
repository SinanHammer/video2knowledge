# Tasks

## 1. 应用内链接解析与接线

- [ ] 1.1 新增应用内链接解析客户端（匿名 view + b23.tv 重定向）并更新错误契约
  - Files: `src/external/bili-link-client.ts`、`src/external/bili-login-client.ts`、`src/shared/download-contracts.ts`、`tests/unit/bili-link-client.test.ts`、`tests/unit/bili-login-client.test.ts`、`tests/unit/download-contracts.test.ts`
  - Steps: 先写 `bili-link-client` 单测（单 P `BV1E7wtzaEdq` 夹具、多 P、合集自身标题、分 P 越界、身份/标题/pages/时长/API/HTTP/网络错误、短链重定向优先级/跳数/白名单/失败映射、匿名请求头无 Cookie）与 `requestJson` location 断言、错误文案断言 → 实现 `BiliLinkClient` 与 `parseVideoResponse`、`requestJson` 返回 `location`、更新 `LINK_PARSE_FAILED` 文案与 `probe-short-link` 可选 `episodeSpecified` 字段 → 运行定向测试、typecheck、lint。
  - Verify: `npx vitest run tests/unit/bili-link-client.test.ts tests/unit/bili-login-client.test.ts tests/unit/download-contracts.test.ts` 通过；`npm run typecheck`、`npm run lint` 退出 0。
- [ ] 1.2 worker 与任务编排改接新客户端并移除 bili23 parse/WBI 同步
  - Files: `src/external/bili23-client.ts`、`src/worker/stage-worker.ts`、`src/main/task-orchestration.ts`、`tests/unit/bili23-client.test.ts`、`tests/unit/stage-worker.test.ts`、`tests/integration/task-orchestration.test.ts`、`tests/integration/external-boundary.test.ts`
  - Steps: 先更新/新增测试断言：`bili23-client` 删除 parse/WBI 同步用例；`stage-worker` 覆盖 `probeShortLink` 与 link 调用新客户端；`task-orchestration` 断言 `episodeSpecified` 透传与采用探测返回的 `episodeNumber`；`external-boundary` 保持探测成功/失败；然后删除 `Bili23Client.parseLink`/`syncWbiKeys`/WBI 依赖，给 `StageWorkerClient` 加 `probeShortLink`，接线 `BiliLinkClient`，更新短链编排 → 运行定向测试、typecheck、lint。
  - Verify: `npx vitest run tests/unit/bili23-client.test.ts tests/unit/stage-worker.test.ts tests/integration/task-orchestration.test.ts tests/integration/external-boundary.test.ts tests/unit/stage-job-runner.test.ts` 通过；`npm run typecheck`、`npm run lint` 退出 0。
  - Depends on: 1.1
- [ ] 1.3 更新架构与项目规则中的 link/短链/错误文案描述
  - Files: `.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/rules/project.md`
  - Steps: 逐处替换 `bili23 parse` 驱动 link、短链由 bili23 parse 展开、link 同步 WBI key 的现行描述，记录应用内匿名 `view` 与 `b23.tv` HTTPS 重定向、错误语义及 material WBI 边界；同步规则中的外部调用约束。
  - Verify: `rg -n "parseLink|bili23 parse|同步 WBI|b23\\.tv.*bili23|WBI key sync" src .viberigor/artifacts/project/architecture/architecture.md .viberigor/rules/project.md .viberigor/specs` 无过时的现行约定；`npm run typecheck`、`npm run lint` 退出 0。
  - No test needed: 仅更新架构与规则文档，不改变可执行行为。
  - Depends on: 1.2

## 2. 集成检查

- [ ] 2.1 端到端验证新链接解析路径与真实匿名接口冒烟
  - Files: `tests/unit/bili-link-client.test.ts`、`tests/unit/stage-worker.test.ts`、`tests/integration/task-orchestration.test.ts`、`tests/integration/external-boundary.test.ts`、`src/external/bili-link-client.ts`
  - Steps: 运行上述文件的定向测试；用真实匿名 `https://api.bilibili.com/x/web-interface/view?bvid=BV1E7wtzaEdq`、`BV1KSKwzJEEV`、`BV1QnPszSEq5` 核对字段（不打印 Cookie），并如网络允许用真实 `b23.tv` 短链核对重定向；扫描源码确认 link/短链探测不再调用 `bili23 parse`。
  - Verify: 定向测试全部通过；真实接口返回的 `bvid/title/owner.name/pages` 与解析结果一致；源码检索无 link 路径 `bili23 parse` 调用。
  - Depends on: 1.3
