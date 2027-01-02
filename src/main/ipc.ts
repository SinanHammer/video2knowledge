import fs from 'node:fs/promises';
import path from 'node:path';
import type { SettingsStore } from '../pipeline/settings-store.js';
import type { AppSettings } from '../shared/settings-schema.js';
import type { TaskStore } from '../pipeline/task-store.js';
import { RootUnavailableError } from '../pipeline/task-store.js';
import type { TaskOrchestration } from './task-orchestration.js';
import type { BrowserWorkspace } from './browser-workspace.js';
import type { createBili23LoginRunner } from './bili23-login-runner.js';
import { loadPackagePrompt } from './package-prompt.js';
import { TASK_STAGE_NAMES, toTaskSummary } from '../shared/task-schema.js';
import { isValidTaskId } from '../shared/task-id.js';
import { getDownloadError } from '../shared/download-contracts.js';
import {
  getEvidenceError,
  isSubtitleLanguage,
  type SubtitleLanguage,
} from '../shared/evidence-contracts.js';
import {
  getResultError,
  MAX_RESULT_BYTES,
} from '../shared/result-contracts.js';

interface IpcEvent {
  senderFrame: { origin: string } | null;
}

type IpcListener = (event: IpcEvent, ...args: unknown[]) => Promise<unknown>;

interface IpcMainLike {
  handle(channel: string, listener: IpcListener): void;
}

export interface DirectorySelection {
  canceled: boolean;
  filePaths: string[];
}

export interface IpcDependencies {
  ipcMain: IpcMainLike;
  settingsStore: SettingsStore;
  taskStore: TaskStore;
  taskOrchestration: TaskOrchestration;
  browserWorkspace?: BrowserWorkspace;
  biliLoginRunner?: ReturnType<typeof createBili23LoginRunner>;
  funAsrSetup?: {
    start(): Promise<unknown>;
    cancel(jobId: string): unknown;
  };
  chooseDirectory: () => Promise<DirectorySelection>;
  allowedOrigins: string[];
  clipboard?: { writeText(text: string): void };
}

const MAX_CLIPBOARD_BYTES = 1_000_000;
const BVID_PATTERN = /^BV[0-9A-Za-z]+$/;
const INVALID_BATCH_BVID_MESSAGE = '输入不是有效的 BV 号或视频 URL。';
const INVALID_BATCH_EPISODE_MESSAGE =
  '分 P 序号必须是大于 0 的整数且不能重复。';

function isTrusted(event: IpcEvent, allowedOrigins: string[]): boolean {
  return (
    event.senderFrame !== null &&
    allowedOrigins.includes(event.senderFrame.origin)
  );
}

function onlyLocal<T extends unknown[]>(
  event: IpcEvent,
  allowedOrigins: string[],
  handler: (...args: T) => Promise<unknown>,
  ...args: T
): Promise<unknown> {
  if (!isTrusted(event, allowedOrigins)) {
    return Promise.resolve({ ok: false, code: 'UNTRUSTED_SENDER' });
  }
  return handler(...args);
}

function settingsErrorCode(status: string): string {
  switch (status) {
    case 'missing':
      return 'SETTINGS_MISSING';
    case 'corrupt':
      return 'SETTINGS_CORRUPT';
    case 'future-version':
      return 'SETTINGS_TOO_NEW';
    case 'root-unavailable':
      return 'ROOT_UNAVAILABLE';
    default:
      return 'SETTINGS_UNAVAILABLE';
  }
}

export function registerLocalIpc(dependencies: IpcDependencies): void {
  const trusted = <T extends unknown[]>(
    event: IpcEvent,
    handler: (...args: T) => Promise<unknown>,
    ...args: T
  ) => onlyLocal(event, dependencies.allowedOrigins, handler, ...args);
  const browser = dependencies.browserWorkspace;
  const login = dependencies.biliLoginRunner;
  const loginUnavailable = async () => ({
    ok: false,
    code: 'BILI_LOGIN_UNAVAILABLE',
    message: 'B 站登录不可用。',
  });
  const unavailable = async () => ({
    ok: false,
    code: 'BROWSER_UNAVAILABLE',
    message: '浏览器工作区不可用。',
  });

  // task-recovery D7: every task/result channel maps a missing or unreadable
  // task root to the single shared ROOT_UNAVAILABLE result (same text as
  // getDownloadError('ROOT_UNAVAILABLE')), never an empty task list.
  const rootUnavailable = () => {
    const info = getDownloadError('ROOT_UNAVAILABLE')!;
    return {
      ok: false as const,
      code: info.code,
      message: info.message,
    };
  };
  const withRootGuard = async <T>(
    handler: () => Promise<T>,
  ): Promise<T | ReturnType<typeof rootUnavailable>> => {
    try {
      return await handler();
    } catch (error) {
      if (
        error instanceof RootUnavailableError ||
        (error as { code?: string } | null)?.code === 'ROOT_UNAVAILABLE'
      ) {
        return rootUnavailable();
      }
      throw error;
    }
  };

  dependencies.ipcMain.handle('settings:get', (event) =>
    trusted(event, () => dependencies.settingsStore.load()),
  );

  dependencies.ipcMain.handle('settings:chooseTaskRoot', (event) =>
    trusted(event, async () => {
      const selection = await dependencies.chooseDirectory();
      if (selection.canceled || selection.filePaths.length === 0) {
        return { ok: false, code: 'SELECTION_CANCELED' };
      }

      return dependencies.settingsStore.saveTaskRoot(
        selection.filePaths[0] ?? '',
      );
    }),
  );

  dependencies.ipcMain.handle('settings:repairCorrupt', (event) =>
    trusted(event, () => dependencies.settingsStore.repairCorruptSettings()),
  );

  dependencies.ipcMain.handle('settings:archiveFutureVersion', (event) =>
    trusted(event, () => dependencies.settingsStore.archiveFutureVersion()),
  );

  dependencies.ipcMain.handle(
    'settings:setAutoDeleteVideo',
    (event, enabled: unknown) =>
      trusted(event, async () => {
        if (typeof enabled !== 'boolean') {
          return {
            ok: false,
            code: 'INVALID_SETTING_VALUE',
            message: '自动删除视频开关取值无效。',
          };
        }
        return dependencies.settingsStore.setAutoDeleteVideo(enabled);
      }),
  );

  dependencies.ipcMain.handle(
    'settings:setAutoDeleteSettings',
    (event, partial: unknown) =>
      trusted(event, async () => {
        if (!partial || typeof partial !== 'object') {
          return {
            ok: false,
            code: 'INVALID_SETTING_VALUE',
            message: '自动删除设置参数必须是对象。',
          };
        }
        const record = partial as Record<string, unknown>;
        const allowedKeys = [
          'autoDeleteVideo',
          'autoDeleteSubtitles',
          'autoDeletePackage',
          'autoDeleteFinalNote',
        ];
        for (const key of Object.keys(record)) {
          if (!allowedKeys.includes(key)) {
            return {
              ok: false,
              code: 'INVALID_SETTING_VALUE',
              message: `不支持的自动删除字段: ${key}`,
            };
          }
          if (typeof record[key] !== 'boolean') {
            return {
              ok: false,
              code: 'INVALID_SETTING_VALUE',
              message: '自动删除设置取值无效。',
            };
          }
        }
        return dependencies.settingsStore.setAutoDeleteSettings(
          record as Partial<{
            autoDeleteVideo: boolean;
            autoDeleteSubtitles: boolean;
            autoDeletePackage: boolean;
            autoDeleteFinalNote: boolean;
          }>,
        );
      }),
  );

  dependencies.ipcMain.handle('settings:update', (event, partial: unknown) =>
    trusted(event, async () => {
      if (!partial || typeof partial !== 'object') {
        return {
          ok: false,
          code: 'INVALID_SETTING_VALUE',
          message: '更新参数必须是对象。',
        };
      }
      return dependencies.settingsStore.updateSettings(
        partial as Partial<AppSettings>,
      );
    }),
  );

  dependencies.ipcMain.handle('tasks:create', (event, source: unknown) =>
    trusted(event, () =>
      withRootGuard(async () => {
        if (typeof source !== 'string') {
          return { ok: false, code: 'INVALID_SOURCE' };
        }
        const load = await dependencies.settingsStore.load();
        if (!load.ok) {
          if (load.status === 'root-unavailable') {
            return rootUnavailable();
          }
          return { ok: false, code: settingsErrorCode(load.status) };
        }

        const result =
          await dependencies.taskOrchestration.createLocalTask(source);
        if (result.ok) {
          if ('selection' in result) {
            return result;
          }
          return { ...result, task: toTaskSummary(result.task) };
        }
        if (result.code === 'ROOT_UNAVAILABLE') {
          return rootUnavailable();
        }
        if (result.code === 'TASK_DIRECTORY_FAILED') {
          return rootUnavailable();
        }
        return result;
      }),
    ),
  );

  dependencies.ipcMain.handle(
    'tasks:createPart',
    (event, source: unknown, episodeNumber: unknown) =>
      trusted(
        event,
        (rawSource, rawEpisode) =>
          withRootGuard(async () => {
            if (typeof rawSource !== 'string') {
              return { ok: false, code: 'INVALID_SOURCE' };
            }
            if (
              typeof rawEpisode !== 'number' ||
              !Number.isSafeInteger(rawEpisode) ||
              rawEpisode < 1
            ) {
              return {
                ok: false,
                code: 'INVALID_EPISODE',
                message: '分 P 序号必须是大于 0 的整数。',
              };
            }
            const load = await dependencies.settingsStore.load();
            if (!load.ok) {
              if (load.status === 'root-unavailable') {
                return rootUnavailable();
              }
              return { ok: false, code: settingsErrorCode(load.status) };
            }

            const result =
              await dependencies.taskOrchestration.createLocalTaskPart(
                rawSource,
                rawEpisode,
              );
            if (result.ok) {
              return { ...result, task: toTaskSummary(result.task) };
            }
            if (
              result.code === 'ROOT_UNAVAILABLE' ||
              result.code === 'TASK_DIRECTORY_FAILED'
            ) {
              return rootUnavailable();
            }
            return result;
          }),
        source,
        episodeNumber,
      ),
  );

  dependencies.ipcMain.handle(
    'tasks:createParts',
    (event, bvid: unknown, episodeNumbers: unknown) =>
      trusted(
        event,
        (rawBvid, rawEpisodes) =>
          withRootGuard(async () => {
            if (typeof rawBvid !== 'string' || !BVID_PATTERN.test(rawBvid)) {
              return {
                ok: false,
                code: 'INVALID_BVID',
                message: INVALID_BATCH_BVID_MESSAGE,
              };
            }
            if (
              !Array.isArray(rawEpisodes) ||
              rawEpisodes.length === 0 ||
              rawEpisodes.some(
                (episode) =>
                  typeof episode !== 'number' ||
                  !Number.isSafeInteger(episode) ||
                  episode < 1,
              ) ||
              new Set(rawEpisodes).size !== rawEpisodes.length
            ) {
              return {
                ok: false,
                code: 'INVALID_EPISODE',
                message: INVALID_BATCH_EPISODE_MESSAGE,
              };
            }
            const episodes = rawEpisodes as number[];
            const load = await dependencies.settingsStore.load();
            if (!load.ok) {
              if (load.status === 'root-unavailable') {
                return rootUnavailable();
              }
              return {
                ok: false,
                code: settingsErrorCode(load.status),
                message: load.message,
              };
            }
            const result =
              await dependencies.taskOrchestration.createLocalTaskParts(
                rawBvid,
                episodes,
              );
            if (!result.ok) {
              if (
                result.code === 'ROOT_UNAVAILABLE' ||
                result.code === 'TASK_DIRECTORY_FAILED'
              ) {
                return rootUnavailable();
              }
              return result;
            }
            const rootMessage = rootUnavailable().message;
            return {
              ok: true,
              results: result.results.map((entry) => {
                if (entry.status === 'failed') {
                  if (
                    entry.code === 'ROOT_UNAVAILABLE' ||
                    entry.code === 'TASK_DIRECTORY_FAILED'
                  ) {
                    return {
                      episodeNumber: entry.episodeNumber,
                      status: 'failed' as const,
                      code: 'ROOT_UNAVAILABLE',
                      message: rootMessage,
                    };
                  }
                  return entry;
                }
                return {
                  ...entry,
                  task: toTaskSummary(entry.task),
                };
              }),
            };
          }),
        bvid,
        episodeNumbers,
      ),
  );

  dependencies.ipcMain.handle(
    'tasks:createCollectionEpisodes',
    (event, targets: unknown) =>
      trusted(
        event,
        (rawTargets) =>
          withRootGuard(async () => {
            if (!Array.isArray(rawTargets) || rawTargets.length === 0) {
              return {
                ok: false,
                code: 'INVALID_BVID',
                message: '合集条目列表不能为空。',
              };
            }
            const episodes: Array<{ bvid: string; page: number }> = [];
            for (const entry of rawTargets) {
              if (
                typeof entry !== 'object' ||
                entry === null ||
                Array.isArray(entry)
              ) {
                return {
                  ok: false,
                  code: 'INVALID_BVID',
                  message: INVALID_BATCH_BVID_MESSAGE,
                };
              }
              const record = entry as Record<string, unknown>;
              if (
                typeof record.bvid !== 'string' ||
                !BVID_PATTERN.test(record.bvid)
              ) {
                return {
                  ok: false,
                  code: 'INVALID_BVID',
                  message: INVALID_BATCH_BVID_MESSAGE,
                };
              }
              if (
                typeof record.page !== 'number' ||
                !Number.isSafeInteger(record.page) ||
                record.page < 1
              ) {
                return {
                  ok: false,
                  code: 'INVALID_EPISODE',
                  message: '分 P 序号必须是大于 0 的整数。',
                };
              }
              episodes.push({ bvid: record.bvid, page: record.page });
            }
            const load = await dependencies.settingsStore.load();
            if (!load.ok) {
              if (load.status === 'root-unavailable') {
                return rootUnavailable();
              }
              return {
                ok: false,
                code: settingsErrorCode(load.status),
                message: load.message,
              };
            }
            const result =
              await dependencies.taskOrchestration.createLocalTaskCollectionEpisodes(
                episodes,
              );
            if (!result.ok) {
              if (
                result.code === 'ROOT_UNAVAILABLE' ||
                result.code === 'TASK_DIRECTORY_FAILED'
              ) {
                return rootUnavailable();
              }
              return result;
            }
            const rootMessage = rootUnavailable().message;
            return {
              ok: true,
              results: result.results.map((entry) => {
                if (entry.status === 'failed') {
                  if (
                    entry.code === 'ROOT_UNAVAILABLE' ||
                    entry.code === 'TASK_DIRECTORY_FAILED'
                  ) {
                    return {
                      bvid: entry.bvid,
                      page: entry.page,
                      status: 'failed' as const,
                      code: 'ROOT_UNAVAILABLE',
                      message: rootMessage,
                    };
                  }
                  return entry;
                }
                return {
                  ...entry,
                  task: toTaskSummary(entry.task),
                };
              }),
            };
          }),
        targets,
      ),
  );

  dependencies.ipcMain.handle(
    'tasks:retry',
    (event, taskId: unknown, stageName: unknown, options?: unknown) =>
      trusted(
        event,
        (id, stage, rawOptions) =>
          withRootGuard(async () => {
            if (!isValidTaskId(id)) {
              return {
                ok: false,
                code: 'INVALID_TASK_ID',
                message: '任务 ID 无效。',
              };
            }
            if (
              typeof stage !== 'string' ||
              !(TASK_STAGE_NAMES as readonly string[]).includes(stage)
            ) {
              const info = getDownloadError('STAGE_NOT_AVAILABLE')!;
              return { ok: false, code: info.code, message: info.message };
            }
            let retryOptions:
              { subtitleLanguage?: SubtitleLanguage } | undefined;
            if (rawOptions !== undefined && stage === 'subtitle') {
              if (
                typeof rawOptions !== 'object' ||
                rawOptions === null ||
                Array.isArray(rawOptions)
              ) {
                const info = getEvidenceError('INVALID_SUBTITLE_LANGUAGE')!;
                return {
                  ok: false,
                  code: info.code,
                  message: info.message,
                };
              }
              const record = rawOptions as Record<string, unknown>;
              if (
                record.subtitleLanguage !== undefined &&
                !isSubtitleLanguage(record.subtitleLanguage)
              ) {
                const info = getEvidenceError('INVALID_SUBTITLE_LANGUAGE')!;
                return {
                  ok: false,
                  code: info.code,
                  message: info.message,
                };
              }
              retryOptions = isSubtitleLanguage(record.subtitleLanguage)
                ? { subtitleLanguage: record.subtitleLanguage }
                : {};
            }
            const retryResult = await dependencies.taskOrchestration.retryStage(
              id,
              stage as (typeof TASK_STAGE_NAMES)[number],
              retryOptions,
            );
            return retryResult;
          }),
        taskId,
        stageName,
        options,
      ),
  );

  dependencies.ipcMain.handle('tasks:transcribeAsr', (event, taskId: unknown) =>
    trusted(
      event,
      (id) =>
        withRootGuard(async () => {
          if (!isValidTaskId(id)) {
            return {
              ok: false,
              code: 'INVALID_TASK_ID',
              message: '任务 ID 无效。',
            };
          }
          return dependencies.taskOrchestration.transcribeWithAsr(id);
        }),
      taskId,
    ),
  );

  const setupUnavailable = () => ({
    ok: false,
    code: 'ASR_SETUP_UNAVAILABLE',
    message: '当前运行环境不支持一键安装 FunASR 环境。',
  });

  dependencies.ipcMain.handle('funasr.setup.start', (event) =>
    trusted(event, async () => {
      const setup = dependencies.funAsrSetup;
      if (!setup) {
        return setupUnavailable();
      }
      return setup.start();
    }),
  );

  dependencies.ipcMain.handle('funasr.setup.cancel', (event, jobId: unknown) =>
    trusted(
      event,
      async (id) => {
        if (typeof id !== 'string' || id === '') {
          return {
            ok: false,
            code: 'INVALID_ARGUMENT',
            message: '安装任务 ID 无效。',
          };
        }
        const setup = dependencies.funAsrSetup;
        if (!setup) {
          return setupUnavailable();
        }
        return setup.cancel(id);
      },
      jobId,
    ),
  );

  dependencies.ipcMain.handle('tasks:list', (event) =>
    trusted(event, () =>
      withRootGuard(async () => {
        const listed = await dependencies.taskStore.listTasks();
        dependencies.taskOrchestration.scheduleMetadataBackfill(listed.tasks);
        return listed;
      }),
    ),
  );

  const invalidTaskId = () => ({
    ok: false as const,
    code: 'INVALID_TASK_ID',
    message: '任务 ID 无效。',
  });

  dependencies.ipcMain.handle('tasks:cancelStage', (event, taskId: unknown) =>
    trusted(
      event,
      (id) =>
        withRootGuard(async () => {
          if (!isValidTaskId(id)) {
            return invalidTaskId();
          }
          // The orchestration cancels a live run in this process without
          // reading the task root (R1); root/task lookup happens in the
          // orchestration layer only when no live run exists.
          return dependencies.taskOrchestration.cancelStage(id);
        }),
      taskId,
    ),
  );

  dependencies.ipcMain.handle('tasks:deleteVideo', (event, taskId: unknown) =>
    trusted(
      event,
      (id) =>
        withRootGuard(async () => {
          if (!isValidTaskId(id)) {
            return invalidTaskId();
          }
          return dependencies.taskOrchestration.deleteVideo(id);
        }),
      taskId,
    ),
  );

  dependencies.ipcMain.handle('tasks:delete', (event, taskId: unknown) =>
    trusted(
      event,
      (id) =>
        withRootGuard(async () => {
          if (!isValidTaskId(id)) {
            return invalidTaskId();
          }
          const result = await dependencies.taskOrchestration.deleteTask(id);
          if (!result.ok && result.code === 'ROOT_UNAVAILABLE') {
            return rootUnavailable();
          }
          return result;
        }),
      taskId,
    ),
  );

  dependencies.ipcMain.handle(
    'tasks:rename',
    (event, taskId: unknown, displayName: unknown) =>
      trusted(
        event,
        (id, rawName) =>
          withRootGuard(async () => {
            if (!isValidTaskId(id)) {
              return invalidTaskId();
            }
            if (typeof rawName !== 'string') {
              const info = getDownloadError('INVALID_DISPLAY_NAME')!;
              return { ok: false, code: info.code, message: info.message };
            }
            const result = await dependencies.taskOrchestration.renameTask(
              id,
              rawName,
            );
            if (result.ok) {
              return { ok: true, task: toTaskSummary(result.task) };
            }
            if (result.code === 'ROOT_UNAVAILABLE') {
              return rootUnavailable();
            }
            return result;
          }),
        taskId,
        displayName,
      ),
  );

  dependencies.ipcMain.handle(
    'tasks:refreshMetadata',
    (event, taskId: unknown) =>
      trusted(
        event,
        (id) =>
          withRootGuard(async () => {
            if (!isValidTaskId(id)) {
              return invalidTaskId();
            }
            const result =
              await dependencies.taskOrchestration.refreshMetadata(id);
            if (!result.ok && result.code === 'ROOT_UNAVAILABLE') {
              return rootUnavailable();
            }
            return result;
          }),
        taskId,
      ),
  );

  dependencies.ipcMain.handle('tasks:get', (event, taskId: unknown) =>
    trusted(
      event,
      (id) =>
        withRootGuard(async () => {
          if (!isValidTaskId(id)) {
            return invalidTaskId();
          }
          const listed = await dependencies.taskStore.listTasks();
          if (!listed.tasks.some((task) => task.id === id)) {
            return { ok: false, code: 'TASK_NOT_FOUND' };
          }
          const task = await dependencies.taskStore.getTask(id);
          if (!task) {
            // The task directory can be unreadable while the root still
            // resolves: distinguish that from a deleted root (ROOT_UNAVAILABLE).
            try {
              await dependencies.taskStore.listTasks();
            } catch (error) {
              if (
                error instanceof RootUnavailableError ||
                (error as { code?: string } | null)?.code === 'ROOT_UNAVAILABLE'
              ) {
                return rootUnavailable();
              }
              throw error;
            }
            return { ok: false, code: 'TASK_NOT_FOUND' };
          }
          const root = await dependencies.taskStore.getTaskRootPath();
          const draftPath = path.join(root, id, 'result', 'user-result.md');
          const userResultText = await readResultText(draftPath);
          return {
            ok: true,
            task,
            userResultText: userResultText ?? '',
          };
        }),
      taskId,
    ),
  );

  const readResultText = async (absolute: string): Promise<string | null> => {
    try {
      const data = await fs.readFile(absolute);
      if (data.length > MAX_RESULT_BYTES) {
        return null;
      }
      return data.toString('utf8');
    } catch {
      return null;
    }
  };

  const resultOperation = (
    event: IpcEvent,
    taskId: unknown,
    markdown: unknown,
    operation: (
      id: string,
      text: unknown,
    ) => Promise<{
      ok: boolean;
      task?: unknown;
      userResultText?: string;
      code?: string;
      message?: string;
    }>,
  ) =>
    trusted(
      event,
      (id, raw) =>
        withRootGuard(async () => {
          if (!isValidTaskId(id)) {
            return {
              ok: false,
              code: 'INVALID_TASK_ID',
              message: '任务 ID 无效。',
            };
          }
          if (typeof raw !== 'string') {
            const info = getResultError('INVALID_RESULT')!;
            return { ok: false, code: info.code, message: info.message };
          }
          if (Buffer.byteLength(raw, 'utf8') > MAX_RESULT_BYTES) {
            const info = getResultError('RESULT_TOO_LARGE')!;
            return { ok: false, code: info.code, message: info.message };
          }
          return operation(id, raw);
        }),
      taskId,
      markdown,
    );

  dependencies.ipcMain.handle(
    'results:saveUserResult',
    (event, taskId: unknown, markdown: unknown) =>
      resultOperation(event, taskId, markdown, (id, raw) =>
        dependencies.taskOrchestration.saveUserResult(id, raw),
      ),
  );

  dependencies.ipcMain.handle(
    'results:validateAndComplete',
    (event, taskId: unknown, markdown: unknown) =>
      resultOperation(event, taskId, markdown, (id, raw) =>
        dependencies.taskOrchestration.validateAndComplete(id, raw),
      ),
  );

  dependencies.ipcMain.handle(
    'packagePrompt:get',
    (event, taskId: unknown, chunkIndex: unknown) =>
      trusted(
        event,
        (id, rawIndex) =>
          withRootGuard(async () => {
            if (!isValidTaskId(id)) {
              return {
                ok: false,
                code: 'INVALID_TASK_ID',
                message: '任务 ID 无效。',
              };
            }
            if (
              typeof rawIndex !== 'number' ||
              !Number.isInteger(rawIndex) ||
              rawIndex < 1
            ) {
              return {
                ok: false,
                code: 'INVALID_CHUNK',
                message: '分块序号无效。',
              };
            }
            const listed = await dependencies.taskStore.listTasks();
            if (!listed.tasks.some((task) => task.id === id)) {
              return { ok: false, code: 'TASK_NOT_FOUND' };
            }
            const root = await dependencies.taskStore.getTaskRootPath();
            return loadPackagePrompt(path.join(root, id, 'package'), rawIndex);
          }),
        taskId,
        chunkIndex,
      ),
  );

  dependencies.ipcMain.handle('clipboard:write', (event, text: unknown) =>
    trusted(
      event,
      async (raw) => {
        if (typeof raw !== 'string') {
          return {
            ok: false,
            code: 'CLIPBOARD_INVALID',
            message: '剪贴板内容无效。',
          };
        }
        if (Buffer.byteLength(raw, 'utf8') > MAX_CLIPBOARD_BYTES) {
          return {
            ok: false,
            code: 'CLIPBOARD_TOO_LARGE',
            message: '剪贴板内容超过大小上限。',
          };
        }
        if (!dependencies.clipboard) {
          return {
            ok: false,
            code: 'CLIPBOARD_UNAVAILABLE',
            message: '剪贴板不可用。',
          };
        }
        dependencies.clipboard.writeText(raw);
        return { ok: true as const };
      },
      text,
    ),
  );

  dependencies.ipcMain.handle(
    'browser:injectPrompt',
    (event, text: unknown, clear: unknown) =>
      trusted(
        event,
        async (rawText, rawClear) => {
          if (!browser) {
            return unavailable();
          }
          if (typeof rawText !== 'string') {
            return {
              ok: false,
              code: 'CLIPBOARD_INVALID',
              message: '剪贴板内容无效。',
            };
          }
          if (Buffer.byteLength(rawText, 'utf8') > MAX_CLIPBOARD_BYTES) {
            return {
              ok: false,
              code: 'CLIPBOARD_TOO_LARGE',
              message: '剪贴板内容超过大小上限。',
            };
          }
          const clipboard = dependencies.clipboard;
          if (!clipboard) {
            return {
              ok: false,
              code: 'CLIPBOARD_UNAVAILABLE',
              message: '剪贴板不可用。',
            };
          }
          return browser.injectPrompt(rawText, rawClear === true, (value) =>
            clipboard.writeText(value),
          );
        },
        text,
        clear,
      ),
  );

  dependencies.ipcMain.handle('browser:getState', (event) =>
    trusted(event, async () => (browser ? browser.getState() : unavailable())),
  );

  dependencies.ipcMain.handle('browser:open', (event, entryId: unknown) =>
    trusted(
      event,
      async (id) => {
        if (!browser) {
          return unavailable();
        }
        if (typeof id !== 'string') {
          return {
            ok: false,
            code: 'UNKNOWN_ENTRY',
            message: '未知的浏览器入口。',
          };
        }
        return browser.openEntry(id);
      },
      entryId,
    ),
  );

  dependencies.ipcMain.handle('browser:openCustom', (event, input: unknown) =>
    trusted(
      event,
      async (raw) => {
        if (!browser) {
          return unavailable();
        }
        if (typeof raw !== 'object' || raw === null) {
          return {
            ok: false,
            code: 'INVALID_URL',
            message: '自定义地址输入无效。',
          };
        }
        const record = raw as Record<string, unknown>;
        const inputRecord: { url: string; remember: boolean; label?: string } =
          {
            url: typeof record.url === 'string' ? record.url : '',
            remember: record.remember === true,
          };
        if (typeof record.label === 'string') {
          inputRecord.label = record.label;
        }
        return browser.openCustom(inputRecord);
      },
      input,
    ),
  );

  dependencies.ipcMain.handle(
    'browser:removeEntry',
    (event, entryId: unknown) =>
      trusted(
        event,
        async (id) => {
          if (!browser) {
            return unavailable();
          }
          if (typeof id !== 'string') {
            return {
              ok: false,
              code: 'UNKNOWN_ENTRY',
              message: '未知的浏览器入口。',
            };
          }
          return browser.removeEntry(id);
        },
        entryId,
      ),
  );

  dependencies.ipcMain.handle(
    'browser:clearProfile',
    (event, hostname: unknown) =>
      trusted(
        event,
        async (raw) => {
          if (!browser) {
            return unavailable();
          }
          return browser.clearProfile(typeof raw === 'string' ? raw : '');
        },
        hostname,
      ),
  );

  dependencies.ipcMain.handle('browser:setBounds', (event, rect: unknown) =>
    trusted(
      event,
      async (raw) => {
        if (!browser) {
          return unavailable();
        }
        const record =
          typeof raw === 'object' && raw !== null
            ? (raw as Record<string, unknown>)
            : {};
        return browser.setBounds({
          x: typeof record.x === 'number' ? record.x : 0,
          y: typeof record.y === 'number' ? record.y : 0,
          width: typeof record.width === 'number' ? record.width : 0,
          height: typeof record.height === 'number' ? record.height : 0,
        });
      },
      rect,
    ),
  );

  dependencies.ipcMain.handle('browser:setVisible', (event, visible: unknown) =>
    trusted(
      event,
      async (raw) => {
        if (!browser) {
          return unavailable();
        }
        return browser.setVisible(raw === true);
      },
      visible,
    ),
  );

  dependencies.ipcMain.handle('bili:loginStart', (event) =>
    trusted(event, async () => {
      if (!login) {
        return loginUnavailable();
      }
      const result = login.start();
      return result.ok
        ? { ok: true, state: result.state }
        : { ok: false, code: result.code, message: result.message };
    }),
  );

  dependencies.ipcMain.handle('bili:loginStop', (event) =>
    trusted(event, async () => {
      if (!login) {
        return loginUnavailable();
      }
      return { ok: true, state: login.stop().state };
    }),
  );

  dependencies.ipcMain.handle('bili:loginState', (event) =>
    trusted(event, async () => {
      if (!login) {
        return loginUnavailable();
      }
      return { ok: true, state: login.getState() };
    }),
  );

  dependencies.ipcMain.handle('bili:loginRefresh', (event) =>
    trusted(event, async () => {
      if (!login) {
        return loginUnavailable();
      }
      return { ok: true, state: login.refresh().state };
    }),
  );

  dependencies.ipcMain.handle('bili:checkCredentials', (event) =>
    trusted(event, async () => {
      if (!login) {
        return loginUnavailable();
      }
      try {
        const result = await login.checkCredentials();
        return { ok: true, configured: result.configured };
      } catch {
        return {
          ok: false,
          code: 'BILI_LOGIN_CHECK_FAILED',
          message: '无法检查 B 站登录状态。',
        };
      }
    }),
  );
}
