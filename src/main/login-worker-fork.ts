import { utilityProcess } from 'electron';
import type { LoginWorkerEvent } from '../shared/login-contracts.js';
import type { Bili23LoginWorkerHandle } from './bili23-login-runner.js';

export function forkLoginWorker(workerPath: string): Bili23LoginWorkerHandle {
  const child = utilityProcess.fork(workerPath, [], {
    serviceName: 'video2knowledge-login-worker',
  });
  return child as unknown as Bili23LoginWorkerHandle;
}

export function createLoginWorkerLauncher(workerPath: string) {
  return (
    onEvent: (event: LoginWorkerEvent) => void,
  ): Bili23LoginWorkerHandle => {
    const handle = forkLoginWorker(workerPath);
    handle.on('message', (message: unknown) => {
      onEvent(message as LoginWorkerEvent);
    });
    return handle;
  };
}

export function forkConfigPathWorker(
  workerPath: string,
): Bili23LoginWorkerHandle {
  const child = utilityProcess.fork(workerPath, ['--config-path'], {
    serviceName: 'video2knowledge-login-worker',
  });
  return child as unknown as Bili23LoginWorkerHandle;
}

export function createConfigPathWorkerLauncher(workerPath: string) {
  return (onEvent: (event: LoginWorkerEvent) => void) => {
    const handle = forkConfigPathWorker(workerPath);
    handle.on('message', (message: unknown) => {
      onEvent(message as LoginWorkerEvent);
    });
    return handle;
  };
}
