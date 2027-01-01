import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  PACKAGE_RULES_MIRROR,
  PACKAGE_SKILL_FILES,
} from '../shared/evidence-contracts.js';

/** Rule files packaged with the app, shared with the evidence package mirror. */
export const PROCESSING_RULES_FILES = [
  ...Object.keys(PACKAGE_RULES_MIRROR),
  ...PACKAGE_SKILL_FILES,
];

export type ProcessingRulesCheckResult =
  | { ok: true }
  | {
      ok: false;
      code: 'PACKAGE_RULES_MISSING';
      message: string;
      missing: string[];
    };

export interface ProcessingRulesLocation {
  isPackaged: boolean;
  resourcesPath: string;
  appPath: string;
}

/**
 * Packaged builds ship the rules under `<resources>/processing-rules` (via
 * Electron Forge `extraResource`); development runs read the repository copy.
 */
export function resolveProcessingRulesDir({
  isPackaged,
  resourcesPath,
  appPath,
}: ProcessingRulesLocation): string {
  return isPackaged
    ? path.join(resourcesPath, 'processing-rules')
    : path.join(appPath, 'resources', 'processing-rules');
}

/**
 * Packaged builds ship the window icon under `<resources>/icon.ico` (via
 * Electron Forge `extraResource`); development runs read the repository copy.
 */
export function resolveAppIconPath({
  isPackaged,
  resourcesPath,
  appPath,
}: ProcessingRulesLocation): string {
  return isPackaged
    ? path.join(resourcesPath, 'icon.ico')
    : path.join(appPath, 'resources', 'icon.ico');
}

/**
 * Verifies that every processing rule file exists and is non-empty. The
 * failure result lists only file names (never absolute paths) so it is safe to
 * log or display.
 */
export async function verifyProcessingRulesDir(
  directory: string,
): Promise<ProcessingRulesCheckResult> {
  const missing: string[] = [];
  for (const fileName of PROCESSING_RULES_FILES) {
    const segments = fileName.split('/');
    if (
      path.isAbsolute(fileName) ||
      segments.some(
        (segment) => segment === '' || segment === '.' || segment === '..',
      )
    ) {
      // Only fixed relative paths are expected; guard against a future key that
      // escapes the resources directory so `missing` never leaks a path.
      missing.push(path.basename(fileName));
      continue;
    }
    try {
      const content = await readFile(path.join(directory, ...segments), 'utf8');
      if (content.trim() === '') {
        missing.push(fileName);
      }
    } catch {
      missing.push(fileName);
    }
  }
  if (missing.length === 0) {
    return { ok: true };
  }
  missing.sort(
    (a, b) =>
      PROCESSING_RULES_FILES.indexOf(a) - PROCESSING_RULES_FILES.indexOf(b),
  );
  return {
    ok: false,
    code: 'PACKAGE_RULES_MISSING',
    message: `任务包规则文件缺失或为空：${missing.join('、')}。请重新解压应用包或重新下载后重试。`,
    missing,
  };
}
