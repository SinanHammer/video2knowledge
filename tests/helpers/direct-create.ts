import type { CreateTaskResult } from '../../src/shared/task-schema.js';

export type DirectCreateTaskResult = Exclude<
  CreateTaskResult,
  { ok: true; selection: unknown }
>;

export async function createDirectTask(
  orchestration: { createLocalTask(input: string): Promise<CreateTaskResult> },
  input: string,
): Promise<DirectCreateTaskResult> {
  const result = await orchestration.createLocalTask(input);
  if (result.ok && 'selection' in result) {
    throw new Error(`unexpected multi-part selection for ${input}`);
  }
  return result;
}
