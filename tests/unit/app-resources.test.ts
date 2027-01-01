import { existsSync } from 'node:fs';
import { cp, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PACKAGE_RULES_MIRROR,
  PACKAGE_SKILL_FILES,
} from '../../src/shared/evidence-contracts.js';
import {
  PROCESSING_RULES_FILES,
  resolveAppIconPath,
  resolveProcessingRulesDir,
  verifyProcessingRulesDir,
} from '../../src/main/app-resources.js';

describe('app resources', () => {
  it('derives the required rule file list from the evidence mirror', () => {
    expect(PROCESSING_RULES_FILES).toEqual([
      ...Object.keys(PACKAGE_RULES_MIRROR),
      ...PACKAGE_SKILL_FILES,
    ]);
    expect(PROCESSING_RULES_FILES).toEqual([
      'README.md',
      'instructions.md',
      'output-template.md',
      'checklist.md',
      'SKILL.md',
      'references/knowledge-compilation.md',
      'references/legacy-video.md',
      'references/output-template.md',
      'references/report-profiles.md',
      'scripts/adaptive_scan.py',
      'scripts/audit_scan.py',
      'scripts/check_delivery.py',
      'scripts/env_check.py',
      'scripts/multisource.py',
      'scripts/prepare.py',
      'scripts/render_evidence.py',
      'scripts/replay_benchmark.py',
      'scripts/subtitle_scan.py',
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

  it('reports missing or empty nested Skill files with relative names only', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'v2k-rules-nested-'));
    const dir = path.join(root, 'processing-rules');
    try {
      await cp(path.resolve('resources', 'processing-rules'), dir, {
        recursive: true,
      });
      await rm(path.join(dir, 'references', 'legacy-video.md'));
      await writeFile(path.join(dir, 'scripts', 'env_check.py'), '  \n');
      const result = await verifyProcessingRulesDir(dir);
      expect(result).toEqual({
        ok: false,
        code: 'PACKAGE_RULES_MISSING',
        missing: ['references/legacy-video.md', 'scripts/env_check.py'],
        message: expect.any(String),
      });
      if (!result.ok) {
        expect(result.message).toContain('references/legacy-video.md');
        expect(result.message).toContain('scripts/env_check.py');
        expect(result.message).not.toContain(root);
        expect(result.message).not.toContain(dir);
        expect(result.message).not.toMatch(/[A-Z]:\\|\\\\/);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('reports PACKAGE_RULES_MISSING with file names only for missing or empty files', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'v2k-rules-empty-'));
    const dir = path.join(root, 'processing-rules');
    try {
      await cp(path.resolve('resources', 'processing-rules'), dir, {
        recursive: true,
      });
      await writeFile(path.join(dir, 'README.md'), '   \n');
      await rm(path.join(dir, 'checklist.md'));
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
      await rm(root, { recursive: true, force: true });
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
