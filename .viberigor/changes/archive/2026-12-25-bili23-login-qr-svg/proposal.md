# Proposal

## Why

客户端里的「登录 B 站」目前把 `bili23 --no-color login qr` 的终端字符画直接塞进 `<pre>`，用户看到的是一屏 `##`/`▀▄█` 字符块，既看不出是二维码，手机也几乎扫不动；“正在启动 bili23 登录流程……”在二维码出现后仍长期不变，无法区分等待扫码、待确认、已过期、登录成功。用户已明确要求换成标准图片二维码并补齐状态展示，且已选择走直连 B 站登录接口的方案（方案 A）而不是继续解析终端输出。

## Classification

- **Type**: feature
- **Level**: L2
  - C2：改动 worker、runner、契约、渲染层，并触及已确认的架构约束（“外部 bili23 只通过命令行调用”与“不读取 Cookie”）。
  - R2：登录链路涉及 B 站账号 Cookie 的获取与落盘，需要重新确认安全边界。

## What Changes

- **登录不再依赖 `bili23 --no-color login qr` 的终端输出**：worker 直接调用 B 站登录接口 `passport.bilibili.com/x/passport-login/web/qrcode/generate` 与 `/qrcode/poll`，拿到 `url`、`qrcode_key` 与扫码状态，渲染层用标准二维码库把 `url` 画成矢量/位图二维码（白底黑码、带静区、固定尺寸），不再展示 ASCII 字符画。
- **新增登录状态机**：`waiting`（等待扫码，含二维码与剩余有效期）、`scanned`（已扫码，等待手机确认）、`expired`（二维码过期，可点击刷新）、`succeeded`（登录成功，已写 `cookie.json`）、`failed`（网络/风控/写文件失败，给出可读原因）。状态文案不再停留在“正在启动”。
- **登录成功后由 worker 把 `SESSDATA`/`bili_jct`/`DedeUserID`/`DedeUserID__ckMd5` 写入 `cookie.json`**，位置与格式与 `bili23` 一致（`bili23 --no-color config path` 得到的目录、`json.dump` 缩进写法）。
- **`cookie.json` 的读取边界变更**：worker 在本次登录流程内持有刚从接口拿到的 cookie 值并写入文件；客户端依旧不读取既有 `cookie.json` 内容，不做导入/显示/导出，`checkCredentials` 只判断存在性。
- **核心设计（R2 红线变更）**：`cookie.json` 仅由 worker 在本次扫码成功后写入（`parseLoginCookies(data.url)` → `writeCookieFile(dir, cookies)`），应用依旧不读取、不导入、不显示、不导出既有 `cookie.json`，`checkCredentials` 只判断存在性。写入后立即清空内存中的 cookie 值，日志不含任何 cookie 值。上述二点（“只通过命令行调用”改为“登录除外 + 应用直接调用 B 站登录接口”、“不读取 Cookie”补充“允许写入本次登录所得 Cookie”）需同步更新 `.viberigor/rules/project.md` 与 `.viberigor/artifacts/project/architecture/architecture.md`（阶段 6 同步）。
- **架构约束更新**：`.viberigor/rules/project.md` 与 `.viberigor/artifacts/project/architecture/architecture.md` 里“外部 bili23 只通过命令行调用”改为“除登录外，bili23 只通过已核对的 3.0.0 命令行调用；登录由应用直接调用 B 站登录接口并写 `cookie.json`”；`src/external/` 新增登录 HTTP 客户端（这是允许的出口）。
- **`bili23 --no-color login qr` 的引用保留**：环境检查失败时的用户指引、任务失败重试动作里的登录命令文案不变（用户仍可自行在终端登录）。
- **依赖**：渲染层新增一个纯前端二维码渲染依赖（`qrcode` 到 SVG，或等价的小型实现）；worker 侧用 Node 内置 `fetch`，不新增运行时依赖。

## Existing Behavior To Preserve

- `bili:loginStart` / `bili:loginStop` / `bili:loginState` / `bili:checkCredentials` 四个 IPC 通道与 preload 暴露的方法名、返回外壳（`{ ok: true, state }` / `{ ok: false, code, message }`）保持不变，仅扩充 `state` 字段（新增二维码与状态信息）。
- IPC 只接受 `allowedOrigins` 内的 sender；`BILI_LOGIN_UNAVAILABLE` / `BILI_LOGIN_CHECK_FAILED` / `UNTRUSTED_SENDER` 行为不变。
- `checkCredentials` 只判断 `cookie.json` 是否存在；不读取、不导入、不显示、不导出既有 Cookie 内容。
- `src/main/**` 不得出现 `node:child_process`、不得 `from '../external/'`、不得含 `src/external`；登录子进程/网络调用仍只在 `src/worker`（`utilityProcess`）里发生。
- 打包白名单 `asarAllowedEntry` 允许的 `.vite/build/*.cjs` 条目不变；新增依赖只进渲染层打包产物。
- `task.json` 与其它阶段契约不变；环境检查里“缺 `cookie.json` 时提示 `bili23 --no-color login qr`”的文案不变。

## Acceptance Criteria

1. 点击「登录 B 站」后，面板不再出现 `##`/`▀▄█` 字符画，而是显示一个固定尺寸（约 200–240px）、白底黑码、带至少 4 模块静区的二维码；用手机 B 站扫码可识别出 `https://account.bilibili.com/...` 登录链接（由单测断言 SVG/矩阵内容与 `url` 一致）。
2. 面板在登录进行中至少能区分并展示：等待扫码（含二维码剩余有效期倒计时）、已扫码待手机确认、二维码已过期（可点击刷新/重新生成）、登录成功、失败（含可读原因）。
3. 登录成功后 `cookie.json` 被写到 `bili23 config path` 所在目录，内容包含 `SESSDATA`、`bili_jct`、`DedeUserID`、`DedeUserID__ckMd5`（与 `bili23` 写入的字段一致），随后 `bili:checkCredentials` 返回 `configured: true`。
4. 二维码过期时点击刷新会请求新的 `url`/`qrcode_key` 并重新开始倒计时，不需要重新点「登录 B 站」。
5. 取消/超时仍能中断轮询并结束登录，状态回到可再次点击；`BILI_LOGIN_TIMEOUT_MS`（180s）超时语义不变。
6. 原始 CLI 日志不再作为主视图展示；如需排障可折叠查看，且不包含任何 Cookie 值。
7. `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 全部通过；`tests/integration/external-boundary.test.ts` 与 `tests/integration/portable-package.test.ts` 通过。

## Capabilities

### New Capabilities

- `bili23-login-qr`: B 站扫码登录的二维码渲染与登录状态机（等待扫码/待确认/过期/成功/失败），由 worker 直连 B 站登录接口提供数据。
- `bili-login-http-client`: `src/external/` 下的 B 站登录 HTTP 客户端（generate/poll、Cookie 解析与 `cookie.json` 写入）。

### Modified Capabilities

- `bili23-login-ui`: 启动路径从“运行 `bili23 --no-color login qr` 并展示终端输出”改为“worker 直连接口 + 渲染层画二维码”，登录状态与凭据检查场景更新（修改原需求块，不改路径）。
- `portable-package`: 打包白名单/渲染层依赖的检查保持（若新增依赖进入渲染层产物则同步断言）。

## Source

- **Document**: 用户在本会话中的反馈与截图（“你这二维码展示的很抽象啊，换个方式展示吧”）及对方案 A 的确认（“就A吧”）。
- **Date or version**: 2026-12-25
- **Added by clarification**: 无

## Impact

- **代码**：`src/worker/bili23-login-worker.ts`、`src/shared/login-contracts.ts`、`src/main/bili23-login-runner.ts`、`src/renderer/login-panel.ts`、`src/renderer/styles.css`、`src/preload/index.ts`（若新增刷新方法）、`src/external/`（新增登录 HTTP 客户端）、`package.json`（渲染层二维码依赖）。
- **测试**：`tests/unit/bili23-login-worker.test.ts`、`tests/unit/bili23-login-runner.test.ts`、`tests/unit/renderer-login-panel.test.ts`、`tests/integration/external-boundary.test.ts`、`tests/integration/portable-package.test.ts`。
- **文档/规则**：`.viberigor/rules/project.md`、`.viberigor/artifacts/project/architecture/architecture.md`、`.viberigor/specs/bili23-login-ui/spec.md`、`.viberigor/specs/portable-package/spec.md`。
- **外部系统**：新增对 `passport.bilibili.com` 的直接 HTTPS 调用（generate/poll），依赖用户的系统代理环境变量；不做抓包/绕过风控。
- **数据/安全**：登录成功后写 `cookie.json`（本机用户目录），写文件时沿用 `bili23` 的字段与目录；应用不读取既有 Cookie 内容。
