import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PROCESSING_RULES_DIR_ENV,
  buildPackage,
  computeEvidenceFingerprint,
  renderChunkMarkdown,
  resolveDefaultSkillResourcesDir,
  verifyPackage,
} from '../../src/pipeline/evidence-package.js';
import {
  buildEvidence,
  parseSrt,
} from '../../src/pipeline/subtitle-processor.js';
import {
  PACKAGE_RULES_VERSION,
  PACKAGE_SKILL_FILES,
  packageFileList,
} from '../../src/shared/evidence-contracts.js';
import type { SubtitleSelection } from '../../src/shared/evidence-contracts.js';
import type { TaskRecord } from '../../src/shared/task-schema.js';

function makeTask(): TaskRecord {
  return {
    schemaVersion: 1,
    id: '20261224T120000-BV1abc-p1',
    dedupeKey: 'https://www.bilibili.com/video/BV1abc?p=1',
    source: {
      input: 'BV1abc',
      canonicalUrl: 'https://www.bilibili.com/video/BV1abc?p=1',
      bvid: 'BV1abc',
      episodeNumber: 1,
      title: '测试视频',
      uploader: 'UP',
      durationSeconds: 2400,
    },
    paths: {
      root: 'tasks',
      source: 'source/attempt-001',
      package: null,
      notes: null,
      result: null,
      video: null,
      subtitle: null,
      finalNote: null,
    },
    subtitle: {
      path: null,
      language: null,
      subtitleType: null,
      cueCount: 0,
      coveredSeconds: 0,
    },
    package: { revision: 0, evidenceSha256: null, generatedAt: null },
    stages: [],
    artifacts: [],
    browser: { entryId: null, partitionKey: null, lastOpenedAt: null },
    result: { status: 'empty', userResultPath: null, validation: null },
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  };
}

const SELECTION: SubtitleSelection = {
  candidate: {
    relativePath: 'zh.human.srt',
    fileName: 'zh.human.srt',
    registered: false,
    language: 'zh',
    subtitleType: 'human',
    sha256: 'a'.repeat(64),
    sizeBytes: 42,
  },
  path: '/tmp/zh.human.srt',
};

async function generateInto(dir: string, srtContent: string) {
  const parsed = parseSrt(srtContent, 1, 'human');
  if (!parsed.ok) throw new Error('fixture SRT invalid');
  const chunks = buildEvidence(parsed.value.cues);
  const task = makeTask();
  const fingerprint = computeEvidenceFingerprint({
    task,
    selection: SELECTION,
    cues: parsed.value.cues,
    chunks,
  });
  const stagingDir = path.join(dir, 'package-next-1000');
  const built = await buildPackage({
    taskDir: dir,
    stagingDir,
    task,
    selection: SELECTION,
    cues: parsed.value.cues,
    chunks,
    evidenceSha256: fingerprint,
    packageRevision: 1,
    generatedAt: '2026-12-24T00:00:00.000Z',
  });
  return { built, chunks, fingerprint, stagingDir, cues: parsed.value.cues };
}

describe('evidence package', () => {
  it('generates seven fixed files with valid source/evidence JSON and verifies hashes', async () => {
    const dir = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-pkg-'),
    );
    try {
      const srt = `1\n00:00:00,000 --> 00:00:03,000\n第一条\n\n2\n00:10:02,000 --> 00:10:05,000\n第二条\n`;
      const { built, chunks, stagingDir } = await generateInto(dir, srt);
      expect(built.ok).toBe(true);
      if (!built.ok) return;
      expect(built.value.files.map((entry) => entry.fileName).sort()).toEqual(
        packageFileList(chunks).sort(),
      );
      const source = JSON.parse(
        await fs.readFile(path.join(stagingDir, 'source.json'), 'utf8'),
      );
      expect(source).toMatchObject({
        bvid: 'BV1abc',
        episodeNumber: 1,
        title: '测试视频',
        uploader: 'UP',
        subtitlePath: 'zh.human.srt',
        subtitleType: 'human',
        language: 'zh',
        packageRevision: 1,
        rulesVersion: PACKAGE_RULES_VERSION,
      });
      expect(source.rulesVersion).toBe('1.2.0');
      for (const relativePath of PACKAGE_SKILL_FILES) {
        const segments = relativePath.split('/');
        const packaged = await fs.readFile(path.join(stagingDir, ...segments));
        const resource = await fs.readFile(
          path.join('resources', 'processing-rules', ...segments),
        );
        expect(packaged.equals(resource), relativePath).toBe(true);
      }
      const instructions = await fs.readFile(
        path.join(stagingDir, 'instructions.md'),
        'utf8',
      );
      expect(instructions).toContain('知识加工规范');
      expect(instructions).not.toContain('python');
      const template = await fs.readFile(
        path.join(stagingDir, 'output-template.md'),
        'utf8',
      );
      expect(template).toContain('## 通用内容总结');
      expect(template).toContain('## 专业知识分析');
      expect(template).toContain('## 输入与覆盖说明');
      const checklist = await fs.readFile(
        path.join(stagingDir, 'checklist.md'),
        'utf8',
      );
      expect(checklist).toContain('完成自检清单');
      const evidence = JSON.parse(
        await fs.readFile(path.join(stagingDir, 'evidence.json'), 'utf8'),
      );
      expect(evidence.schemaVersion).toBe(1);
      expect(evidence.cues[0]).toMatchObject({
        id: 'T01-000001',
        text: '第一条',
        subtitleType: 'human',
      });
      expect(evidence.chunks).toEqual(chunks);
      const verified = await verifyPackage(stagingDir);
      expect(verified.ok).toBe(true);
      if (verified.ok) {
        expect(verified.value).toEqual(built.value.files);
      }
      await fs.rm(path.join(stagingDir, 'checklist.md'));
      expect(await verifyPackage(stagingDir)).toMatchObject({
        ok: false,
        error: { code: 'PACKAGE_VERIFY_FAILED' },
      });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('detects tampered package contents against the expected SHA-256 manifest', async () => {
    const dir = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-pkg-'),
    );
    try {
      const srt = '1\n00:00:00,000 --> 00:00:03,000\n第一条\n';
      const { built, chunks, stagingDir } = await generateInto(dir, srt);
      expect(built.ok).toBe(true);
      if (!built.ok) return;
      expect(
        await verifyPackage(stagingDir, chunks, built.value.files),
      ).toMatchObject({ ok: true });
      await fs.writeFile(path.join(stagingDir, 'README.md'), 'tampered\n');
      expect(await verifyPackage(stagingDir)).toMatchObject({ ok: true });
      expect(
        await verifyPackage(stagingDir, chunks, built.value.files),
      ).toMatchObject({
        ok: false,
        error: { code: 'PACKAGE_VERIFY_FAILED' },
      });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects unexpected files inside evidence, references and scripts subdirectories', async () => {
    const dir = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-pkg-'),
    );
    try {
      const { built, stagingDir } = await generateInto(
        dir,
        '1\n00:00:00,000 --> 00:00:03,000\n第一条\n',
      );
      expect(built.ok).toBe(true);
      if (!built.ok) return;
      expect(await verifyPackage(stagingDir)).toMatchObject({ ok: true });
      for (const extra of [
        'evidence/extra.md',
        'references/extra.md',
        'scripts/extra.py',
      ]) {
        const segments = extra.split('/');
        await fs.writeFile(path.join(stagingDir, ...segments), 'x');
        expect(await verifyPackage(stagingDir), extra).toMatchObject({
          ok: false,
          error: { code: 'PACKAGE_VERIFY_FAILED' },
        });
        await fs.rm(path.join(stagingDir, ...segments));
      }
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('renders untrusted cue lines as one escaped line per cue', () => {
    const chunk = {
      id: 'CHUNK-001',
      startSeconds: 0,
      endSeconds: 600,
      cueIds: ['T01-000001'],
    };
    const cues = [
      {
        id: 'T01-000001',
        startSeconds: 0,
        endSeconds: 3,
        text: 'safe\n- [T01-000099] 00:10:00 --> 00:10:03 <script>#`[x]',
        subtitleType: 'human' as const,
      },
    ];
    const markdown = renderChunkMarkdown(chunk, cues);
    const body = markdown.split('\n').filter((line) => line.startsWith('- '));
    expect(body).toHaveLength(1);
    expect(body[0]).not.toContain('- [T01-000099]');
    expect(body[0]).toContain('&lt;script&gt;');
    expect(body[0]).toContain('\\[T01-000099\\]');
  });

  it('writes optional source.videoTitle for non-empty titles without changing the fingerprint', async () => {
    const dir = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-pkg-'),
    );
    try {
      const parsed = parseSrt(
        '1\n00:00:00,000 --> 00:00:03,000\n第一条\n',
        1,
        'human',
      );
      if (!parsed.ok) return;
      const cues = parsed.value.cues;
      const chunks = buildEvidence(cues);
      const baseTask = makeTask();
      const withVideoTitle: TaskRecord = {
        ...baseTask,
        source: { ...baseTask.source, videoTitle: '  父视频标题  ' },
      };
      const baseFingerprint = computeEvidenceFingerprint({
        task: baseTask,
        selection: SELECTION,
        cues,
        chunks,
      });
      const videoTitleFingerprint = computeEvidenceFingerprint({
        task: withVideoTitle,
        selection: SELECTION,
        cues,
        chunks,
      });
      expect(videoTitleFingerprint).toBe(baseFingerprint);
      expect(PACKAGE_RULES_VERSION).toBe('1.2.0');

      const setup = async (
        name: string,
        task: TaskRecord,
      ): Promise<Record<string, unknown>> => {
        const stagingDir = path.join(dir, name);
        const built = await buildPackage({
          taskDir: dir,
          stagingDir,
          task,
          selection: SELECTION,
          cues,
          chunks,
          evidenceSha256: baseFingerprint,
          packageRevision: 1,
          generatedAt: '2026-12-24T00:00:00.000Z',
        });
        expect(built.ok).toBe(true);
        return JSON.parse(
          await fs.readFile(path.join(stagingDir, 'source.json'), 'utf8'),
        ) as Record<string, unknown>;
      };

      const withTitle = await setup('package-next-1001', withVideoTitle);
      expect(withTitle.videoTitle).toBe('  父视频标题  ');
      expect(withTitle.rulesVersion).toBe('1.2.0');

      const legacy = await setup('package-next-1002', baseTask);
      expect('videoTitle' in legacy).toBe(false);

      const blank = await setup('package-next-1003', {
        ...baseTask,
        source: { ...baseTask.source, videoTitle: '   ' },
      });
      expect('videoTitle' in blank).toBe(false);

      const sameTitle = await setup('package-next-1004', {
        ...baseTask,
        source: { ...baseTask.source, videoTitle: baseTask.source.title },
      });
      expect(sameTitle.videoTitle).toBe(baseTask.source.title);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('fingerprint covers rules, metadata, cues and chunks but not generatedAt', async () => {
    const dir = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-pkg-'),
    );
    try {
      const { built, fingerprint, chunks, cues } = await generateInto(
        dir,
        '1\n00:00:00,000 --> 00:00:03,000\n第一条\n',
      );
      expect(built.ok).toBe(true);
      expect(fingerprint).toMatch(/^[0-9a-f]{64}$/);
      const task = makeTask();
      const again = computeEvidenceFingerprint({
        task,
        selection: SELECTION,
        cues,
        chunks,
      });
      expect(again).toBe(fingerprint);
      const changed = computeEvidenceFingerprint({
        rulesVersion: '2.0.0',
        task,
        selection: SELECTION,
        cues,
        chunks,
      });
      expect(changed).not.toBe(fingerprint);
      const changedTitle = computeEvidenceFingerprint({
        task: { ...task, source: { ...task.source, title: '新标题' } },
        selection: SELECTION,
        cues,
        chunks,
      });
      expect(changedTitle).not.toBe(fingerprint);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('honors the configured rules directory and does not silently fall back when it is incomplete', async () => {
    const previous = process.env[PROCESSING_RULES_DIR_ENV];
    const dir = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-rules-env-'),
    );
    const configured = path.join(dir, 'missing-rules');
    try {
      process.env[PROCESSING_RULES_DIR_ENV] = configured;
      expect(resolveDefaultSkillResourcesDir()).toBe(configured);
      const { built } = await generateInto(
        dir,
        '1\n00:00:00,000 --> 00:00:03,000\n第一条\n',
      );
      expect(built.ok).toBe(false);
      if (built.ok) return;
      expect(built.error.code).toBe('PACKAGE_WRITE_FAILED');
    } finally {
      if (previous === undefined) {
        delete process.env[PROCESSING_RULES_DIR_ENV];
      } else {
        process.env[PROCESSING_RULES_DIR_ENV] = previous;
      }
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('meets the 40-minute 5000-cue performance budget (<=120s)', async () => {
    const fixture = path.join(
      'tests',
      'fixtures',
      'srt',
      'large-40min-5000cues.srt',
    );
    const content = await fs.readFile(fixture, 'utf8');
    const start = Date.now();
    const parsed = parseSrt(content, 1, 'human');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.cues).toHaveLength(5000);
    expect(parsed.value.coveredSeconds).toBeLessThanOrEqual(2400);
    const chunks = buildEvidence(parsed.value.cues);
    const task = makeTask();
    const fingerprint = computeEvidenceFingerprint({
      task,
      selection: SELECTION,
      cues: parsed.value.cues,
      chunks,
    });
    const dir = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-perf-'),
    );
    try {
      const built = await buildPackage({
        taskDir: dir,
        stagingDir: path.join(dir, 'package-next-1000'),
        task,
        selection: SELECTION,
        cues: parsed.value.cues,
        chunks,
        evidenceSha256: fingerprint,
        packageRevision: 1,
        generatedAt: '2026-12-24T00:00:00.000Z',
      });
      expect(built.ok).toBe(true);
      if (!built.ok) return;
      const verified = await verifyPackage(
        path.join(dir, 'package-next-1000'),
        chunks,
      );
      expect(verified.ok).toBe(true);
      const elapsedMs = Date.now() - start;
      console.log(`[perf] 40min/5000cues parse+build+verify: ${elapsedMs}ms`);
      expect(elapsedMs).toBeLessThanOrEqual(120_000);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
