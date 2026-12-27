export interface ActiveTaskPromptState {
  taskId: string | null;
  chunkCount: number;
}

export interface TaskPromptCoordinator {
  get(): ActiveTaskPromptState;
  /** `chunkCount: null` means "task opened, package count still loading". */
  set(taskId: string | null, chunkCount: number | null): void;
  subscribe(listener: () => void): () => void;
}

export function createTaskPromptCoordinator(): TaskPromptCoordinator {
  const state: ActiveTaskPromptState = { taskId: null, chunkCount: 0 };
  const listeners = new Set<() => void>();
  return {
    get: () => ({ ...state }),
    set(taskId, chunkCount) {
      const nextChunkCount = chunkCount ?? 0;
      if (state.taskId === taskId && state.chunkCount === nextChunkCount) {
        return;
      }
      state.taskId = taskId;
      state.chunkCount = nextChunkCount;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
