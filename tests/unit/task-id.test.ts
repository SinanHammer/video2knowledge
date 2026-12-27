import { describe, expect, it } from 'vitest';
import {
  TASK_ID_PATTERN,
  isValidTaskId,
} from '../../src/shared/task-id.js';

describe('task id contract', () => {
  it('accepts canonical timestamped task ids with and without collision suffix', () => {
    expect(isValidTaskId('20261227T180000-BV1KSKwzJEEV-p1')).toBe(true);
    expect(isValidTaskId('20261227T180000-BV1KSKwzJEEV-p12-a1b2c3')).toBe(
      true,
    );
    expect(TASK_ID_PATTERN.test('20261227T180000-BV1KSKwzJEEV-p2')).toBe(true);
  });

  it('rejects malformed, traversal and non-string task ids', () => {
    for (const value of [
      '',
      '../task',
      '20261227T180000-BV1KSKwzJEEV-p0',
      '20261227T180000-BV1KSKwzJEEV-p1-ABCDEF',
      '20261227T180000-BV1KSKwzJEEV-p1-a1b2c',
      null,
      undefined,
      123,
    ]) {
      expect(isValidTaskId(value), String(value)).toBe(false);
    }
  });
});
