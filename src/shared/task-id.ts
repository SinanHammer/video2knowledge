export const TASK_ID_PATTERN =
  /^\d{8}T\d{6}-BV[0-9A-Za-z]+-p[1-9]\d*(?:-[0-9a-f]{6})?$/;

export function isValidTaskId(value: unknown): value is string {
  return typeof value === 'string' && TASK_ID_PATTERN.test(value);
}
