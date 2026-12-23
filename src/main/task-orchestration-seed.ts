import type { TaskStore } from '../pipeline/task-store.js';
import type { CreateTaskResult } from '../shared/task-schema.js';

export interface CreateLocalTaskOptions {
  input: string;
  now?: Date;
}

export async function createLocalTask(
  tasks: TaskStore,
  options: CreateLocalTaskOptions,
): Promise<CreateTaskResult> {
  return tasks.createTask(options.input, options.now ?? new Date());
}
