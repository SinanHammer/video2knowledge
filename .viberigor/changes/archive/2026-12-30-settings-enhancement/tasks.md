# Tasks

## CP1: Schema & Storage（检查点 1：Settings Schema 与存储层）

- [x] 1.1 扩展 `AppSettings` 接口：新增 10 字段（含 `sidebarCollapsed`、`windowBounds`），显式声明，移除 index signature
  - Files: `src/shared/settings-schema.ts`
  - Steps: 写单测验证接口字段存在与类型 → 修改接口定义 → 运行 typecheck
  - Verify: `npm run typecheck` 通过；单测 `settings-schema.test.ts` 新增字段断言通过

- [x] 1.2 实现 `SettingsStore.normalizeSettings` 补全所有新字段默认值（显式解构，避免遗漏），保留旧字段值
  - Files: `src/pipeline/settings-store.ts`、`tests/unit/settings-store.test.ts`
  - Steps: 写单测覆盖每字段缺失/非法/正确情况、传入含旧 4 字段的 partial 验证保留旧值且新字段补默认 → 修改 `normalizeSettings` 显式解构每字段补默认值 → 运行单测
  - Verify: 单测全通过（含 `videoQualityId=80`、`defaultSubtitleLanguage='auto'`、`proxy=''`、`ffmpegPath=''`、`bili23Command=''`、`stageTimeoutMs=undefined`、`customUserAgent=''`、`persistUiState=true`、`sidebarCollapsed=false`、`windowBounds=null`；旧字段保留）

- [x] 1.3 实现 `SettingsStore.updateSettings(partial)` 部分更新方法，原子写入，类型校验拒绝无效值
  - Files: `src/pipeline/settings-store.ts`、`tests/unit/settings-store.test.ts`
  - Steps: 写单测：部分更新合并、类型校验拒绝（如 `taskRootPath: 123` 返回 `INVALID_SETTING_VALUE` 且文件不变）、并发写入安全 → 实现 `updateSettings` 复用 `readWritableSettings`+`writeAtomic` → 运行单测
  - Verify: 单测全通过；`npm run typecheck` 通过

- [x] 1.4 更新 `saveTaskRoot` 写入新字段默认值
  - Files: `src/pipeline/settings-store.ts`、`tests/unit/settings-store.test.ts`
  - Steps: 写单测：首次选目录创建的 settings 包含所有新字段默认值 → 修改 `saveTaskRoot` 构建 settings 时显式补全 → 运行单测
  - Verify: 单测全通过

- [x] 1.5 新增 IPC `settings:update` handler，复用 `trusted` 校验，参数透传给 store
  - Files: `src/main/ipc.ts`、`tests/unit/ipc-settings.test.ts`（新增）
  - Steps: 写单测：验证 `registerLocalIpc` 注册了 `settings:update`、复用 `trusted` 校验、参数透传给 `settingsStore.updateSettings` → 在 `registerLocalIpc` 新增 handler 调用 `settingsStore.updateSettings` → 运行单测
  - Verify: 单测通过；`npm run typecheck` 通过

- [x] 1.6 Preload 暴露 `updateSettings` 与 `setAutoDeleteVideo` API
  - Files: `src/preload/index.ts`、`tests/unit/preload.test.ts`
  - Steps: 写单测：`window.api.settings.updateSettings` 与 `setAutoDeleteVideo` 均可调用 → 在 `createPreloadApi` 新增暴露 → 运行单测
  - Verify: 单测通过

- [x] 1.7 渲染侧 `SettingsApi` 接口新增 `updateSettings`，`SettingsPanel` 调用即时保存
  - Files: `src/renderer/settings-panel.ts`、`tests/unit/renderer-settings-panel.test.ts`
  - Steps: 写单测：`api.updateSettings` 类型正确 → 扩展 `SettingsApi` 接口 → 运行单测
  - Verify: `npm run typecheck` 通过；SettingsApi 接口含 `updateSettings` 方法签名正确

---

## CP2: Download Link（检查点 2：下载链路注入 Settings）

- [x] 2.1 `bili23-client.ts` 接受 `videoQualityId` 与 `bili23Command` 参数，环境检查/登录写入配置
  - Files: `src/external/bili23-client.ts`、`tests/unit/bili23-client.test.ts`
  - Steps: 写单测：probeEnvironment 接受参数、配置缺失时写入、配置存在时跳过、质量修改后再次 probe 更新 config、带参数命令（如 `bili23 --no-color`）通过 `shell: true` 执行 → 修改 `Bili23ClientOptions` 增加 `videoQualityId?`、`bili23Command?`、修改 `probeEnvironment` 与登录调用逻辑 → 运行单测
  - Verify: 单测全通过（含质量更新、带参数命令执行）

- [x] 2.2 `bili-material-client.ts` 接受 `proxy`、`customUserAgent`、`ffmpegPath`，注入下载链路
  - Files: `src/external/bili-material-client.ts`、`tests/unit/bili-material-client.test.ts`
  - Steps: 写单测：代理优先级、UA 头注入、ffmpeg 路径回退、其余 5 个 bili-* client 未接收 proxy/UA 参数（Mock 构造函数验证） → 修改 `BiliMaterialClientOptions` 增加三字段、修改 `runFfmpeg` 与 HTTP 选项 → 运行单测
  - Verify: 单测全通过（含代理优先级、UA 头、ffmpeg 回退、其余 client 无污染）

- [x] 2.3 `stage-job-runner.ts` 超时优先级：Settings > 环境变量 > 默认值，请求级最高
  - Files: `src/main/stage-job-runner.ts`、`tests/unit/stage-job-runner.test.ts`
  - Steps: 写单测：各优先级场景、最小 5000ms、请求级最高 → 修改 `createStageJobRunner` deps 增加 `stageTimeoutMs?`、修改 `resolveTimeoutMs` 优先级链 → 运行单测
  - Verify: 单测全通过

- [x] 2.4 新增 `VIDEO_QUALITY_UNAVAILABLE` 错误码到 `download-contracts.ts`
  - Files: `src/shared/download-contracts.ts`、`tests/unit/download-contracts.test.ts`
  - Steps: 写单测：错误码存在、message 正确、retryAction 含降级提示 → 在 `DOWNLOAD_ERROR_TABLE` 新增条目 → 运行单测
  - Verify: 单测全通过

- [x] 2.5 素材下载链路判断源画质失败并抛出 `VIDEO_QUALITY_UNAVAILABLE`
  - Files: `src/external/bili-material-client.ts`、`tests/unit/bili-material-client.test.ts`
  - Steps: 写单测：bili23 输出含源画质不可用特征→抛出错误码 → 修改下载逻辑判断并抛出 → 运行单测
  - Verify: 单测全通过

---

## CP3: UI State & Main Process Wiring（检查点 3：UI 状态持久化与主进程串联）

- [x] 3.1 `index.ts` 注入 Settings 到下载链路与 JobRunner
  - Files: `src/main/index.ts`、`tests/integration/settings-wiring.test.ts`（新增）
  - Steps: 写集成测：启动加载 settings、传给 runJob（stageTimeoutMs）、传给 bili23-client（videoQualityId/bili23Command）、传给 bili-material-client（proxy/customUserAgent/ffmpegPath） → 修改 `startApplicationShell` 逻辑 → 运行集成测
  - Verify: 集成测通过；`npm run typecheck` 通过

- [x] 3.2 `index.ts` 窗口创建读 `windowBounds` 校验显示器、关闭/移动/缩放防抖写入、启动恢复 `sidebarCollapsed`
  - Files: `src/main/index.ts`、`tests/unit/window-bounds.test.ts`（新增）
  - Steps: 写单测：bounds 在工作区内→使用、bounds 越界→丢弃用默认、无显示器→用默认、关闭/移动/缩放防抖 300ms 写入、启动恢复 collapsed → 实现校验函数与事件监听 → 运行单测
  - Verify: 单测全通过（含越界容错、防抖、启动恢复）

- [x] 3.3 `app.ts` 窗口事件防抖写入 `windowBounds`，折叠侧栏即时写入 `sidebarCollapsed`，受 `persistUiState` 控制
  - Files: `src/renderer/app.ts`、`tests/unit/renderer-app.test.ts`
  - Steps: 写单测：resize/move 防抖 300ms 调用 `updateSettings({windowBounds})`、侧栏折叠即时调用 `updateSettings({sidebarCollapsed})`、`persistUiState=false` 时不写入 → 实现事件监听与写入逻辑 → 运行单测
  - Verify: 单测全通过（连续触发 resize/move 5 次仅最后一次 300ms 后写入；persistUiState=false 不写入）

---

## CP4: Settings Panel（检查点 4：设置面板全流程）

- [x] 4.1 重构 `settings-panel.ts` 为完整三分页面板（常规/进阶/界面），含表单绑定、即时保存、默认值灰字提示
  - Files: `src/renderer/settings-panel.ts`、`tests/unit/renderer-settings-panel.test.ts`
  - Steps: 写单测：三分页渲染、字段绑定 `updateSettings`、显示当前值/默认值灰字提示 → 重构渲染逻辑 → 运行单测
  - Verify: 单测全通过

- [x] 4.2 常规页：视频质量下拉（含源画质）、默认字幕语言下拉、自动删除视频开关（调用 `setAutoDeleteVideo`）、源画质灰字提示、质量修改引导灰字
  - Files: `src/renderer/settings-panel.ts`、`tests/unit/renderer-settings-panel.test.ts`
  - Steps: 写单测：下拉选项正确、开关切换调用 `api.setAutoDeleteVideo(bool)`、灰字提示渲染（源画质「需大会员」、质量修改「修改后需在环境检查页点击『重新检查环境』生效」） → 实现常规页表单 → 运行单测
  - Verify: 单测全通过

- [x] 4.3 进阶页：代理输入框（URL 格式校验）、ffmpeg 路径、bili23 命令、阶段超时（数字 ≥5000）、UA 输入框、代理/UA 灰字限制提示
  - Files: `src/renderer/settings-panel.ts`、`tests/unit/renderer-settings-panel.test.ts`
  - Steps: 写单测：各字段校验、超时最小值、灰字提示渲染（代理/UA 下方「仅对素材下载生效，其余请求直连」） → 实现进阶页表单 → 运行单测
  - Verify: 单测全通过

- [x] 4.4 界面页：侧栏折叠记忆开关、窗口状态记忆开关、总开关 `persistUiState` 控制子项启用态
  - Files: `src/renderer/settings-panel.ts`、`tests/unit/renderer-settings-panel.test.ts`
  - Steps: 写单测：总开关关闭时子项禁用、开关切换调用 `updateSettings`、关闭总开关时 app.ts 不再读写 bounds/collapsed → 实现界面页表单 → 运行单测
  - Verify: 单测全通过

- [x] 4.5 分页「重置本页为默认」：仅重置当前分页字段，调用 updateSettings，面板刷新
  - Files: `src/renderer/settings-panel.ts`、`tests/unit/renderer-settings-panel.test.ts`
  - Steps: 写单测：点击重置本页→该分页字段恢复默认值→其他分页不变→持久化 → 实现重置逻辑 → 运行单测
  - Verify: 单测全通过

- [x] 4.6 底部「全部重置为默认」：二次确认弹窗，确认后全量重置，调用 updateSettings
  - Files: `src/renderer/settings-panel.ts`、`tests/unit/renderer-settings-panel.test.ts`
  - Steps: 写单测：点击全部重置→二次确认弹窗→取消不重置→确认全字段恢复默认→持久化 → 实现确认弹窗与全量重置 → 运行单测
  - Verify: 单测全通过

- [x] 4.7 `app.ts` Nav 栏加入设置图标，点击打开设置面板
  - Files: `src/renderer/app.ts`、`tests/unit/renderer-app.test.ts`
  - Steps: 写单测：Nav 栏有设置按钮、点击打开面板 → 修改 `renderApplication` 与 `navActions` → 运行单测
  - Verify: 单测全通过

- [x] 4.8 `task-panel.ts` 字幕语言选择器初值来源变更：任务字段为空时用全局默认
  - Files: `src/renderer/task-panel.ts`、`tests/unit/renderer-task-panel.test.ts`
  - Steps: 写单测：任务无 `subtitlePreferredLanguage` 时选择器显示全局默认、任务有值时显示任务值、改任务值不影响全局 → 修改选择器初值逻辑 → 运行单测
  - Verify: 单测全通过

---

## 集成验收测试（按功能拆分文件）

- [x] 5.1 首次运行流程：选目录→打开设置→改常规页视频质量为 720P→触发环境检查→校验 bili23 config.json 内 `video_quality_id=74`→下载成功
  - Files: `tests/integration/settings-flow-first-run.test.ts`（新增）
  - Steps: 运行集成测，覆盖 AC#1,3,13,16
  - Verify: 集成测通过

- [x] 5.2 代理/UA 隔离验证：设置代理→素材下载抓包验证走代理、UA 头正确；元数据请求直连
  - Files: `tests/integration/settings-flow-download.test.ts`（新增）
  - Steps: 运行集成测，覆盖 AC#6,10,16
  - Verify: 集成测通过

- [x] 5.3 工具路径验证：设置 ffmpeg/bili23 路径→触发对应阶段→校验进程 argv 为指定路径
  - Files: `tests/integration/settings-flow-download.test.ts`
  - Steps: 运行集成测，覆盖 AC#7,8,16
  - Verify: 集成测通过

- [x] 5.4 阶段超时验证：设置阶段超时 10000ms→触发长耗时阶段→校验 `WORKER_TIMEOUT` 上报
  - Files: `tests/integration/settings-flow-download.test.ts`
  - Steps: 运行集成测，覆盖 AC#9,16
  - Verify: 集成测通过

- [x] 5.5 UI 状态持久化：折叠侧栏/调整窗口→重启→状态恢复；模拟越界 bounds→启动→回退默认
  - Files: `tests/integration/settings-flow-ui-state.test.ts`（新增）
  - Steps: 运行集成测，覆盖 AC#11,12,16
  - Verify: 集成测通过

- [x] 5.6 默认字幕语言继承：设置默认字幕语言→新建任务→校验 task.json `subtitlePreferredLanguage` 初值；任务详情改语言不影响全局
  - Files: `tests/integration/settings-flow-download.test.ts`
  - Steps: 运行集成测，覆盖 AC#4,16
  - Verify: 集成测通过

- [x] 5.7 重置功能验证：设置面板各分页重置/全量重置→校验 settings.json 字段恢复默认值
  - Files: `tests/integration/settings-flow-reset.test.ts`（新增）
  - Steps: 运行集成测，覆盖 AC#13,16
  - Verify: 集成测通过

- [x] 5.8 旧配置升级：模拟旧 `settings.json`（仅 4 字段）→启动→校验 normalizeSettings 补全 10 新字段默认值
  - Files: `tests/integration/settings-store.test.ts`
  - Steps: 运行集成测，覆盖 AC#15,16
  - Verify: 集成测通过

---

## 依赖关系图

```
1.1 → 1.2 → 1.3 → 1.4 → 1.5 → 1.6 → 1.7
                                    │
                    ┌───────────────┼───────────────┐
                    ▼               ▼               ▼
              2.1 / 2.2 / 2.3   2.4 / 2.5      (无依赖并行)
                    │               │
                    ▼               ▼
                3.1 (需 2.1/2.2/2.3/2.4/1.6/1.7)   3.3 (需 1.6/1.7)
                    │
                    ▼
              4.1 (需 1.6/1.7) → 4.2/4.3/4.4/4.5/4.6 → 4.7/4.8
                    │
                    ▼
              5.1~5.8 并行（需 CP1/CP2/CP3/CP4 全部通过）
```

**Checkpoints:**
- **CP1 通过**：1.1~1.7 全部完成，单测全绿，`settings:update` IPC 通，**所有默认值单测覆盖**
- **CP2 通过**：2.1~2.5 全部完成，下载链路单测全绿，**错误码、其余 client 无污染、带参数命令单测覆盖**
- **CP3 通过**：3.1~3.3 全部完成，主进程串联集成测绿、窗口越界容错单测绿、渲染进程防抖单测绿
- **CP4 通过**：4.1~4.8 全部完成，设置面板单测全绿，**灰字提示、自动删除开关调用专用 IPC、总开关控制子项、重置功能全覆盖**
- **CP5 通过**：5.1~5.8 集成验收测全绿，覆盖所有 16 条 AC