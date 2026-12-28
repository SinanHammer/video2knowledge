import type { CreateTaskResult } from '../../src/shared/task-schema.js';
import type {
  Bili23JobRequest,
  Bili23WorkerEvent,
} from '../../src/shared/download-contracts.js';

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

export function probePartsSingleEvent(
  request: Bili23JobRequest,
  episodeNumber = 1,
): Bili23WorkerEvent | null {
  if (request.kind !== 'probe-parts') {
    return null;
  }
  return {
    jobId: request.jobId,
    kind: 'done',
    ok: true,
    outcome: {
      kind: 'probe-parts',
      mode: 'single',
      bvid: request.sourceType === 'bvid' ? request.bvid : 'BV12345678901',
      episodeNumber,
    },
  };
}
