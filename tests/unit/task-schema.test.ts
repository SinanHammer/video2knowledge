import { describe, expect, it } from 'vitest';
import {
  TASK_STAGE_NAMES,
  toTaskSummary,
  type TaskRecord,
  type TaskStageStatus,
  type TaskVideoMetadata,
} from '../../src/shared/task-schema.js';

function makeTask(
  statuses: TaskStageStatus[],
  overrides: Partial<TaskRecord> = {},
): TaskRecord {
  return {
    schemaVersion: 1,
    id: '20261227T180000-BV1KSKwzJEEV-p1',
    dedupeKey: 'https://www.bilibili.com/video/BV1KSKwzJEEV?p=1',
    source: {
      input: 'BV1KSKwzJEEV',
      canonicalUrl: 'https://www.bilibili.com/video/BV1KSKwzJEEV?p=1',
      bvid: 'BV1KSKwzJEEV',
      episodeNumber: 1,
      title: '原视频标题',
      uploader: 'UP主',
      durationSeconds: 120,
    },
    paths: {
      root: '20261227T180000-BV1KSKwzJEEV-p1',
      source: null,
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
    stages: TASK_STAGE_NAMES.map((name, index) => ({
      name,
      status: statuses[index] ?? 'pending',
      attempt: 0,
      code: null,
      message: null,
      retryAction: null,
      startedAt: null,
      finishedAt: null,
    })),
    artifacts: [],
    browser: { entryId: null, partitionKey: null, lastOpenedAt: null },
    result: { status: 'empty', userResultPath: null, validation: null },
    createdAt: '2026-12-27T10:00:00.000Z',
    updatedAt: '2026-12-27T10:00:00.000Z',
    ...overrides,
  };
}

const metadata: TaskVideoMetadata = {
  status: 'ok',
  fetchedAt: '2026-12-27T10:01:00.000Z',
  lastAttemptAt: '2026-12-27T10:01:00.000Z',
  errorCode: null,
  tid: 230,
  tidV2: 2096,
  mainCategory: '人工智能',
  subCategory: 'AI学习',
  tags: ['科技猎手', '人工智能'],
  uploader: '测试UP',
  publishedAt: '2026-12-01T00:00:00.000Z',
  durationSeconds: 120,
  stats: { views: 100, likes: 10, danmaku: 5 },
  description: '简介',
};

describe('task schema metadata contract', () => {
  it('derives the five aggregate summary statuses with running highest priority', () => {
    expect(
      toTaskSummary(
        makeTask([
          'running',
          'failed',
          'needs_user',
          'succeeded',
          'pending',
          'pending',
          'pending',
        ]),
      ).status,
    ).toBe('running');
    expect(
      toTaskSummary(
        makeTask([
          'succeeded',
          'failed',
          'needs_user',
          'succeeded',
          'pending',
          'pending',
          'pending',
        ]),
      ).status,
    ).toBe('failed');
    expect(
      toTaskSummary(
        makeTask([
          'succeeded',
          'succeeded',
          'needs_user',
          'succeeded',
          'pending',
          'pending',
          'pending',
        ]),
      ).status,
    ).toBe('needs_user');
    expect(
      toTaskSummary(makeTask(Array<TaskStageStatus>(7).fill('succeeded')))
        .status,
    ).toBe('completed');
    expect(toTaskSummary(makeTask([])).status).toBe('pending');
  });

  it('copies displayName and metadata without mutating the record', () => {
    const task = makeTask([], {
      displayName: '自定义名称',
      metadata,
    });
    const summary = toTaskSummary(task);

    expect(summary.displayName).toBe('自定义名称');
    expect(summary.metadata).toEqual(metadata);
    expect(summary.metadata).not.toBe(metadata);
    expect(summary.metadata?.tags).not.toBe(metadata.tags);
    expect(summary.metadata?.stats).not.toBe(metadata.stats);
    expect(task.displayName).toBe('自定义名称');
    expect(task.metadata).toBe(metadata);
  });

  it('deep clones cached metadata pages and keeps optional pages absent', () => {
    const withPages: TaskVideoMetadata = {
      ...metadata,
      pages: [
        { episodeNumber: 1, title: '第一讲', durationSeconds: 100 },
        { episodeNumber: 2, title: '第二讲', durationSeconds: 200 },
      ],
    };
    const task = makeTask([], { metadata: withPages });
    const summary = toTaskSummary(task);

    expect(summary.metadata?.pages).toEqual(withPages.pages);
    expect(summary.metadata?.pages).not.toBe(withPages.pages);
    expect(summary.metadata?.pages?.[0]).not.toBe(withPages.pages?.[0]);
    withPages.pages![0]!.title = '被篡改';
    expect(summary.metadata?.pages?.[0]?.title).toBe('第一讲');

    const withoutPages = toTaskSummary(makeTask([], { metadata }));
    expect(withoutPages.metadata?.pages).toBeUndefined();
    expect('pages' in (withoutPages.metadata ?? {})).toBe(false);
  });

  it('deep clones cached collection and preserves null and absent states', () => {
    const collection = {
      id: 1,
      title: '合集',
      sections: [
        {
          title: '第一季',
          episodes: [
            {
              bvid: 'BV1CQt365EzW',
              page: 1,
              title: '第一集',
              durationSeconds: 100,
            },
          ],
        },
      ],
    };
    const withCollection: TaskVideoMetadata = { ...metadata, collection };
    const summary = toTaskSummary(makeTask([], { metadata: withCollection }));
    expect(summary.metadata?.collection).toEqual(collection);
    expect(summary.metadata?.collection).not.toBe(collection);
    expect(summary.metadata?.collection?.sections).not.toBe(
      collection.sections,
    );
    expect(summary.metadata?.collection?.sections[0]).not.toBe(
      collection.sections[0],
    );
    expect(summary.metadata?.collection?.sections[0]?.episodes[0]).not.toBe(
      collection.sections[0]?.episodes[0],
    );
    collection.sections[0]!.episodes[0]!.title = '被篡改';
    expect(summary.metadata?.collection?.sections[0]?.episodes[0]?.title).toBe(
      '第一集',
    );

    const nullCollection = toTaskSummary(
      makeTask([], { metadata: { ...metadata, collection: null } }),
    );
    expect(nullCollection.metadata?.collection).toBeNull();
    expect('collection' in (nullCollection.metadata ?? {})).toBe(true);

    const absent = toTaskSummary(makeTask([], { metadata }));
    expect('collection' in (absent.metadata ?? {})).toBe(false);
  });

  it('omits empty displayName and missing metadata from summaries', () => {
    const legacy = makeTask([], { displayName: '' });
    const summary = toTaskSummary(legacy);

    expect('displayName' in summary).toBe(false);
    expect('metadata' in summary).toBe(false);
  });

  it('exposes a non-empty source.videoTitle on summaries', () => {
    const task = makeTask([], {});
    task.source.videoTitle = '父视频标题';
    const summary = toTaskSummary(task);

    expect(summary.videoTitle).toBe('父视频标题');
    expect('videoTitle' in toTaskSummary(makeTask([], {}))).toBe(false);
  });

  it('omits empty or blank source.videoTitle from summaries', () => {
    const empty = makeTask([], {});
    empty.source.videoTitle = '';
    const blank = makeTask([], {});
    blank.source.videoTitle = '   ';

    expect('videoTitle' in toTaskSummary(empty)).toBe(false);
    expect('videoTitle' in toTaskSummary(blank)).toBe(false);
  });
});
