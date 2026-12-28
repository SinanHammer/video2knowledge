import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PACKAGE_RULES_MIRROR } from '../../src/shared/evidence-contracts.js';
import {
  PROCESSING_RULES_FILES,
  resolveAppIconPath,
  resolveProcessingRulesDir,
  verifyProcessingRulesDir,
} from '../../src/main/app-resources.js';

async function makeRulesDir(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'v2k-rules-'));
  for (const [name, content] of Object.entries(files)) {
    await writeFile(path.join(dir, name), content, 'utf8');
  }
  return dir;
}

describe('app resources', () => {
  it('derives the required rule file list from the evidence mirror', () => {
    expect(PROCESSING_RULES_FILES).toEqual(Object.keys(PACKAGE_RULES_MIRROR));
    expect(PROCESSING_RULES_FILES).toEqual([
      'README.md',
      'instructions.md',
      'output-template.md',
      'checklist.md',
    ]);
  });

  it('resolves the processing rules directory for development and packaged builds', () => {
    expect(
      resolveProcessingRulesDir({
        isPackaged: false,
        resourcesPath: '/ignored/resources',
        appPath: '/repo',
      }),
    ).toBe(path.join('/repo', 'resources', 'processing-rules'));
    expect(
      resolveProcessingRulesDir({
        isPackaged: true,
        resourcesPath: '/app/resources',
        appPath: '/repo',
      }),
    ).toBe(path.join('/app/resources', 'processing-rules'));
  });

  it('accepts the repository processing rules directory', async () => {
    const dir = resolveProcessingRulesDir({
      isPackaged: false,
      resourcesPath: '',
      appPath: path.resolve('.'),
    });
    await expect(verifyProcessingRulesDir(dir)).resolves.toEqual({ ok: true });
  });

  it('resolves the app icon for development and packaged builds', () => {
    expect(
      resolveAppIconPath({
        isPackaged: false,
        resourcesPath: '/ignored/resources',
        appPath: '/repo',
      }),
    ).toBe(path.join('/repo', 'resources', 'icon.ico'));
    expect(
      resolveAppIconPath({
        isPackaged: true,
        resourcesPath: '/app/resources',
        appPath: '/repo',
      }),
    ).toBe(path.join('/app/resources', 'icon.ico'));
    expect(
      existsSync(
        resolveAppIconPath({
          isPackaged: false,
          resourcesPath: '',
          appPath: path.resolve('.'),
        }),
      ),
    ).toBe(true);
  });

  it('reports PACKAGE_RULES_MISSING with file names only for missing or empty files', async () => {
    const dir = await makeRulesDir({
      'README.md': '   \n',
      'instructions.md': 'content',
      'output-template.md': 'content',
    });
    try {
      const result = await verifyProcessingRulesDir(dir);
      expect(result).toEqual({
        ok: false,
        code: 'PACKAGE_RULES_MISSING',
        missing: expect.arrayContaining(['README.md', 'checklist.md']),
        message: expect.any(String),
      });
      if (!result.ok) {
        expect(result.missing).toHaveLength(2);
        expect(result.message).toContain('README.md');
        expect(result.message).toContain('checklist.md');
        expect(result.message).not.toContain(dir);
        expect(result.message).not.toMatch(/[A-Z]:\\|\\\\|\//);
        expect(result.message).not.toContain('安装');
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('reports every file missing when the directory does not exist', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'v2k-rules-missing-'));
    const dir = path.join(root, 'processing-rules');
    await mkdir(root, { recursive: true });
    try {
      const result = await verifyProcessingRulesDir(dir);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe('PACKAGE_RULES_MISSING');
        expect(result.missing).toEqual(PROCESSING_RULES_FILES);
        expect(result.message).not.toContain(root);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
