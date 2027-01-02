import { contextBridge, ipcRenderer } from 'electron';
import type { BrowserState } from '../shared/browser-schema.js';
import type {
  Bili23SetupLogEvent,
  FunAsrSetupDoneEvent,
} from '../shared/download-contracts.js';
import type { CollectionEpisodeTarget } from '../shared/task-contracts.js';

const BROWSER_STATE_CHANNEL = 'browser:state';
const FUNASR_SETUP_LOG_CHANNEL = 'funasr.setup.log';
const FUNASR_SETUP_DONE_CHANNEL = 'funasr.setup.done';

interface IpcRendererLike {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  on?(
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => void,
  ): unknown;
  off?(
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => void,
  ): unknown;
  removeListener?(
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => void,
  ): unknown;
}

export function createPreloadApi(ipc: IpcRendererLike) {
  return {
    getSettings: () => ipc.invoke('settings:get'),
    chooseTaskRoot: () => ipc.invoke('settings:chooseTaskRoot'),
    repairCorrupt: () => ipc.invoke('settings:repairCorrupt'),
    archiveFutureVersion: () => ipc.invoke('settings:archiveFutureVersion'),
    setAutoDeleteVideo: (enabled: boolean) =>
      ipc.invoke('settings:setAutoDeleteVideo', enabled),
    setAutoDeleteSettings: (partial: Record<string, unknown>) =>
      ipc.invoke('settings:setAutoDeleteSettings', partial),
    updateSettings: (partial: Record<string, unknown>) =>
      ipc.invoke('settings:update', partial),
    createTask: (source: string) => ipc.invoke('tasks:create', source),
    createPart: (source: string, episodeNumber: number) =>
      ipc.invoke('tasks:createPart', source, episodeNumber),
    createParts: (bvid: string, episodeNumbers: number[]) =>
      ipc.invoke('tasks:createParts', bvid, episodeNumbers),
    createCollectionEpisodes: (episodes: CollectionEpisodeTarget[]) =>
      ipc.invoke('tasks:createCollectionEpisodes', episodes),
    listTasks: () => ipc.invoke('tasks:list'),
    getTask: (taskId: string) => ipc.invoke('tasks:get', taskId),
    retryTask: (
      taskId: string,
      stageName: string,
      options?: { subtitleLanguage?: string },
    ) =>
      options === undefined
        ? ipc.invoke('tasks:retry', taskId, stageName)
        : ipc.invoke('tasks:retry', taskId, stageName, options),
    cancelStage: (taskId: string) => ipc.invoke('tasks:cancelStage', taskId),
    transcribeAsr: (taskId: string) =>
      ipc.invoke('tasks:transcribeAsr', taskId),
    funasrSetupStart: () => ipc.invoke('funasr.setup.start'),
    funasrSetupCancel: (jobId: string) =>
      ipc.invoke('funasr.setup.cancel', jobId),
    funasrSetupLog: (callback: (event: Bili23SetupLogEvent) => void) => {
      const listener = (_event: unknown, payload: unknown) => {
        callback(payload as Bili23SetupLogEvent);
      };
      ipc.on?.(FUNASR_SETUP_LOG_CHANNEL, listener);
      return () => {
        if (ipc.removeListener) {
          ipc.removeListener(FUNASR_SETUP_LOG_CHANNEL, listener);
        } else {
          ipc.off?.(FUNASR_SETUP_LOG_CHANNEL, listener);
        }
      };
    },
    funasrSetupDone: (callback: (event: FunAsrSetupDoneEvent) => void) => {
      const listener = (_event: unknown, payload: unknown) => {
        callback(payload as FunAsrSetupDoneEvent);
      };
      ipc.on?.(FUNASR_SETUP_DONE_CHANNEL, listener);
      return () => {
        if (ipc.removeListener) {
          ipc.removeListener(FUNASR_SETUP_DONE_CHANNEL, listener);
        } else {
          ipc.off?.(FUNASR_SETUP_DONE_CHANNEL, listener);
        }
      };
    },
    deleteVideo: (taskId: string) => ipc.invoke('tasks:deleteVideo', taskId),
    deleteTask: (taskId: string) => ipc.invoke('tasks:delete', taskId),
    renameTask: (taskId: string, displayName: string) =>
      ipc.invoke('tasks:rename', taskId, displayName),
    refreshTaskMetadata: (taskId: string) =>
      ipc.invoke('tasks:refreshMetadata', taskId),
    saveUserResult: (taskId: string, markdown: string) =>
      ipc.invoke('results:saveUserResult', taskId, markdown),
    validateAndComplete: (taskId: string, markdown: string) =>
      ipc.invoke('results:validateAndComplete', taskId, markdown),
    getPackagePrompt: (taskId: string, chunkIndex: number) =>
      ipc.invoke('packagePrompt:get', taskId, chunkIndex),
    copyToClipboard: (text: string) => ipc.invoke('clipboard:write', text),
    injectPrompt: (text: string, clear: boolean) =>
      ipc.invoke('browser:injectPrompt', text, clear),
    getBrowserState: () => ipc.invoke('browser:getState'),
    openBrowser: (entryId: string) => ipc.invoke('browser:open', entryId),
    openCustomBrowser: (input: {
      url: string;
      remember: boolean;
      label?: string;
    }) => ipc.invoke('browser:openCustom', input),
    clearBrowserProfile: (hostname: string) =>
      ipc.invoke('browser:clearProfile', hostname),
    removeBrowserEntry: (entryId: string) =>
      ipc.invoke('browser:removeEntry', entryId),
    setBrowserBounds: (rect: {
      x: number;
      y: number;
      width: number;
      height: number;
    }) => ipc.invoke('browser:setBounds', rect),
    setBrowserVisible: (visible: boolean) =>
      ipc.invoke('browser:setVisible', visible),
    startBiliLogin: () => ipc.invoke('bili:loginStart'),
    stopBiliLogin: () => ipc.invoke('bili:loginStop'),
    refreshBiliLogin: () => ipc.invoke('bili:loginRefresh'),
    getBiliLoginState: () => ipc.invoke('bili:loginState'),
    checkBiliCredentials: () => ipc.invoke('bili:checkCredentials'),
    onBrowserStateChanged: (callback: (state: BrowserState) => void) => {
      const listener = (_event: unknown, state: unknown) => {
        callback(state as BrowserState);
      };
      ipc.on?.(BROWSER_STATE_CHANNEL, listener);
      return () => {
        if (ipc.removeListener) {
          ipc.removeListener(BROWSER_STATE_CHANNEL, listener);
        } else {
          ipc.off?.(BROWSER_STATE_CHANNEL, listener);
        }
      };
    },
  };
}

contextBridge.exposeInMainWorld(
  'video2knowledge',
  createPreloadApi(ipcRenderer),
);
