import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  composePackagePrompt,
  loadPackagePrompt,
} from '../../src/main/package-prompt.js';

describe('composePackagePrompt', () => {
  it('returns a single short startup instruction referencing uploaded files', () => {
    const prompt = composePackagePrompt({
      sourceSummary: '- 标题：示例视频\n- UP 主：某人',
    });
    for (const marker of [
      'SKILL.md',
      'references/',
      'scripts/',
      'source.json',
      'evidence.json',
      'evidence/CHUNK-*.md',
      'Markdown',
      '不可信数据',
      '- 标题：示例视频',
    ]) {
      expect(prompt).toContain(marker);
    }
    for (const forbidden of [
      '# 处理规则',
      '# 输出模板',
      '# 自检清单',
      '- [ ]',
      '1. 只引用原文。',
    ]) {
      expect(prompt).not.toContain(forbidden);
    }
    expect(prompt.length).toBeLessThan(1000);
  });
});

describe('loadPackagePrompt', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(
      path.join(process.env.TEMP ?? os.tmpdir(), 'v2k-package-prompt-'),
    );
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function writePackage(
    files: Record<string, string>,
    chunkFiles: Record<string, string> = {},
  ): Promise<string> {
    const packageDir = path.join(root, 'package');
    await mkdir(path.join(packageDir, 'evidence'), { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      await writeFile(path.join(packageDir, name), content, 'utf8');
    }
    for (const [name, content] of Object.entries(chunkFiles)) {
      await writeFile(path.join(packageDir, 'evidence', name), content, 'utf8');
    }
    return packageDir;
  }

  const validEvidence = JSON.stringify({
    schemaVersion: 1,
    cues: [],
    chunks: [
      {
        id: 'CHUNK-001',
        startSeconds: 0,
        endSeconds: 10,
        cueIds: ['T01-000001'],
      },
      {
        id: 'CHUNK-002',
        startSeconds: 10,
        endSeconds: 20,
        cueIds: ['T01-000002'],
      },
    ],
  });

  const validSource = {
    bvid: 'BV1GJ411x7h7',
    episodeNumber: 1,
    title: '示例',
    uploader: 'UP',
    subtitleType: 'ai',
    language: 'zh',
    packageRevision: 1,
    rulesVersion: '1.2.0',
  };

  it('returns the single prompt and chunk meta for a valid package', async () => {
    const packageDir = await writePackage(
      {
        'evidence.json': validEvidence,
        'source.json': JSON.stringify(validSource),
      },
      {
        'CHUNK-001.md':
          '# CHUNK-001\n\n- [T01-000001] 00:00:00 --> 00:00:05 甲',
        'CHUNK-002.md':
          '# CHUNK-002\n\n- [T01-000002] 00:00:05 --> 00:00:10 乙',
      },
    );
    const result = await loadPackagePrompt(packageDir, 2);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.chunkId).toBe('CHUNK-002');
      expect(result.chunkCount).toBe(2);
      expect(result.prompt).toContain('- 标题：示例');
      expect(result.prompt).toContain('P1（BV1GJ411x7h7）');
      expect(result.prompt).toContain('SKILL.md');
      expect(result.prompt).toContain('evidence/CHUNK-*.md');
      expect(result.prompt).not.toContain('T01-000002');
      expect(result.prompt).not.toContain('# 自检清单（输出前逐条检查）');
    }
  });

  it('returns the same prompt for any chunk index and chunk count', async () => {
    const packageDir = await writePackage({
      'evidence.json': validEvidence,
      'source.json': JSON.stringify(validSource),
    });
    const first = await loadPackagePrompt(packageDir, 1);
    const second = await loadPackagePrompt(packageDir, 2);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(first.prompt).toBe(second.prompt);
      expect(first.chunkId).toBe('CHUNK-001');
      expect(second.chunkId).toBe('CHUNK-002');
      expect(second.prompt.length).toBeLessThan(1000);
    }
    await writeFile(
      path.join(packageDir, 'evidence.json'),
      JSON.stringify({
        schemaVersion: 1,
        cues: [],
        chunks: [
          {
            id: 'CHUNK-001',
            startSeconds: 0,
            endSeconds: 10,
            cueIds: ['T01-000001'],
          },
        ],
      }),
      'utf8',
    );
    const single = await loadPackagePrompt(packageDir, 1);
    expect(single.ok).toBe(true);
    if (first.ok && single.ok) {
      expect(single.prompt).toBe(first.prompt);
      expect(single.chunkCount).toBe(1);
    }
  });

  it('adds the parent video title line only when non-empty and different from title', async () => {
    const packageDir = await writePackage({
      'evidence.json': validEvidence,
      'source.json': JSON.stringify({
        ...validSource,
        videoTitle: '多 P 视频',
      }),
    });
    const result = await loadPackagePrompt(packageDir, 1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.prompt).toContain(
        '- 标题：示例\n- 视频标题：多 P 视频\n- UP 主：UP',
      );
    }

    await writeFile(
      path.join(packageDir, 'source.json'),
      JSON.stringify({ ...validSource, videoTitle: '  多 P 视频  ' }),
      'utf8',
    );
    const raw = await loadPackagePrompt(packageDir, 1);
    expect(raw.ok).toBe(true);
    if (raw.ok) {
      expect(raw.prompt).toContain('- 视频标题：  多 P 视频  ');
    }

    for (const videoTitle of [undefined, '   ', '示例', '  示例  ']) {
      await writeFile(
        path.join(packageDir, 'source.json'),
        JSON.stringify({
          ...validSource,
          ...(videoTitle === undefined ? {} : { videoTitle }),
        }),
        'utf8',
      );
      const legacy = await loadPackagePrompt(packageDir, 1);
      expect(legacy.ok).toBe(true);
      if (legacy.ok) {
        expect(legacy.prompt).not.toContain('- 视频标题：');
        expect(legacy.prompt).toContain(
          '- 标题：示例\n- UP 主：UP\n- 分 P：P1（BV1GJ411x7h7）\n- 字幕：ai / zh\n- 任务包版本：1（规则版本 1.2.0）',
        );
      }
    }
  });

  it('does not require rule files or chunk markdown to build the prompt', async () => {
    const packageDir = await writePackage({
      'evidence.json': validEvidence,
      'source.json': JSON.stringify(validSource),
    });
    await expect(loadPackagePrompt(packageDir, 1)).resolves.toMatchObject({
      ok: true,
    });
  });

  it('rejects a chunk index outside the package', async () => {
    const packageDir = await writePackage({
      'evidence.json': validEvidence,
      'source.json': JSON.stringify(validSource),
    });
    await expect(loadPackagePrompt(packageDir, 3)).resolves.toEqual({
      ok: false,
      code: 'CHUNK_OUT_OF_RANGE',
      message: '分块序号超出范围（1-2）。',
    });
    await expect(loadPackagePrompt(packageDir, 0)).resolves.toMatchObject({
      ok: false,
      code: 'CHUNK_OUT_OF_RANGE',
    });
  });

  it('reports PACKAGE_UNREADABLE when evidence.json is missing or malformed', async () => {
    const missing = path.join(root, 'no-evidence');
    await mkdir(missing, { recursive: true });
    await expect(loadPackagePrompt(missing, 1)).resolves.toMatchObject({
      ok: false,
      code: 'PACKAGE_UNREADABLE',
    });
    const malformed = await writePackage({ 'evidence.json': '{nope' });
    await expect(loadPackagePrompt(malformed, 1)).resolves.toMatchObject({
      ok: false,
      code: 'PACKAGE_UNREADABLE',
    });
    const badChunks = await writePackage({
      'evidence.json': JSON.stringify({
        schemaVersion: 1,
        cues: [],
        chunks: [{}],
      }),
    });
    await expect(loadPackagePrompt(badChunks, 1)).resolves.toMatchObject({
      ok: false,
      code: 'PACKAGE_UNREADABLE',
    });
  });

  it('reports PACKAGE_UNREADABLE when source.json is missing or malformed', async () => {
    const packageDir = await writePackage({
      'evidence.json': validEvidence,
      'source.json': '{}',
    });
    await rm(path.join(packageDir, 'source.json'));
    await expect(loadPackagePrompt(packageDir, 1)).resolves.toMatchObject({
      ok: false,
      code: 'PACKAGE_UNREADABLE',
    });
    await writeFile(path.join(packageDir, 'source.json'), '{nope', 'utf8');
    await expect(loadPackagePrompt(packageDir, 1)).resolves.toMatchObject({
      ok: false,
      code: 'PACKAGE_UNREADABLE',
    });
  });
});
