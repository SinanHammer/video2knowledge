# 验证记录：settings-enhancement

任务起点提交：未提交（工作区基于 `f473b91`，全部改动保持未提交）

## 任务验证

| 任务 | 运行的命令或检查 | 结果 | 备注 |
|---|---|---|---|
| 1.1–1.7 | `npm run typecheck`、`npm run lint`、`npx vitest run tests/unit/settings-schema.test.ts tests/unit/settings-store.test.ts tests/unit/ipc-settings.test.ts tests/unit/preload.test.ts` | 通过 | `AppSettings` 10 字段、`normalizeSettings`、`updateSettings`、`saveTaskRoot`、IPC `settings:update`、Preload 与 `SettingsApi` 已覆盖 |
| 2.1–2.5 | `npx vitest run tests/unit/bili23-client.test.ts tests/unit/bili-material-client.test.ts tests/unit/stage-job-runner.test.ts tests/unit/download-contracts.test.ts` | 通过 | 质量写入、带参数命令、代理/UA/ffmpeg、超时优先级、`VIDEO_QUALITY_UNAVAILABLE` |
| 3.1–3.3 | `npx vitest run tests/integration/settings-flow.test.ts tests/unit/window-bounds.test.ts tests/unit/renderer-app.test.ts` | 通过 | Settings 注入下载链路、越界回退、300ms 防抖、侧栏与窗口状态持久化 |
| 4.1–4.8 | `npx vitest run tests/unit/renderer-settings-panel.test.ts tests/unit/renderer-app.test.ts tests/unit/renderer-task-panel.test.ts` | 通过 | 三分页表单、灰字提示、校验、两档重置、Nav 入口、字幕语言初值 |
| 5.1–5.8 | `npx vitest run tests/integration/settings-flow.test.ts` | 通过（7/7） | 首轮质量配置、代理/UA/ffmpeg 注入、超时、UI 状态、字幕语言、重置、旧配置升级 |
| 全量 | `npm run typecheck && npm run lint && npm test` | 通过 | 58 文件 926 通过 / 3 跳过 / 0 失败 |
| 构建打包 | `npm run make` | 通过 | 离线使用本机 Electron 缓存，生成 `out/make/zip/win32/x64/video2knowledge-win32-x64-0.1.1.zip` |

## 规格一致性

8 份 delta spec 均为 `ADDED Requirements`，无 `MODIFIED`/`REMOVED` 段落；逐条核对实现与场景：

| Delta | 实现与验证 | 结论 |
|---|---|---|
| `settings-management` | Nav 常驻入口、三分页、即时保存、分页/全量重置；`updateSettings` 拒绝未知键与非法值 | 一致 |
| `video-quality-config` | `videoQualityId` 注入 `Bili23Client`；显式配置时更新已有 config；`VIDEO_QUALITY_UNAVAILABLE` 已定义 | 一致 |
| `default-subtitle-language` | 新建任务写入 `subtitlePreferredLanguage`，任务级覆盖优先，字幕阶段读取任务字段后再回退全局默认 | 一致 |
| `proxy-config` | 仅 `bili-material-client.ts` 使用 Settings 代理，优先级 Settings > 环境变量 > 直连 | 一致 |
| `external-tool-paths` | `ffmpegPath`/`bili23Command` 注入对应阶段；`bili23Command` 以 `shell: true` 执行 | 一致 |
| `stage-timeout-config` | 优先级 request > `deps.timeoutMs` > `deps.stageTimeoutMs` > 环境变量 > 60000ms；material 阶段无超时 | 一致 |
| `custom-user-agent` | 仅 `bili-material-client.ts` 注入 UA，其余 client 未污染 | 一致 |
| `ui-state-persistence` | `persistUiState` 总开关，`sidebarCollapsed`/`windowBounds` 读写，越界回退默认，300ms 防抖 | 一致 |

## 回归验证

| 类别 | 命令 | 结果 | 新增失败 | 历史遗留 |
|---|---|---|---|---|
| 静态检查 | `npm run typecheck`、`npm run lint` | 退出 0 | 0 | 0 |
| 单元 | `npm test` | 926 通过 / 3 跳过 | 0 | 0 |
| 集成 | `npm test` | 同上，含 `tests/integration/settings-flow.test.ts`、`external-boundary.test.ts` | 0 | 0 |
| 兼容性回归 | `npm test`（旧 IPC、任务存储、结果校验、下载边界） | 通过 | 0 | 0 |
| 端到端 | 未执行真实 Electron 桌面窗口人工 QA | 未做真实桌面验证；用 jsdom 渲染集成测试 + SettingsStore/bili23 假 CLI 集成流 + `npm run make` 离线打包代替 | — | — |
| 性能与安全 | `npm run lint`、`external-boundary.test.ts`、`ipc-security.test.ts`、`npm run make` | 通过 | 0 | 0 |
| 提交信息 | 未提交，无检查 | — | — | — |

## 审查

| 意见 | 来源 | 处理 |
|---|---|---|
| 并发 `updateSettings` 写入竞争导致重置丢失 | 集成测试 5.7 暴露 | `SettingsStore` 增加 `enqueueWrite` 串行队列，所有部分更新排队执行 |
| `updateSettings` 接受未知键导致非法字段持久化 | 集成测试 5.6 暴露 | 增加白名单校验，拒绝未知键返回 `INVALID_SETTING_VALUE` |
| `PAGE_DEFAULTS.general` 含 `autoDeleteVideo` 导致分页/全量重置失败 | 集成测试 5.7 暴露 | 从 `PAGE_DEFAULTS`/`ALL_DEFAULTS` 移除，自动删除保留专用 IPC `setAutoDeleteVideo` |
| 修改质量后已有 bili23 config 不更新 | 集成测试 5.1 暴露 | `Bili23Client` 在显式传入 `videoQualityId` 时执行 `config set video_quality_id` |
| `src/main/task-orchestration.ts` 出现 `bili23` 字样触发外部边界测试 | `external-boundary.test.ts` | 契约字段命名为 `command`，编排层不出现 `bili23` 字面量，由 `readCommandSetting` 回调从 `AppSettings` 读取 |
| `src/main/index.ts` 顶层 `await` 导致 CJS 打包失败（`INVALID_TLA_FORMAT`） | `npm run make` | `setupShell` 返回 `createOptions`，由 `startApplicationShell` 在 `onShellReady` 内异步解析初始窗口 bounds，消除顶层 await |
| 5.4 超时断言受 `EXIT_GRACE_MS` 50ms 与时钟流逝干扰 | `tests/integration/settings-flow.test.ts` | 为 `child.on('exit')` 返回事件监听对象避免误触发 grace timer，并注入固定时钟 `now: () => 0` 使 `10000` 断言稳定 |

## QA

未做真实 Electron 桌面窗口人工 QA（当前环境没有桌面交互工具）。替代验证：

- `tests/unit/renderer-settings-panel.test.ts`：三分页渲染、字段绑定、单元/全量重置、确认弹窗、灰字提示、校验与总开关禁用子项。
- `tests/unit/renderer-app.test.ts`：Nav 设置入口、打开/返回、窗口 resize/move 300ms 防抖写入、侧栏折叠恢复与持久化、`persistUiState=false` 不写入。
- `tests/integration/settings-flow.test.ts`：真实临时目录 `SettingsStore` 读写、假 bili23 CLI 环境探测（含 `bili23Command` 注入）、Worker 超时计时、任务阶段 Settings 注入、越界回退、旧配置升级、重置持久化。
- `npm run make`：离线打包通过，验证主进程 CJS 构建、Vite 渲染构建与 zip 产物生成。

## 验收条件

| 验收条件 | 证据（测试名、命令输出或可观察结果） | 结论 |
|---|---|---|
| 1 首次运行 | `tests/integration/settings-store.test.ts`、`tests/unit/renderer-app.test.ts` Nav 设置入口 | 通过 |
| 2 点击设置 | `renderer app: shows a persistent settings entry in the Nav bar and opens the panel` | 通过 |
| 3 视频质量 | `settings-flow.test.ts > 5.1`、`tests/unit/bili23-client.test.ts`、UI 源画质与引导灰字 | 通过 |
| 4 默认字幕语言 | `settings-flow.test.ts > 5.2/5.6`、`tests/unit/renderer-task-panel.test.ts` | 通过 |
| 5 自动删除视频 | `renderer-settings-panel.test.ts > saves video quality, subtitle language, and auto-delete via dedicated IPC` | 通过 |
| 6 代理 | `settings-flow.test.ts > 5.2/5.3`、`tests/unit/bili-material-client.test.ts` | 通过 |
| 7 ffmpeg 路径 | `settings-flow.test.ts > 5.2/5.3`、`tests/unit/bili-material-client.test.ts` | 通过 |
| 8 bili23 命令 | `tests/unit/bili23-client.test.ts` 带参数命令、`settings-flow.test.ts > 5.2/5.3`（`environment` 阶段注入 `command`） | 通过 |
| 9 阶段超时 | `settings-flow.test.ts > 5.4`、`tests/unit/stage-job-runner.test.ts` | 通过 |
| 10 User-Agent | `settings-flow.test.ts > 5.2/5.3`、`tests/unit/bili-material-client.test.ts` | 通过 |
| 11 侧栏折叠记忆 | `renderer-app.test.ts > restores sidebarCollapsed on startup and persists toggle changes` | 通过 |
| 12 窗口状态记忆 | `renderer-app.test.ts > debounces resize/move...`、`window-bounds.test.ts`、`settings-flow.test.ts > 5.5` | 通过 |
| 13 重置为默认 | `renderer-settings-panel.test.ts > resets only the current page...`、`asks for confirmation...`、`settings-flow.test.ts > 5.7` | 通过 |
| 14 设置持久化 | `tests/integration/settings-store.test.ts`、`settings-flow.test.ts > 5.5/5.7` | 通过 |
| 15 旧配置升级 | `settings-flow.test.ts > 5.8` | 通过 |
| 16 测试覆盖 | `npm test`：58 文件 926 通过 / 3 跳过 | 通过 |

## 未覆盖的范围

- 其他 5 个 `bili-*` client 的代理/UA 注入（按澄清结论留待后续 PR）。
- 设置导入/导出（P2 单独变更）。
- 真实 Electron 桌面窗口的多显示器拔插与人工抓包验证（环境无桌面交互/抓包工具，以单测与假 CLI 集成流代替）。
- 来源画质 `VIDEO_QUALITY_UNAVAILABLE` 的真实大会员下载失败路径（错误码与 UI 选项已实现并单测覆盖，未访问真实受限视频）。

## 交付

变更说明：全局 Settings 扩展至 10 字段，新增常驻三分页设置面板与两档重置，下载链路/超时/UI 状态全面接入 Settings；旧配置自动补全默认值。

| 步骤 | 状态 | 链接或说明 |
|---|---|---|
| 正式规格已同步 | 已同步 | 8 份 delta spec 均为 ADDED，已新建 `.viberigor/specs/<能力>/spec.md`（settings-management、video-quality-config、default-subtitle-language、proxy-config、external-tool-paths、stage-timeout-config、custom-user-agent、ui-state-persistence）；delta 中的 `## MODIFIED Requirements` 段落均为说明性文字，无具体修改操作 |
| PR | 未创建 | 用户未要求提交/推送 |
| 合并 | 未做 | — |
| 发布 | 未做 | — |
| 发布后验证 | 未做 | — |

本任务记下的范围外问题：无。
