import { contextBridge, ipcRenderer } from 'electron';

interface IpcRendererLike {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
}

export function createPreloadApi(ipc: IpcRendererLike) {
  return {
    getSettings: () => ipc.invoke('settings:get'),
    chooseTaskRoot: () => ipc.invoke('settings:chooseTaskRoot'),
    repairCorrupt: () => ipc.invoke('settings:repairCorrupt'),
    archiveFutureVersion: () => ipc.invoke('settings:archiveFutureVersion'),
    createTask: (source: string) => ipc.invoke('tasks:create', source),
    listTasks: () => ipc.invoke('tasks:list'),
    getTask: (taskId: string) => ipc.invoke('tasks:get', taskId),
  };
}

contextBridge.exposeInMainWorld(
  'video2knowledge',
  createPreloadApi(ipcRenderer),
);
