---
modules: [main, worker, external, renderer, preload, shared]
tags: [bili23, child-process, utilityprocess, windows-shell, gbk, artifact-diff, sha256, attempt, rpc-race, diagnostics]
problem_type: 架构
---

# 经验记录：bili23-link-download

## 现象

1. 真机 `bili23 3.0.0` 是 `C:\Users\ThinkPad\.workbuddy\binaries\python\versions\3.14.3\Scripts\bili23.exe`，直接 `spawn('bili23', args, {windowsHide:true})` 在 Windows 上返回 EINVAL 或找不到命令；加 `shell:true` 后 `--version` 退出 0，但命令不存在时不再是 `spawn ENOENT`，而是 `cmd.exe` 返回非零，`BILI23_NOT_FOUND` 测试由 19/20 变为失败。
2. 真机控制台输出 GBK 且成功命令 stderr 也有 orjson 回退警告；`parse --json` 因本地 config 缺 WBI key 退出 4，stderr 是含本机绝对路径的 Python traceback。
3. 阶段 5 独立审查发现 3 个 CRITICAL：
   - `createLocalTask` 在自动链启动后返回共享 `TaskRecord` 引用，IPC `toTaskSummary` 可能读到已变 `running` 的 `currentStage`；命中已有任务（`created:false`）也会重启自动链；renderer 还用旧摘要覆盖刷新后的列表。
   - `verifyArtifacts` 顶层 `readdir` 漏掉子目录产物；CLI 非零退出时 worker 仍把未校验文件作为 `verified.files` 登记为 `partial`；`ARTIFACT_UNREADABLE` 返回已哈希条目。
   - `runJob` 把 `message` 强转为 `Bili23WorkerEvent`、`exit` 可能早于排队的 `message`、worker 未监听 `parentPort` 的 `close` 以 `kill()` 子进程。
4. 另外发现：`nextAttemptNumber` 只看 `task.json.artifacts`，worker 崩溃后可能复用磁盘 `attempt-001`；`markRunning`→`scheduleChain` 的单飞检查非原子；`promoteArtifacts` 的 `superseded` 不区分 attempt；`sanitizeDiagnostic` 未过滤本机路径。

## 根因

1. Windows 上无 shell 的 `spawn` 无法直接执行 `.exe`/`.bat`/`.cmd` 解析结果；`shell:true` 把 spawn 交给 `cmd.exe`，错误形态从 `ENOENT` 变成 shell 的非零退出。含 `&`、`?`、`=` 的 URL 不经引用会被 cmd 拆参。
2. Node 22.23.3 带全量 ICU，`TextDecoder('gbk')` 可用；但把解码异常留在 `decodeOutput()` 外会让 `run()` promise 永远不兑现、阶段卡在 `running`。
3. 编排与 IPC 共享可变 `TaskRecord` 对象，创建返回值与后台自动链没有快照隔离；单飞标志 `busy` 在 `scheduleChain` 的第一个 `await` 之后才置位，存在并发窗口。
4. 产物清单以前由“事件里携带的 partial 文件”驱动，绕过了“只有校验成功才登记”的约束；递归子目录未被纳入差集。

## 失败的尝试

- 全平台一律 `spawn(command, args, {shell:true, windowsVerbatimArguments:true})`：破坏 `bili23-client` 的 Windows ENOENT→`BILI23_NOT_FOUND` 契约，也影响 fake CLI 的 `process.execPath` 注入；改为仅在 `win32 && command === 'bili23'` 时启用 shell。
- 仅把 `shell:true` 传给 `spawn(command, args)`：含 `?`/`&` 的 URL 在 cmd 下有拆参风险；改为手工逐参安全引用后把整条命令行作为 `spawn(line, [], {shell:true, windowsVerbatimArguments:true})` 启动，并用真机 `parse` 命令验证 cmdline 完整。
- 直接对 `decodeOutput()` 的异常不处理：若运行环境缺少 GBK 解码器，阶段会停在 `running`；改为在 `finish` 内捕获并映射 `BILI23_OTHER`。

## 有效的方案

1. `Bili23Client.run()`：Windows `bili23` 走安全引用的 shell 命令行（`quoteWindowsArg` 对空白及 `&|<>^%!"` 加双引号并转义内嵌引号），其余命令（含 fake CLI 的 `process.execPath`）直接 `spawn`；`activeChild` + `killChild()` 供 worker 在 `parentPort` `close` 时尽力终止子进程；`decodeOutput` UTF-8 严格失败回退 GBK，解码异常映射 `BILI23_OTHER`。
2. `snapshotAttemptDir`/`verifyArtifacts` 改为递归扫描并以 `/` 相对路径作 `fileName`；`ARTIFACT_UNREADABLE` 返回 `files: []`；worker 在 `!downloaded.ok` 时事件 `artifacts=[]`，仅 `verified.ok` 的 `files` 进入 `current` 清单。
3. `createLocalTask` 与 `retryStage` 返回创建时刻 `structuredClone(result.task)` 快照；`scheduleChain` 改为 `async` 并在首次 `await` 前同步置 `busy`；renderer 创建成功后清空输入框、刷新当前详情，重试按钮增加 `predecessorsSucceeded` 守卫、`running` 阶段显示 `startedAt`、`loadDetail` 失败时 `stopPolling()`。
4. `runJob` 校验 `Bili23WorkerEvent` 形状（`kind`/`jobId`/`ok`/`outcome` 或 `error`+`artifacts`），`exit(0)` 早于 `message` 时留 50ms 宽限；`stage-worker` 的 `finished` 门闩防止 `close` 与正常完成后重复派工/派事件。
5. `nextAttemptNumber` 结合磁盘 `source/attempt-*` 最大号与 `task.json.artifacts`；`promoteArtifacts` 优先仅作废当前 attempt 前缀下的 `current`，再作废同类型遗留 `current`；`sanitizeDiagnostic` 过滤含 `cookie|credential`、盘符路径或 UNC 路径的行，控制字符剥离后取最后一行并截 200 字符。

## 验证证据

- `npm test` 17 文件 211/211（基线 134 全过，本变更新增 77）：新增递归差集、`killChild`、端口关闭、短链 `p` 校验、无字幕/parse 失败、磁盘 attempt 递增、仅 cookie 行诊断→null、本机路径过滤等用例。
- `npm run lint`、`npm run typecheck`、`npm run make` 退出 0；后台 `npm start` 运行期 electron 进程 7、终止后 0；`check-commit-msg.sh --range f25f6c2..HEAD` 与 `manifest.mjs verify`（13 个受管文件 `ok`）退出 0。
- 真机 `bili23 3.0.0`：`bili23 --version` 经安全引用 shell 命令行退出 0 且输出 `bili23 3.0.0`；`parse` 命令含 `?p=2&spm=abc` 时 cmdline 完整保留；Node 22.23.3 `TextDecoder('gbk')` 实测可解码“网络错误：连接超时”。
- 阶段 5 规格一致性 0 CRITICAL/6 WARNING/3 SUGGESTION 与独立代码审查 3 CRITICAL/8 WARNING/3 SUGGESTION 逐条核实并修复，结论记入 `verification.md`。
- 真实 GUI 与真实下载链路（CP3 人工验收 7 项）因本地 `bili23` config 缺 WBI key 未由 Agent 执行；设计 D8 的短链 `p` 与 episode `bvid` 事实仍待用户复核。

## 预防

- Windows 上调用外部 CLI 时，先真机确认 `spawn` 形态（直接启动 vs shell 命令行）、参数引用和缺失命令的错误形态；测试不要只覆盖一种平台。
- 外部命令输出解码统一走“UTF-8 严格失败→GBK 回退”，并把解码异常纳入公共 `finish`/错误码路径，避免 promise 悬空使阶段卡在 `running`。
- 后台自动链与同步返回值之间必须传快照；单飞标志要在任何 `await` 之前同步置位，避免竞态窗口。
- 子进程生命周期由拥有 `ChildProcess` 的适配层提供 `killChild()`，worker 在 `parentPort` 关闭时调用；`runJob` 对跨进程消息做结构校验并处理 `exit`/`message` 乱序。
- 产物登记只认“调用前后递归差集 + 逐项可读与哈希成功”的结果；非零退出不登记 `partial` 候选清单，避免把未校验文件写入 `task.json`。
- 诊断行在落盘/展示前过滤凭据关键字与本机路径（盘符、UNC），且外部 CLI 的 stderr 永不作为成功依据。
