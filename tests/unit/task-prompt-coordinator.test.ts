import { describe, expect, it, vi } from 'vitest';
import { createTaskPromptCoordinator } from '../../src/renderer/task-prompt-coordinator.js';

describe('task prompt coordinator', () => {
  it('starts with no active task', () => {
    const coordinator = createTaskPromptCoordinator();
    expect(coordinator.get()).toEqual({ taskId: null, chunkCount: 0 });
  });

  it('notifies subscribers on change', () => {
    const coordinator = createTaskPromptCoordinator();
    const listener = vi.fn();
    coordinator.subscribe(listener);
    coordinator.set('20261227T120000-BV1GJ411x7h7-p1', null);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(coordinator.get()).toEqual({
      taskId: '20261227T120000-BV1GJ411x7h7-p1',
      chunkCount: 0,
    });
    coordinator.set('20261227T120000-BV1GJ411x7h7-p1', 5);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(coordinator.get()).toEqual({
      taskId: '20261227T120000-BV1GJ411x7h7-p1',
      chunkCount: 5,
    });
  });

  it('does not notify when the state is unchanged', () => {
    const coordinator = createTaskPromptCoordinator();
    const listener = vi.fn();
    coordinator.subscribe(listener);
    coordinator.set('t-1', 3);
    coordinator.set('t-1', 3);
    coordinator.set(null, null);
    coordinator.set(null, null);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(coordinator.get()).toEqual({ taskId: null, chunkCount: 0 });
  });

  it('stops notifying after unsubscribe and returns state copies', () => {
    const coordinator = createTaskPromptCoordinator();
    const listener = vi.fn();
    const unsubscribe = coordinator.subscribe(listener);
    unsubscribe();
    coordinator.set('t-2', 1);
    expect(listener).not.toHaveBeenCalled();
    const snapshot = coordinator.get();
    snapshot.taskId = 'mutated';
    expect(coordinator.get().taskId).toBe('t-2');
  });
});
