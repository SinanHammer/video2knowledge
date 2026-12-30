# 任务拆解评审问题表 - settings-enhancement

| 类型 | 任务ID | 问题 | 建议修正 |
|------|--------|------|----------|
| 覆盖缺失 | AC#5 | 自动删除视频开关即时生效（AC#5）无专门验证任务。3.2仅提"自动删除视频开关"，现有IPC为`settings:setAutoDeleteVideo`，未验证面板开关调用即时保存。 | 在3.2 Steps/Verify明确：开关切换调用`updateSettings({autoDeleteVideo: true})`，单测验证即时持久化；或新增子任务验证此开关。 |
| 覆盖缺失 | AC#8 / 2.1 | bili23 命令（`bili23Command`）支持未在任务覆盖。2.1仅处理`videoQualityId`，未含`bili23Command`参数透传、登录/环境检查阶段`shell: true`执行带参数命令。 | 2.1 Steps/Files扩展：`Bili23ClientOptions`新增`bili23Command?`，`probeEnvironment`与登录调用处使用该命令；单测覆盖带参数命令（如`bili23 --no-color`）。 |
| 覆盖缺失 | video-quality-config | "Quality change requires re-probe"场景无单测：用户修改质量后触发环境检查，bili23 config应更新为新值。 | 2.1或新增单测：修改Settings→再次调用`probeEnvironment`→校验config.json更新。 |
| 覆盖缺失 | proxy-config / custom-user-agent | "Other bili-* clients unaffected"仅4.2集成测提到"元数据请求直连"，无单测验证其余5个client（metadata/link/wbi/login）不受代理/UA影响。 | 在2.2/2.7单测中Mock其余client构造函数，验证未接收proxy/UA参数；或新增回归单测。 |
| 覆盖缺失 | settings-management | "Invalid partial rejected"场景：1.3 Verify提"类型校验拒绝"但Steps未写该测试用例。 | 1.2/1.3 Steps补充：写单测`updateSettings({taskRootPath: 123})`期望返回`INVALID_SETTING_VALUE`且文件不变。 |
| 覆盖缺失 | ui-state-persistence | "Debounced write on resize/move"：2.8 Steps写"防抖300ms写入"但Verify未明确验证防抖行为（仅写"单测全通过"）。 | 2.8 Verify细化：单测验证连续触发resize/move 5次，仅最后一次300ms后写入；`persistUiState=false`时不写入。 |
| 覆盖缺失 | 1.5 | IPC `settings:update` handler的集成测文件放在`tests/integration/settings-store.test.ts`，但CP1阶段定位为单测阶段，集成测应在CP2/CP3。 | 1.5 Files改为单测文件（如`tests/unit/ipc-settings.test.ts`），或将Verify改为单测验证handler注册与调用链路。 |
| 三问不通过 | 2.4 | 做太多事：同时包含"注入Settings到下载链路/JobRunner"与"窗口生命周期绑定bounds/collapsed"两个独立关注点。Verify仅"集成测通过"不具体。 | 拆分为两任务：2.4a《index.ts注入Settings到下载链路与JobRunner》（依赖2.1/2.2/2.3），2.4b《index.ts窗口创建/关闭绑定bounds、启动恢复collapsed》（依赖1.6/1.7、2.5）。 |
| 三问不通过 | 2.8 | 与2.4b职责重叠：2.4已含"关闭写bounds、启动恢复collapsed"，2.8又做"窗口事件防抖写入bounds、折叠即时写入collapsed"。不只证明自己。 | 合并至2.4b，或2.8改为纯渲染进程`app.ts`的`resize/move`防抖监听（写入通过Preload IPC），主进程窗口生命周期在2.4b。 |
| 三问不通过 | 3.7 | 与2.8/2.4b重叠：3.7含"启动恢复sidebarCollapsed"，但2.8/2.4b已处理启动恢复。不只证明自己。 | 3.7仅保留"Nav栏加入设置图标、点击打开面板"，启动恢复collapsed移至2.4b或2.8。 |
| 三问不通过 | 1.5 | IPC handler仅转调`settingsStore.updateSettings`，核心逻辑在1.3已测。1.5集成测与1.3单测重叠，不只证明自己。 | 1.5改为单测：验证`registerLocalIpc`注册了`settings:update`、复用`trusted`校验、参数透传给store。集成测下沉到4.x。 |
| 依赖问题 | CP2内部 | 依赖链`2.1←2.2←2.3←2.4←2.5←2.6←2.7←2.8`强制串行，实际：2.1/2.2/2.3/2.5/2.6可并行；仅2.4依赖2.1/2.2/2.3/2.5，2.7依赖2.2/2.6，2.8依赖1.6/1.7。 | 重写依赖图：<br>```<br>1.1→1.2→1.3→1.4→1.5→1.6→1.7<br>  ↓          ↓<br>2.1  2.2  2.3  2.5  2.6  (并行，仅依赖1.1-1.4)<br>  ↓    ↓    ↓    ↓<br>2.4  (依赖2.1/2.2/2.3/2.5/1.6/1.7)<br>  ↓    ↓<br>2.7  (依赖2.2/2.6)    2.8 (依赖1.6/1.7)<br>  ↓<br>3.1→3.2→3.3→3.4→3.5→3.6→3.7→3.8 (依赖1.6/1.7/2.4b/2.8)<br>  ↓<br>4.1~4.8 (依赖CP1/CP2/CP3完成)<br>``` |
| 依赖问题 | 跨CP | 2.8→3.1箭头错误：settings-panel(3.1)依赖Preload/SettingsApi(1.6/1.7)，不依赖app.ts窗口事件(2.8)。 | 移除2.8→3.1依赖；3.1依赖1.6/1.7即可。 |
| 依赖问题 | 跨CP | 3.7依赖2.8（通过链式传递）：3.7恢复collapsed读settings，2.8写collapsed，实现独立，只需CP1完成即可并行。 | 3.7依赖改为1.6/1.7（Preload/SettingsApi）+ CP1完成；与2.8无强序。 |
| 依赖问题 | Checkpoints | CP2定义含2.1~2.8，但2.8实为渲染进程任务，与CP3渲染任务同层。建议CP2仅含主进程/下载链路任务(2.1-2.7)，CP3含所有渲染任务(2.8, 3.1-3.8)。 | 调整CP划分：CP2=Schema/Storage+Download Link(1.1-1.7, 2.1-2.7)；CP3=UI State Persistence+Settings Panel(2.8, 3.1-3.8)；CP4=Integration(4.1-4.8)。 |
| 格式问题 | 2.4 | Steps含5个子项(加载settings、传给runJob、传给bili23-client、传给bili-material-client、窗口创建读bounds校验、关闭写bounds、启动恢复collapsed)，Verify仅"集成测通过"。 | 拆分任务后，每任务Verify具体化：如2.4a Verify"集成测：启动→runJob接收stageTimeoutMs→bili23-client接收videoQualityId→bili-material-client接收proxy/UA/ffmpegPath"。 |
| 格式问题 | 2.8 | Steps"实现事件监听与写入逻辑"含实现细节；Verify未验证防抖。 | Steps改为行为描述："监听窗口resize/move防抖300ms调用updateSettings({windowBounds})、监听侧栏折叠即时调用updateSettings({sidebarCollapsed})"。Verify细化防抖验证。 |
| 格式问题 | 3.1 | Steps"复用现有addButton模式"属实现细节非步骤。 | 移除实现细节，保留"三分页渲染、字段绑定updateSettings、显示当前值/默认值灰字提示"。 |
| 格式问题 | 3.5/3.6 | "分页字段映射表""确认弹窗"属实现细节。 | Steps改为行为："点击重置本页→该分页字段恢复默认值→其他分页不变→持久化"；"点击全部重置→二次确认弹窗→确认后全字段恢复默认→持久化"。 |
| 格式问题 | 1.7 | Verify"单测通过；npm run typecheck通过" - SettingsApi仅接口扩展，typecheck通过即可，单测可省或改为"接口编译通过"。 | Verify简化："npm run typecheck通过；SettingsApi接口含updateSettings方法签名正确"。 |
| 格式问题 | 4.1-4.8 | 所有集成测共用`tests/integration/settings-flow.test.ts`，单文件过大难维护。 | 按功能拆分：`settings-flow-first-run.test.ts`、`settings-flow-download.test.ts`、`settings-flow-ui-state.test.ts`、`settings-flow-reset.test.ts`、`settings-flow-upgrade.test.ts`。 |
| 其他 | 2.6 | `download-contracts.ts`文件是否存在未确认；若不存在需新建。 | 确认文件存在性；若无则Steps改为"新建download-contracts.ts并添加DOWNLOAD_ERROR_TABLE"。 |
| 其他 | 3.2 | "自动删除视频开关"现有IPC为`settings:setAutoDeleteVideo`，面板应调用此专用IPC而非通用`updateSettings`（避免误改其他字段）。 | 3.2 Steps明确：开关调用`api.setAutoDeleteVideo(bool)`（Preload需暴露），而非`updateSettings`。1.5/1.6保留`setAutoDeleteVideo`兼容。 |
| 其他 | 1.4 | `saveTaskRoot`首次创建settings时补全新字段默认值，但design.md要求"展开existing后显式补全"，需确保不覆盖用户已有旧字段。 | 1.2/1.4单测补充：传入含旧4字段的partial settings，验证normalize后保留旧值且新字段补默认。 |
| 其他 | 3.3 | 进阶页代理/UA灰字提示"仅对素材下载生效"，但design.md Risks建议"进阶页代理/UA字段下方标注"，3.3 Verify未含灰字提示渲染验证。 | 3.3 Verify补充：单测验证代理输入框下方渲染灰字"仅对素材下载生效，其余请求直连"，UA输入框同理。 |
| 其他 | 3.4 | 界面页总开关`persistUiState`控制子项启用态，但未验证关闭总开关时：①子项禁用②不再读写bounds/collapsed。 | 3.4 Verify补充：单测验证`persistUiState=false`时，侧栏折叠/窗口大小开关禁用，且app.ts不读写对应settings字段。 |