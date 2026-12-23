# Design

## Context

- 本变更是首版第 2 个变更，前置 `project-skeleton` 已交付 Electron 45.8.2 + Forge 8.1.2 + Vite 8.4.5 + TypeScript 6.0.3 + Vitest 5.1.2 骨架，59 项基线测试通过（`baseline.md`）。
- 主窗口由 `src/main/window.ts` 的 `BaseWindow` + 本地 `WebContentsView` 构成，`localView` 设置了 `preload`、`contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`；当前 `localView` bounds 固定为 `{ x: 0, y: 0, width: 1280, height: 800 }`，尚无窗口 resize 同步（`baseline.md` 已知项 S6/N3 留待本变更）。
- IPC 由 `src/main/ipc.ts` 的 `registerLocalIpc` 注册；每个通道通过 `trusted()` 校验 `event.senderFrame.origin` 在 `allowedOrigins` 中。
- `src/preload/index.ts` 通过 `contextBridge.exposeInMainWorld('video2knowledge', ...)` 只暴露 `getSettings/chooseTaskRoot/repairCorrupt/archiveFutureVersion/createTask/listTasks/getTask`。
- `settings.json` 的 `browserEntries` 目前由 `settings-store.ts` 的 `cloneBrowserEntries` 读取为“必须恰好 2 条默认记录，否则回退默认值”；`saveTaskRoot` 会用该函数重写 `browserEntries`。本变更需改为“2 条默认 + 合法自定义条目”，并让所有写入路径（保存根目录、打开入口、保存自定义条目、更新 `lastOpened`）共用同一规范化入口，否则自定义条目会在下一次保存时被抹掉。
- 架构文档：`BaseWindow` + `WebContentsView`、远端禁用 Node integration、context isolation、sandbox、无 preload、`persist:v1:<hostname>` 站点档案；IPC `browser:open`、`browser:openCustom`、`browser:clearProfile(hostname)`；模块表第 27 行“浏览器工作区 | 依赖 任务存储 | `openEntry`、`openCustom`、`closeActiveView`、`clearProfile`”；第 36/52 行“任务记录 `partitionKey`、`entryId` 和时间”；第 121 行“自定义地址只用于当前浏览，不写入 `browserEntries`”。
- 归档 `knowledge.md` 的经验：开发模式 Forge Vite 插件提供的 `MAIN_WINDOW_VITE_DEV_SERVER_URL` 只含 origin，本地页面路径需拼接 `/src/renderer/index.html`；`app.quit()` 在 ready 前会被忽略，第二实例用 `app.exit(0)`；`taskId` 先格式正则再经列表白名单校验。
- 已确认需求：独立浏览器面板；`browser:clearProfile(hostname)` 按单个 hostname 清除；自定义 HTTPS 地址可选择“记住此站点”持久化或仅临时浏览。

## Goals / Non-Goals

**Goals:**

- 在主窗口内提供独立浏览器面板承载远端 `WebContentsView` 和工具栏；本地任务面板始终保留。
- 远端视图满足安全边界：`nodeIntegration: false`、`contextIsolation: true`、`sandbox: true`、无 preload、只加载 HTTPS、拒绝新窗口与子框架导航。
- 按 hostname 隔离 `persist:v1:<hostname>` 站点档案；清除单个 hostname 不改动设置或任务文件。
- 预设 DeepSeek/元宝不可删除；自定义 HTTPS 条目可选持久化到 `settings.browserEntries`，所有设置写入路径不丢弃合法自定义条目。
- 新增 IPC 全部校验本地 sender origin，错误码稳定且不泄露凭据。
- 顺带修复 `localView` 与 `browserView` 的窗口 resize bounds 同步（覆盖 `baseline.md` 的 S6/N3 中视图尺寸部分）。

**Non-Goals:**

- 不自动抓取或注入页面 DOM、不做网页 AI adapter、不读取/导出 Cookie 内容。
- 不修改任务目录、不写入 `task.json`、不接入 `bili23`、不做任务包/结果校验（后续变更）。
- 不提供浏览器历史/书签/标签页等多标签功能，不实现自定义站点编辑/删除入口（后续变更可按需追加）。

## Impact Analysis

- **Direct changes**: 新增 `src/main/browser-workspace.ts`、`src/shared/browser-schema.ts`、`src/renderer/browser-panel.ts`；修改 `src/main/index.ts`、`src/main/ipc.ts`、`src/main/window.ts`（窗口 resize 时同步 `localView` bounds、暴露主窗口内容尺寸给浏览器工作区）、`src/preload/index.ts`、`src/renderer/app.ts`、`src/renderer/styles.css`、`src/pipeline/settings-store.ts`（`cloneBrowserEntries` 改为 `sanitizeBrowserEntries`，所有写入路径共用；新增 `upsertBrowserEntry`/`updateLastOpened`）；新增测试与 mock 会话/视图；修订 `architecture.md` 第 27、36、52、121、262–268 行与 `.viberigor/rules/project.md` 对应说明；更新 `tests/integration/ipc-security.test.ts` 的精确通道断言（7 → 13）。
- **Upstream / downstream and interfaces**: 本地 renderer 与 preload（新增白名单方法与 `browser:state` 事件）、主进程 IPC 通道（见 D6 权威表）、`settings.json` 的 `browserEntries`/`lastOpened`；后续 `result-validation`、`task-recovery` 依赖 `BrowserState` 与入口列表；远端页面不获得任何 preload API。
- **Existing data and state**: `settings.json`（schemaVersion 1；未知字段透传；旧文件仅含默认两站读取行为不变；自定义条目追加在默认两项之后）；`persist:v1:<hostname>` 站点档案（既有登录态保留；清除操作仅作用于对应 partition，不触碰任务目录与外部 Cookie 文件）。

## Decisions

### D1 浏览器视图挂载、bounds 与可见性

- 沿用 `BaseWindow` 的 `contentView` 作为父容器：本地界面 `localView` 铺满窗口；新增 `browserView` 作为第二个 `WebContentsView`，`addChildView(browserView)` 置于 `localView` 之上；浏览器面板不可见或未打开时 `browserView` 不挂载/移除（`removeChildView`）并销毁。
- `src/main/window.ts` 导出 `syncLocalViewBounds(window)`：监听 `window.on('resize')`（及创建时）把 `localView.setBounds` 设为主窗口 `getContentBounds()` 的 `{ x: 0, y: 0, width, height }`，并通知浏览器工作区用最新窗口内容尺寸重算远端视图 bounds。这样窗口放大/缩小时本地视图不再固定 1280×800，解决 `baseline.md` 的 S6/N3 视图尺寸部分（已知项关闭）。
- renderer 的 `ResizeObserver` 观察 `#browser-view-host` 尺寸并同时监听 `window` `resize` 重新计算坐标；上报矩形为窗口内容区坐标系（CSS 像素 = Electron DIP，与 `localView` 的 `getBounds()` 原点对齐），主进程用窗口 `getContentBounds()` 夹紧（`x/y` 不小于 0，`width/height` 取 `max(0, min(上报值, 容器宽/高 - x/y))`，`NaN`/非数字/负数视为 0）。无活动视图时 `setBounds`/`setVisible` 无副作用并返回 `{ ok: true }`。
- 窗口 `minimize`/`restore`/`hide`/`show` 时主进程隐藏或恢复远端视图；窗口 `closed` 时调用 `closeActiveView()` 销毁视图与监听。
- 替代方案：把远端视图放在独立 `BaseWindow`（拒绝：用户要“内置浏览器”且与任务面板一体化）；用 `<webview>`（拒绝：架构已明确不用 `<webview>`）。

### D2 会话、站点档案与远端视图生命周期

- 会话：`session.fromPartition('persist:v1:' + normalizeBrowserHostname(hostname))` 获取每个 hostname 独立会话；hostname 取 URL 解析后的小写 `URL.hostname`（去尾点，见 D5）。
- 会话/视图构造细节：`new WebContentsView({ webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, session } })` 只传 `{ session }`、不传 `partition`（`partition` 仅用于 `session.fromPartition(partitionKey)` 的 key 派生）；测试断言 `options.webPreferences.session === mockSession` 且 `partitionKey === 'persist:v1:<hostname>'`；换 hostname 时先 `removeChildView(oldView)` 再 `oldView.webContents.close()` 后新建，`closeActiveView()` 同序。`webPreferences` 无 `preload` 字段（断言其为 `undefined`）。
- 状态机与字段规则：
  | 状态 | 触发 | `active` 字段 |
  |---|---|---|
  | `idle` | 未打开任何入口 / 清除档案后 | `active: null` |
  | `loading` | `loadURL` 发出、`did-start-loading` | `loading: true`，保留目标 `url`/`hostname`/`entryId`，`error: null` |
  | `ready` | `did-finish-load` / `did-navigate` 且为 https | `loading: false`，更新 `url`/`title`/`canGoBack`/`canGoForward`，`error: null` |
  | `failed` | `did-fail-load`（主 frame）或 `certificate-error` 拒绝 | `loading: false`，保留最后一次合法 `url`/`hostname`，`error: { code, message }` |
  | `blank` | `clearProfile` 后 `loadURL('about:blank')` | `active: null`，`lastError: null` |
- `certificate-error` 默认拒绝（`event.preventDefault()`，不调用 `callback(true)`），写 `active.error = { code: 'CERTIFICATE_ERROR', ... }`；`did-fail-provisional-load` 同 `did-fail-load` 处理。
- 持久化只由 Electron `persist:` 前缀保证；应用不主动读写 Cookie 存储文件、不导出 Cookie。

### D3 导航与新窗口拦截

- `http:`/`file:`/`javascript:`/`data:` 等 URL 返回 `UNSUPPORTED_SCHEME`（协议不在白名单）；`new URL` 解析失败或空串返回 `INVALID_URL`；`https://user:pass@host` 因含用户信息返回 `INVALID_URL`。`will-navigate` 与 `will-frame-navigate` 均对主帧做 `parseHttpsUrl` 校验（`will-navigate` 作为主帧备份）；`certificate-error` 拒绝加载并置 `error.code = 'CERTIFICATE_ERROR'`；不注册 `did-create-window`，`setWindowOpenHandler` 恒 `deny`；`render-process-gone` 后置 `active.error` 并保留状态。
- 每个远端 `webContents` 统一处理：
  - `will-navigate`（新签名 `(details, ...)`，取 `details.url`）与 `will-redirect`（取 `details.url`）：`parseHttpsUrl` 不通过则 `event.preventDefault()`，状态记录被拒绝的 URL 脱敏（仅 scheme + hostname，不含 query/path）并通知 renderer。
  - `will-frame-navigate`：子框架同样只允许 `https:`，非 https 阻止并写 `lastError`（不改变主 frame 的 `active`）。
  - `setWindowOpenHandler` 返回 `{ action: 'deny' }`；不注册 `did-create-window`，兜底确保不在应用内打开新窗口；状态中提示用户手动复制地址。
  - `will-attach-webview` 拒绝；`did-fail-load` 保留最后一次合法 URL 并写 `error`。
- 纯函数 `parseHttpsUrl(input)`：`new URL(input)` 成功、`protocol === 'https:'`、`hostname` 非空、`username`/`password` 为空；否则分别返回 `INVALID_URL` 或 `UNSUPPORTED_SCHEME`。`https://user:pass@host` 与 `javascript:`/`data:`/`file:`/`http:`/空串全部拒绝。

### D4 入口列表、自定义持久化与 taskId

- 预设条目 `deepseek`、`yuanbao` 固定存在且不可删除（不提供删除入口/通道）；`settings.browserEntries` 读取时保留默认两项并在其后加载合法自定义条目（`id`/`label` 非空、`url` 为 HTTPS、`id` 与默认及彼此不重复、hostname 不与默认及彼此重复）；不合法条目读取时忽略且不改写原文件；所有原子写回（`saveTaskRoot`、`upsertBrowserEntry`、`updateLastOpened`）统一走 `sanitizeBrowserEntries`，写回结果只含默认两项 + 合法自定义条目（被忽略项的丢弃是明确的写回规则，文档记录）。算法不变量：对**任意**输入都输出 `[deepseek 固定, yuanbao 固定] + 合法自定义（去重）`；旧文件（少于 2 条默认、或超过 2 条、或默认 id 顺序不同）读取后默认两项始终在前，额外条目作为旧版不认识的追加数据保留。
- 自定义 HTTPS 打开时：未勾选“记住此站点”只打开、不新增 `browserEntries`（可更新 `lastOpened`：`entryId: null`、`openedAt` 为当前时间，满足 AC6“不写入 settings.json 的 browserEntries”）；勾选则生成唯一 `id`（`custom-<sanitized-hostname>`，冲突追加 `-2` 等）、`label` 默认取 hostname（可传入 `label`）、`url` 去 fragment 的 HTTPS URL，追加并原子保存；相同 hostname 已有条目则复用已有条目（不重复追加）。
- **taskId 契约裁决（M2/M4）**：`browser:open` 与 `browser:openCustom` 不携带 `taskId`，只更新 `settings.lastOpened`；`task.json.browser` 本变更不写入。IPC handler 不依赖 `TaskStore` 做存在性校验（`BrowserWorkspace` 也不依赖 `TaskStore`），因此无任务时用户也可打开预设入口与自定义地址（满足 AC2/AC4/AC5，见 D6 权威表）。
- 替代方案：要求 `taskId` 必填并在界面引入“当前任务”概念（拒绝：本变更 UI 尚无可选任务的当前任务上下文，且会让 AC2/AC4/AC5 在仅有设置/任务面板时不可用）；新增 `settings:addBrowserEntry` 通道（拒绝：通道散落，合并进 `browser:openCustom` 保持固定 IPC 数量最小）。

### D5 清除站点档案

- `browser:clearProfile(hostname)`：`normalizeBrowserHostname(raw)` 为唯一规范化入口：接受字符串输入（UI 传当前 `active.hostname` 或用户输入），用 `new URL('https://' + trimmed)` 解析、取 `URL.hostname` 小写化并去除尾部 `.` 后，校验 `^[a-z0-9-]+(\.[a-z0-9-]+)*$` 且不含端口/用户信息；不合法返回 `{ ok: false, code: 'INVALID_HOSTNAME' }`。IDN 输入的 hostname 以浏览器规范化后的 punycode 形式使用（`URL.hostname` 已是 punycode）。
- 清除：`session.fromPartition('persist:v1:' + hostname)` 依次 `clearStorageData()`（清空该 partition 全部存储与 Cookie，登录态失效）、`clearCache()`、`flushStorageData()`，合并错误码 `PROFILE_CLEAR_FAILED`（不暴露底层错误详情与凭据）；返回 `{ ok: true, hostname }` 或 `{ ok: false, code, message }`。对从未加载过的 hostname 清除为幂等操作，仍返回 `{ ok: true, hostname }`。
- 只影响该 hostname 的 partition；不修改 `settings.json`、不删除任务目录、不调用 `bili23`；若 `active.hostname === hostname`，内部直接 `webContents.loadURL('about:blank')`（不经 `parseHttpsUrl` 校验，程序化导航不走 `will-navigate`），并把 `active` 置为 `null`、`error: null`（保留 `entries`）。
- 会话权限：`session.setPermissionRequestHandler((_wc, _perm, callback) => callback(false))` 与 `setPermissionCheckHandler(() => false)` 拒绝摄像头、麦克风、通知等一切网页权限请求。

### D6 IPC 与状态形状（唯一权威表）

- 新增通道（全部经 `allowedOrigins` 校验；未受信任 sender 返回既有错误码 `UNTRUSTED_SENDER`）：

| 通道 | 入参 | 成功返回 | 错误码（全部另含 `UNTRUSTED_SENDER`；设置不可读时采用既有 `settingsErrorCode(load.status)` 映射并如实透出） |
|---|---|---|---|
| `browser:getState` | 无 | `{ ok: true; state: BrowserState }` | `SETTINGS_MISSING`、`SETTINGS_CORRUPT`、`SETTINGS_TOO_NEW`、`ROOT_UNAVAILABLE`、`SETTINGS_UNAVAILABLE` |
| `browser:open` | `(entryId: string)` | `{ ok: true; state: BrowserState }` | `UNKNOWN_ENTRY`、`BROWSER_UNAVAILABLE`、`SETTINGS_MISSING`、`SETTINGS_CORRUPT`、`SETTINGS_TOO_NEW`、`ROOT_UNAVAILABLE`、`SETTINGS_UNAVAILABLE` |
| `browser:openCustom` | `({ url: string; remember: boolean; label?: string })` | `{ ok: true; state: BrowserState }`（含更新后的 `entries`） | `INVALID_URL`、`UNSUPPORTED_SCHEME`、`BROWSER_UNAVAILABLE`、`SETTINGS_MISSING`、`SETTINGS_CORRUPT`、`SETTINGS_TOO_NEW`、`ROOT_UNAVAILABLE`、`SETTINGS_UNAVAILABLE` |
| `browser:clearProfile` | `(hostname: string)` | `{ ok: true; hostname: string }` | `INVALID_HOSTNAME`、`PROFILE_CLEAR_FAILED` |
| `browser:setBounds` | `({ x: number; y: number; width: number; height: number })`（坐标系为窗口内容区/CSS 像素；无活动视图时无副作用） | `{ ok: true }` | 无业务错误码 |
| `browser:setVisible` | `(visible: boolean)`（`false` 收起远端视图，`true` 恢复并用最后矩形显示；无活动视图时无副作用） | `{ ok: true }` | 无业务错误码 |

  注：`browser:open` 与 `browser:openCustom` 不携带 `taskId`（见 D4/D6 权威表，`BrowserWorkspace` 不依赖 `TaskStore`，`task.json.browser` 本变更不写入，只更新 `settings.lastOpened`）。设置不可读（`load()` 非 `ok`）时所有通道**均不写入任何设置文件**，`settingsErrorCode(load.status)` 透出 `SETTINGS_MISSING`/`SETTINGS_CORRUPT`/`SETTINGS_TOO_NEW`/`ROOT_UNAVAILABLE`，其他未知失败归并为 `SETTINGS_UNAVAILABLE`；`BROWSER_UNAVAILABLE` 用于视图/会话创建失败或窗口已销毁时。隐藏状态由 `browser:setVisible` 单独控制：`setBounds` 只更新矩形（clamp 后宽或高为 0 时视图显示为空但不改变“可见”标记），`setBounds` 不自动恢复可见性；`setVisible(true)` 时用最后已知矩形显示，若该矩形宽或高为 0 则远端区域不显示（不报错）。
- `BrowserState` 形状：
  ```ts
  interface BrowserState {
    entries: BrowserEntry[];
    active: {
      entryId: string | null;
      custom: boolean;
      url: string;
      hostname: string;
      partitionKey: string;
      title: string;
      loading: boolean;
      canGoBack: boolean;
      canGoForward: boolean;
      error: { code: string; message: string } | null;
    } | null;
    lastError: { code: string; message: string } | null;
  }
  ```
- `settings.lastOpened`：仅在成功打开且 `settingsStore.load()` 返回 `ok` 时原子写入 `{ entryId, openedAt }`（ISO-8601 UTC）；临时自定义 `entryId: null`；设置不可读（`ok:false`）时**不写入任何设置文件**，返回 `SETTINGS_UNAVAILABLE`/对应错误码。`SettingsStore` 的新写入方法（`upsertBrowserEntry`、`updateLastOpened`）复用 `saveTaskRoot` 的损坏/未来版本前置判断（`corrupt`/`future-version` 时返回 `SETTINGS_CORRUPT`/`SETTINGS_TOO_NEW` 且不写文件），并由 `BrowserWorkspace` 内单队列串行化读—改—写，避免并发打开互相覆盖。
- 视图销毁/关闭：`BrowserWorkspace` 提供 `closeActiveView()`（对应架构模块表的方法名），移除子视图并关闭 `webContents`，`active` 置 `null`；窗口 `minimize`/`hide`/`closed` 时隐藏远端视图，`closed` 时销毁。
- preload 只追加：`getBrowserState`、`openBrowser(entryId)`、`openCustomBrowser(input)`、`clearBrowserProfile(hostname)`、`setBrowserBounds(rect)`、`setBrowserVisible(visible)`、`onBrowserStateChanged(callback)`（主进程通过 `localView.webContents.send('browser:state', state)` 只发给本地 renderer；回调返回取消订阅函数；`send` 前检查 `!isDestroyed()`；renderer 卸载时取消订阅；重复订阅只保留最后一次/按回调集合去重）。接线：`createPreloadApi(ipc)` 的 `IpcRendererLike` 增加可选 `on/off`，事件通道白名单仅 `browser:state`（`ipcRenderer.on('browser:state', (_event, state) => callback(state))`，返回 `ipcRenderer.removeListener`）；`createApplicationShell` 暴露 `localView.webContents`/`sendToRenderer` 给 `BrowserWorkspace` 作为 `sendState` 注入。
- 替代方案：renderer 轮询 `browser:getState`（拒绝：状态变更事件需要推送，且轮询会放大 IPC 负载）。

### D7 界面面板、可见性与焦点

- `src/renderer/browser-panel.ts` 新增浏览器面板：条目按钮（DeepSeek、元宝、持久化自定义项）、当前站点标签、自定义地址输入框 + “记住此站点”复选框 + “打开”按钮、“清除此站点档案”按钮（对当前 hostname）、错误提示、远端视图宿主 `#browser-view-host`（`aria-hidden="true"` 占位，仅用于计算 bounds）。
- `src/renderer/app.ts` 在本地任务面板旁渲染浏览器面板；浏览器面板仅在 `settings.ok === true` 时渲染（`settings.ok === false` 时只渲染设置面板，与现有行为一致）；两者并存（上下/左右分栏由 `styles.css` 决定），浏览器面板可见性切换时调用 `setBrowserVisible` 并上报 `setBrowserBounds`。
- 焦点：打开入口后本地工具栏保持可操作；远端视图可见时 `browserView.webContents.focus()` 仅在用户点击宿主区域后由主进程触发（可选）；隐藏远端视图时若焦点在远端视图，主进程把焦点交还 `localView.webContents.focus()`。真实键盘/焦点行为列为人工验收项。
- 样式沿用 `styles.css` CSS 变量与卡片、按钮体系；新增 `.browser-panel`、`.browser-toolbar`、`.browser-entry`、`.browser-view-host` 等类；`data-testid` 沿用现有命名（`browser-entry-list`、`browser-custom-url`、`browser-remember`、`browser-open-custom`、`browser-clear-profile`、`browser-view-host`）。
- 替代方案：弹出独立浏览器窗口（拒绝：违反“独立面板”的已确认澄清）。

### D8 架构措辞同步与模块边界

- **架构修订（用户确认后作为本变更交付的一部分写入 `architecture.md`）**，精确 before → after：
  1. 第 27 行模块表：当前为 `| 浏览器工作区 | 管理 WebContentsView、按 hostname 隔离持久站点档案、拒绝非 HTTPS 导航 | 任务存储 | openEntry、openCustom、closeActiveView、clearProfile |` → 改为 `| 浏览器工作区 | 管理 WebContentsView、按 hostname 隔离持久站点档案、拒绝非 HTTPS 导航 | 应用界面（不依赖任务存储） | openEntry、openCustom、closeActiveView、clearProfile、getState、setBounds、setVisible |`；并在模块依赖句补充“浏览器工作区不依赖任务存储”。
  2. 第 36 行改为 `应用只记录 partitionKey、entryId 和打开时间，不读取页面内容或生成结果` → `浏览器工作区只更新 settings.lastOpened（entryId/openedAt），任务记录的 browser 字段由后续任务编排变更写入，期间不读取页面内容或生成结果`。
  3. 第 52 行：`任务只记录最近打开的 entryId、partitionKey 和时间` → 保留为后续任务编排写入的契约，并在句末加“（`browser-workspace` 变更不写 task.json，仅更新 settings.lastOpened）”。
  4. 第 121 行：`用户输入的自定义地址只用于当前浏览，不写入 browserEntries。` → `用户输入的自定义 HTTPS 地址默认只用于当前浏览；勾选“记住此站点”时持久化到 browserEntries（唯一 id、label、url，按 hostname 去重），未勾选时不写入。默认两项不可删除。`
  5. 第 262–268 行 IPC 修订后的完整清单（破坏性形状变更：`browser:openCustom`/`browser:clearProfile` 与新增通道；项目未发布、无外部调用方，不需要迁移窗口）：
     - `browser:open(entryId) -> { ok: true; state: BrowserState } | { ok: false; code; message }`
     - `browser:openCustom({ url, remember, label? }) -> { ok: true; state: BrowserState } | { ok: false; code; message }`
     - `browser:clearProfile(hostname) -> { ok: true; hostname } | { ok: false; code; message }`
     - `browser:getState() -> { ok: true; state: BrowserState }`
     - `browser:setBounds(rect) -> { ok: true }`（rect 为窗口内容区坐标）
     - `browser:setVisible(visible) -> { ok: true }`
     - 推送事件 `browser:state`（`localView.webContents.send`，仅发给已注册本地 renderer，远端页面不获得）
     - 错误码：`UNKNOWN_ENTRY`、`INVALID_URL`、`UNSUPPORTED_SCHEME`、`INVALID_HOSTNAME`、`PROFILE_CLEAR_FAILED`、`SETTINGS_MISSING`、`SETTINGS_CORRUPT`、`SETTINGS_TOO_NEW`、`ROOT_UNAVAILABLE`、`SETTINGS_UNAVAILABLE`、`BROWSER_UNAVAILABLE`、`UNTRUSTED_SENDER`；不引入 `taskId` 参数。
  6. `.viberigor/rules/project.md` 第 54 行“自定义地址只允许 HTTPS”与新措辞不冲突，保持不变；如后续规范要求“未勾选不入 browserEntries”，在阶段 6 规格同步时统一。
- 模块边界：新增 `src/main/browser-workspace.ts` 封装 `BrowserWorkspace`（视图生命周期、导航拦截、session/partition、清除档案、状态推送、bounds/可见性），通过注入接口（`createWebContentsView`、`getSession`、`getContentSize`、`sendState` 等）便于 Vitest mock；`BrowserWorkspace` 构造依赖只含 `settingsStore`、session/view 工厂、状态发送函数，**不依赖 `TaskStore`**；`src/main/ipc.ts` 注入 `BrowserWorkspace` 并注册通道（不含 taskId 校验）。
- 共享契约：`src/shared/browser-schema.ts`（`BrowserState`、错误码、`parseHttpsUrl`/`normalizeBrowserHostname` 可在 `src/main/browser-policy.ts` 实现并由 schema 导出类型）；`settings-store.ts` 新增 `upsertBrowserEntry(entry)` 与 `updateLastOpened(entryId, openedAt)` 原子方法，均以 `sanitizeBrowserEntries` 为准。

## Compatibility

- `settings.json` 保持 `schemaVersion: 1`，只新增合法自定义 `browserEntries`，不改变既有字段名与含义；旧文件（仅 2 条默认）读取与保存行为不变；未知字段继续透传。
- `cloneBrowserEntries` 改为 `sanitizeBrowserEntries`：对任意输入输出默认两项在前 + 合法自定义条目（按 `id` 与 hostname 去重）；被忽略的不合法条目在读取时不影响返回，下一次成功写回时丢弃（明确规则，避免静默回退丢失合法自定义项）。
- 回归预期更正：既有“旧文件必须恰好 2 条否则回退默认”的行为改为“默认条目始终命中、额外合法条目追加”；`settings-store.test.ts` 增加 1 条默认+1 条合法自定义、3 条、重复 id/hostname、非法自定义等用例并在设计/验证记录说明。
- `lastOpened.entryId` 对临时自定义地址写 `null`（原类型允许 `string | null`），旧读取逻辑兼容。
- IPC 只追加新通道与 preload 方法，不修改既有 `settings:*`、`tasks:*` 通道签名与错误码；`tests/integration/ipc-security.test.ts` 的通道断言从 7 个更新为 13 个。
- `persist:v1:<hostname>` partition 命名不变，已有站点档案（若存在）可继续使用，不需要迁移窗口。
- 架构文档修订已在 D8 给出 before → after，阶段 6 规格同步时 `application-settings` 的默认入口持久化需求新增“自定义 HTTPS 可选持久化”场景。

## Regression Scope

- 既有 59 项测试与 `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 必须全部通过。
- 本地任务面板与 `localView` 加载（开发分支 `/src/renderer/index.html`、打包 `app://video2knowledge/...`）、`app://video2knowledge` 协议、IPC origin 校验、单实例锁（`app.exit(0)`、restore→focus）、`window-security.test.ts` 不回归。
- `settings.json` 损坏/未来版本恢复与“不覆盖损坏文件”约束：`updateLastOpened`/`upsertBrowserEntry` 在 `load()` 非 `ok`（`corrupt`/`future-version`）时仅返回错误码不写文件；`saveTaskRoot` 原逻辑不回归。
- 任务根目录验证、任务去重、canonical URL、七阶段初始 `pending` 与本地依赖边界检查（`external-boundary.test.ts`、`toolchain.test.ts`）不回归。
- `settings-store.test.ts` 现有“默认两项长度 2”断言更新为“旧文件仍返回 2 项默认 + 自定义条目追加”；新增“3 条 → 2 默认 + 1 自定义”“1 条默认+1 条合法自定义 → 2 默认+1 自定义”“`saveTaskRoot` 后自定义条目仍在”的回归用例。`browserEntries` 旧行为（默认两项、非法条目回退默认）在新增自定义校验后，对仅含默认两项的数据仍一致；额外合法条目从“被忽略”变为“追加保留”，由新增测试覆盖。

## Rollback

- 本变更不涉及数据库、生产数据或外部凭证写入；回退方式为撤销本变更提交（删除 `browser-workspace.ts`、`browser-schema.ts`、`browser-policy.ts`、`browser-panel.ts` 及新增 IPC/preload 方法，恢复 `settings-store.ts`、`window.ts`、`ipc.ts`、`renderer/app.ts`、`styles.css`、`architecture.md`、`rules/project.md` 原文与 `ipc-security.test.ts` 通道断言）。
- 回退后 `settings.json` 中已持久化的自定义 `browserEntries` 与 `persist:v1:*` 站点档案为追加数据：旧 `cloneBrowserEntries` 只识别恰好 2 条默认则回退默认，旧版打开会丢失自定义条目（仅默认两站显示），属预期降级且不会损坏旧应用；如需彻底清理可由用户删除新增条目或应用数据目录中对应 partition（本应用不自动删除站点档案）。验证方式：回退提交后跑 `npm test`（59/59）、`npm run typecheck`、`npm run lint` 退出 0。

## Checkpoints

- **CP1（视图挂载、安全边界与 resize）**：`BrowserWorkspace` 创建远端视图、`webPreferences` 安全断言、非 HTTPS（`will-navigate`/`will-redirect`/`will-frame-navigate`）与 `window.open` 拦截、`localView` resize 同步测试通过后停下确认。
- **CP2（IPC、入口持久化与 settings 兼容）**：13 通道断言、preload 白名单（`Object.keys` 精确断言同步更新）、`browser:open/openCustom/clearProfile/getState/setBounds/setVisible`、`sanitizeBrowserEntries` 不变量（1/3 条、重复、非法）、`lastOpened` 在 non-ok 设置下不写文件、重启后自定义条目保留/临时不出现测试通过后停下确认。
- **CP3（面板、样式与全量回归）**：浏览器面板渲染、bounds 上报/可见性切换、清除档案交互测试与 `npm test/lint/typecheck/make` 全部通过后停下确认（含人工验收项：真实 DeepSeek/元宝登录态保留与清除后失效）。

## Risks / Trade-offs

- 远端页面不可信（站点注入、越权跳转、`window.open`） → `will-navigate`/`will-redirect`/`will-frame-navigate`/`setWindowOpenHandler` 拦截，`webPreferences` 固定无 preload、sandbox、contextIsolation，不注册 `did-create-window`，并加静态/集成断言。
- `WebContentsView` bounds 与 DOM 布局同步依赖 renderer 上报，窗口最小化/隐藏时视图可能残留 → 主进程监听 `resize`/`minimize`/`restore`/`hide`/`show`，面板隐藏调用 `setVisible(false)`，clamp 规则在 D1 明确。
- profile 清除调用 `clearStorageData()` 可能受 Electron 版本行为差异影响 → 注入 session 接口在测试中断言调用参数与顺序，并在真实环境做人工验收（登录态失效、其他 hostname 不受影响）。
- `settings.json` 自定义条目增长与非法条目 → 按 `id`/hostname 去重并在读取时过滤，所有写回走 `sanitizeBrowserEntries` 原子写入，non-ok 设置不写文件。
- 远端视图渲染失败（证书错误、站点改版、网络不可达） → `certificate-error` 默认拒绝并写 `active.error.code = 'CERTIFICATE_ERROR'`（拒绝后不再被 `did-fail-load` 覆盖该错误码），`did-fail-load` 保留当前 URL 并显示错误状态与“重试/返回入口”提示，避免无说明空白页。
- 新增测试断言与既有 59 项中的通道数量断言冲突 → 明确更新 `ipc-security.test.ts`（7 → 13），并在回归范围记录。
- `clearProfile` 的 hostname 规范化与 partition 命名不一致（大写/尾点/端口） → `normalizeBrowserHostname` 作为唯一切入口，规范化后再拼 `persist:v1:<hostname>` 并返回规范化 hostname，避免不同写法建出两套登录态。

## Risk Review Record

- 首轮独立工程评审（2026-12-23）结论：**不通过，需修订后重审**（M1–M6 必须解决、S1–S7 建议解决、N1–N4 可以不管）。
- 已修订：M1 补齐 Impact Analysis/Compatibility/Regression Scope/Rollback/Checkpoints；M2/M4 改为 `browser:open`/`browser:openCustom` 不带 `taskId`、`BrowserWorkspace` 不依赖 `TaskStore`；M3 增加 `syncLocalViewBounds` 解决 S6/N3 视图尺寸；M5 给出 D6 唯一权威通道表并补全架构修订 before → after；M6 统一 `sanitizeBrowserEntries` 入口、non-ok 写保护并加回归测试；S1 新增 Verification Map；S2–S6 在 D1/D2/D3/D5/D7 补齐 clamp、状态机、重定向/子 frame、hostname 规范化与焦点说明；S7 在 D8 记录精确措辞与确认要求。
- N1–N4 不处理：label 默认 hostname 为产品文案取舍；错误码二选一/文件布局/`lastOpened` null 已明确，不阻塞。
- 第二轮独立复查（`ses_d5d1fdfc5ffeLyFeJ4BZh9eMl8`）结论“有条件通过”，提出 M1（`browserEntries` 不变量与 `saveTaskRoot` 写回）、M2（AC8/AC10/AC12 验证方式）、S1–S9（IPC 权威表与架构修订完整清单、返回 `{ok,state}` 对齐 `tasks:get`、preload `on/off` 接线、`session` 构造参数与 `partition` 断言、bounds 坐标系与 `null` 语义、`will-frame-navigate`/权限/证书、无 taskId 契约、`lastOpened` 串行与 non-ok 写保护、`localView` resize）。
- 已按第二轮意见再次修订：D6 通道表改为统一 `{ ok: true, state } | { ok: false, code, message }`；D8 给出修订后的完整 IPC 清单与错误码；D2/D3/D5/D6 补 `session` 只传 `{ session }`、`closeActiveView`、`setPermissionRequestHandler(false)`、`about:blank` 不经 URL 校验、`BrowserWorkspace` 写队列；D4/Compatibility 明确 `sanitizeBrowserEntries` 算法不变量与旧行为更正；D1 明确 `setBounds` 坐标系/无 `null`；D7/preload 补 `on/off` 接线说明；Verification Map 补 AC8/AC10/AC11/AC12 具体断言。
- 待第三轮独立复查确认后进入用户方案门禁。
- 第二轮复查（`ses_d5d1d0dc9ffewqZBAjhAHKExXb`）结论“有条件通过”（首轮 M1–M6 全部已解决，AC1–AC12 无缺口），新增必须解决 N1（D8 段残留 `isKnownTaskId` 括注）与建议 N2/N3（D6 错误码枚举与表不一致、D1 中 clamp 为 0 与 `setVisible` 状态裁决不一致）及 N7（preload 白名单断言 7→13 同步）。
- 已修 N1（删除 `isKnownTaskId` 括注，`ipc.ts` 不接入 `TaskStore`）、N2（D6 表列全 `SETTINGS_MISSING/CORRUPT/TOO_NEW/ROOT_UNAVAILABLE` 并由 `settingsErrorCode(load.status)` 透出，未知归并 `SETTINGS_UNAVAILABLE`）、N3（`setBounds` 只更新矩形、可见性只由 `setVisible` 控制，`setVisible(true)` 在矩形宽高为 0 时不显示不报错）、N7（兼容性/Verification Map 补 preload 方法精确断言同步更新）。第三轮子 agent（`ses_d5d1fdfc…`）已返回，以本人工核对记录为准；可进入用户方案门禁。
## Verification Map

| AC | 验证方式（测试/命令/人工） |
|---|---|
| AC1 四命令退出 0、59 基线不回归 | `npm test`、`npm run lint`、`npm run typecheck`、`npm run make` 退出 0；全量测试 |
| AC2 本地任务面板保留 + 独立浏览器面板加载 DeepSeek/元宝 | `renderer-task-panel.test.ts` 现有用例不回归；新增 `browser-panel.test.ts`、`browser-workspace.test.ts`（无 taskId 打开预设入口）；真实 GUI 人工确认 |
| AC3 webPreferences 与无 preload API | `browser-workspace.test.ts` 断言视图构造参数 `{ nodeIntegration: false, contextIsolation: true, sandbox: true, 无 preload }`；静态断言远端视图无 preload 字段 |
| AC4 未知 entryId 返回稳定码且不建视图 | `browser-workspace.test.ts`：`browser:open('unknown')` 返回 `UNKNOWN_ENTRY` 且 view 工厂未调用 |
| AC5 `openCustom` 仅 HTTPS + partition | `browser-workspace.test.ts` 参数化：`file:`/`http:`/`javascript:`/无效/空串 返回对应码；合法 https 使用 `persist:v1:<hostname>` |
| AC6 记住此站点持久化 / 临时不写 | `settings-store.test.ts`（`upsertBrowserEntry`、重启读取）；`ipc-security.test.ts`（未勾选不写 settings、勾选后 entries 增加、重复 hostname 去重） |
| AC7 预设不可删 + 自定义重启保留 | `settings-store.test.ts`：默认两项始终在首、无删除通道；重启后 `load()` 含自定义 |
| AC8 按 hostname 清除档案、不影响其他 hostname/settings/任务 | `browser-workspace.test.ts`：mock 两个 hostname 会话，仅目标 session 调用 `clearStorageData`/`clearCache`/`flushStorageData`，另一个无调用；settings 与任务目录文件不变；非法 hostname 返回 `INVALID_HOSTNAME`；清除后 `getState().active` 为 `null`；未加载过 hostname 幂等 `{ok:true}` |
| AC9 拒绝非 HTTPS 导航与 window.open | `browser-workspace.test.ts`：`will-navigate`/`will-redirect`/`will-frame-navigate` 到 `http:/file:/javascript:/data:` 各一例 `preventDefault`；`setWindowOpenHandler` 返回 `{action:'deny'}`；`certificate-error` 拒绝；会话权限请求回调 `false` |
| AC10 partition 隔离与重启保留 | mock 断言 `session.fromPartition('persist:v1:<hostname>')` 按 hostname 区分，两个 `BrowserWorkspace` 实例（模拟重启）打开同一 URL 得到相同 `partitionKey`；真实登录态保留与重启由用户人工验收（DeepSeek/元宝） |
| AC11 现有任务/设置/存储测试通过 + 新逻辑测试 + 不读写 Cookie 内容 | 全量 `npm test`；grep/测试确认无 Cookie 读写 API（`cookies` 未调用、无 `getAllCookies`/`cookies.get`）、无导出写入任务目录；`ipc-security.test.ts` 通道路数与 preload 白名单精确断言更新 |
| AC12 提交信息 hook + 新文件无凭据 | `D:\Git\bin\sh.exe tools/check-commit-msg.sh --range ...`；`git diff --staged` 敏感词扫描（`cookie|token|secret|password|api[_-]?key` 仅允许出现在说明/类型名而无值）；`src/**` 新增文件凭据静态扫描；人工检查 |
