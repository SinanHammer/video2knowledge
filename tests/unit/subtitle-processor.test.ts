import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildEvidence,
  cueId,
  discoverSubtitles,
  formatTimestamp,
  parseSrt,
  resolveSelection,
  selectSubtitle,
} from '../../src/pipeline/subtitle-processor.js';
import type { SubtitleCandidate } from '../../src/shared/evidence-contracts.js';
import type { TaskRecord } from '../../src/shared/task-schema.js';

function makeTask(attempt = 'attempt-001'): TaskRecord {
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
      source: `source/${attempt}`,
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

function candidate(
  fileName: string,
  language: string | null,
  subtitleType: SubtitleCandidate['subtitleType'],
  registered = false,
): SubtitleCandidate {
  return {
    relativePath: fileName,
    fileName,
    registered,
    language,
    subtitleType,
    sha256: 'a'.repeat(64),
    sizeBytes: 10,
  };
}

const SAMPLE_SRT = `1
00:00:00,000 --> 00:00:03,500
第一行
第二行

2
00:00:05,000 --> 00:00:07,000
第二条
`;

describe('subtitle processor', () => {
  it('parses SRT into ordered cues with continuous cue IDs and coveredSeconds', () => {
    const result = parseSrt(SAMPLE_SRT, 2, 'human');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.cues).toHaveLength(2);
    expect(result.value.cues[0]).toEqual({
      id: 'T02-000001',
      startSeconds: 0,
      endSeconds: 3.5,
      text: '第一行\n第二行',
      subtitleType: 'human',
    });
    expect(result.value.cues[1]?.id).toBe('T02-000002');
    expect(result.value.coveredSeconds).toBe(7);
    expect(formatTimestamp(3.5)).toBe('00:00:03,500');
    expect(cueId(1, 12)).toBe('T01-000012');
  });

  it('sorts cues by start seconds while preserving file order on ties', () => {
    const srt = `1
00:00:10,000 --> 00:00:12,000
later

2
00:00:00,000 --> 00:00:02,000
first-a

3
00:00:00,000 --> 00:00:03,000
first-b
`;
    const result = parseSrt(srt, 1);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.cues.map((cue) => cue.text)).toEqual([
      'first-a',
      'first-b',
      'later',
    ]);
    expect(result.value.cues.map((cue) => cue.id)).toEqual([
      'T01-000001',
      'T01-000002',
      'T01-000003',
    ]);
  });

  it('rejects empty or malformed SRT with SUBTITLE_INVALID_FORMAT', () => {
    expect(parseSrt('', 1)).toMatchObject({
      ok: false,
      error: { code: 'SUBTITLE_INVALID_FORMAT' },
    });
    expect(parseSrt('1\n00:00:00,000 -> 00:00:01,000\nhi', 1)).toMatchObject({
      ok: false,
      error: { code: 'SUBTITLE_INVALID_FORMAT' },
    });
    expect(parseSrt('1\n00:00:05,000 --> 00:00:03,000\nhi', 1)).toMatchObject({
      ok: false,
      error: { code: 'SUBTITLE_INVALID_FORMAT' },
    });
  });

  it('selects Chinese human then Chinese AI then explicit language', () => {
    const zhHuman = candidate('zh.human.srt', 'zh', 'human');
    const zhAi = candidate('zh.ai.srt', 'zh', 'ai');
    const enHuman = candidate('en.human.srt', 'en', 'human');
    expect(selectSubtitle([zhAi, enHuman, zhHuman], 'en')).toMatchObject({
      ok: true,
      value: zhHuman,
    });
    expect(selectSubtitle([zhAi, enHuman], 'en')).toMatchObject({
      ok: true,
      value: zhAi,
    });
    expect(selectSubtitle([enHuman], 'en')).toMatchObject({
      ok: true,
      value: enHuman,
    });
    expect(selectSubtitle([enHuman], 'auto')).toMatchObject({
      ok: false,
      error: { code: 'SUBTITLE_NO_AVAILABLE' },
    });
    expect(selectSubtitle([], 'zh')).toMatchObject({
      ok: false,
      error: { code: 'SUBTITLE_NO_TRACKS' },
    });
    expect(selectSubtitle([], 'auto')).toMatchObject({
      ok: false,
      error: { code: 'SUBTITLE_NO_TRACKS' },
    });
  });

  it('builds non-empty 600-second evidence chunks with full cue coverage', () => {
    const cues = [
      {
        id: 'T01-000001',
        startSeconds: 0,
        endSeconds: 3,
        text: 'a',
        subtitleType: 'human' as const,
      },
      {
        id: 'T01-000002',
        startSeconds: 599,
        endSeconds: 601,
        text: 'b',
        subtitleType: 'human' as const,
      },
      {
        id: 'T01-000003',
        startSeconds: 1250,
        endSeconds: 1255,
        text: 'c',
        subtitleType: 'human' as const,
      },
    ];
    const chunks = buildEvidence(cues);
    expect(chunks).toEqual([
      {
        id: 'CHUNK-001',
        startSeconds: 0,
        endSeconds: 600,
        cueIds: ['T01-000001', 'T01-000002'],
      },
      {
        id: 'CHUNK-002',
        startSeconds: 1250,
        endSeconds: 1800,
        cueIds: ['T01-000003'],
      },
    ]);
    expect(chunks.flatMap((chunk) => chunk.cueIds).sort()).toEqual(
      cues.map((cue) => cue.id).sort(),
    );
  });

  it('discovers only current attempt SRTs including user-placed ones and rejects escaping paths', async () => {
    const root = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-sub-'),
    );
    try {
      const taskDir = path.join(root, 'T');
      const current = path.join(taskDir, 'source', 'attempt-002');
      const old = path.join(taskDir, 'source', 'attempt-001');
      await fs.mkdir(path.join(current, 'nested'), { recursive: true });
      await fs.mkdir(old, { recursive: true });
      await fs.writeFile(path.join(current, 'zh.human.srt'), SAMPLE_SRT);
      await fs.writeFile(path.join(current, 'nested', 'zh.ai.srt'), SAMPLE_SRT);
      await fs.writeFile(path.join(old, 'zh.human.srt'), SAMPLE_SRT);
      await fs.writeFile(path.join(root, 'outside.srt'), SAMPLE_SRT);

      const task = makeTask('attempt-002');
      task.artifacts.push({
        path: '../attempt-001/zh.human.srt',
        kind: 'subtitle',
        sizeBytes: 10,
        sha256: 'b'.repeat(64),
        lifecycle: 'current',
      });
      const discovered = await discoverSubtitles({
        taskDir,
        attemptDirName: 'attempt-002',
        task,
      });
      expect(discovered.ok).toBe(true);
      if (!discovered.ok) return;
      expect(discovered.value.map((item) => item.relativePath).sort()).toEqual([
        'nested/zh.ai.srt',
        'zh.human.srt',
      ]);
      expect(discovered.value.every((item) => item.registered === false)).toBe(
        true,
      );

      const selected = selectSubtitle(discovered.value, 'zh');
      expect(selected.ok).toBe(true);
      if (!selected.ok) return;
      expect(selected.value.fileName).toBe('zh.human.srt');
      expect(
        resolveSelection(taskDir, 'attempt-002', selected.value).path,
      ).toBe(path.join(current, 'zh.human.srt'));
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('infers language and type per candidate without leaking .nfo or track haystacks', async () => {
    const root = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-sub-'),
    );
    try {
      const taskDir = path.join(root, 'T');
      const attempt = path.join(taskDir, 'source', 'attempt-001');
      await fs.mkdir(attempt, { recursive: true });
      await fs.writeFile(path.join(attempt, 'zh.human.srt'), SAMPLE_SRT);
      await fs.writeFile(path.join(attempt, 'en.human.srt'), SAMPLE_SRT);
      await fs.writeFile(path.join(attempt, 'funasr-zh.srt'), SAMPLE_SRT);
      await fs.writeFile(
        path.join(attempt, 'info.nfo'),
        '中文标题 main detail available AI',
      );
      const task = makeTask('attempt-001');
      const discovered = await discoverSubtitles({
        taskDir,
        attemptDirName: 'attempt-001',
        task,
        subtitleTracks: [
          { language: 'zh', type: 'human' },
          { language: 'en', type: 'ai' },
        ],
      });
      expect(discovered.ok).toBe(true);
      if (!discovered.ok) return;
      const byName = new Map(
        discovered.value.map((entry) => [entry.fileName, entry]),
      );
      expect(byName.get('zh.human.srt')).toMatchObject({
        language: 'zh',
        subtitleType: 'human',
      });
      expect(byName.get('en.human.srt')).toMatchObject({
        language: 'en',
        subtitleType: 'human',
      });
      expect(byName.get('funasr-zh.srt')).toMatchObject({
        language: 'zh',
        subtitleType: 'ai',
      });
      expect(selectSubtitle(discovered.value, 'en')).toMatchObject({
        ok: true,
        value: { fileName: 'zh.human.srt' },
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('skips unreadable unregistered SRT files and tolerates whitespace-only blank lines', async () => {
    const root = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-sub-'),
    );
    try {
      const taskDir = path.join(root, 'T');
      const attempt = path.join(taskDir, 'source', 'attempt-001');
      await fs.mkdir(attempt, { recursive: true });
      await fs.writeFile(path.join(attempt, 'zh.human.srt'), SAMPLE_SRT);
      await fs.mkdir(path.join(attempt, 'broken.srt'));
      const task = makeTask('attempt-001');
      const discovered = await discoverSubtitles({
        taskDir,
        attemptDirName: 'attempt-001',
        task,
      });
      expect(discovered.ok).toBe(true);
      if (!discovered.ok) return;
      expect(discovered.value.map((entry) => entry.fileName)).toEqual([
        'zh.human.srt',
      ]);
      const withSpaces =
        '1\n00:00:00,000 --> 00:00:01,000\na\n  \n2\n00:00:02,000 --> 00:00:03,000\nb\n';
      expect(parseSrt(withSpaces, 1, null)).toMatchObject({
        ok: true,
        value: { cues: [{ subtitleType: null }, { subtitleType: null }] },
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('validates registered subtitle SHA-256 against manifest', async () => {
    const root = await fs.mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'v2k-sub-'),
    );
    try {
      const taskDir = path.join(root, 'T');
      const attempt = path.join(taskDir, 'source', 'attempt-001');
      await fs.mkdir(attempt, { recursive: true });
      await fs.writeFile(path.join(attempt, 'zh.human.srt'), SAMPLE_SRT);
      const task = makeTask('attempt-001');
      task.artifacts.push({
        path: 'source/attempt-001/zh.human.srt',
        kind: 'subtitle',
        sizeBytes: SAMPLE_SRT.length,
        sha256: '0'.repeat(64),
        lifecycle: 'current',
      });
      const discovered = await discoverSubtitles({
        taskDir,
        attemptDirName: 'attempt-001',
        task,
      });
      expect(discovered).toMatchObject({
        ok: false,
        error: { code: 'SUBTITLE_UNREADABLE' },
      });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
