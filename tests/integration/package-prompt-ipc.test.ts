import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../../src/pipeline/settings-store.js';
import { TaskStore } from '../../src/pipeline/task-store.js';
import { TaskOrchestration } from '../../src/main/task-orchestration.js';
import { getDownloadError } from '../../src/shared/download-contracts.js';
import type { Bili23WorkerEvent } from '../../src/shared/download-contracts.js';

interface RegisteredHandler {
  channel: string;
  listener: (
    event: { senderFrame: { origin: string } },
    ...args: unknown[]
  ) => Promise<unknown>;
}

const TRUSTED_ORIGIN = 'app://video2knowledge';
const TASK_ID = '20261227T120000-BV1GJ411x7h7-p1';

async function writeTaskFixture(root: string): Promise<void> {
  const taskDir = path.join(root, TASK_ID);
  await mkdir(path.join(taskDir, 'package', 'evidence'), {
    recursive: true,
  });
  const task = {
    schemaVersion: 1,
    id: TASK_ID,
    dedupeKey: 'dedupe',
    source: {
      input: 'https://www.bilibili.com/video/BV1GJ411x7h7?p=1',
      canonicalUrl: 'https://www.bilibili.com/video/BV1GJ411x7h7?p=1',
      bvid: 'BV1GJ411x7h7',
      episodeNumber: 1,
      title: '示例',
      uploader: 'UP',
      durationSeconds: 100,
    },
    paths: {
      root: taskDir,
      source: null,
      package: 'package',
      notes: null,
      result: null,
      video: null,
      subtitle: null,
      finalNote: null,
    },
    subtitle: {
      path: null,
      language: 'zh',
      subtitleType: 'ai',
      cueCount: 2,
      coveredSeconds: 20,
    },
    package: { revision: 1, evidenceSha256: null, generatedAt: null },
    stages: [],
    artifacts: [],
    browser: { entryId: null, partitionKey: null, lastOpenedAt: null },
    result: { status: 'empty', userResultPath: null, validation: null },
    createdAt: '2026-12-27T12:00:00.000Z',
    updatedAt: '2026-12-27T12:00:00.000Z',
  };
  await writeFile(
    path.join(taskDir, 'task.json'),
    JSON.stringify(task, null, 2),
    'utf8',
  );
  await writeFile(
    path.join(taskDir, 'package', 'evidence.json'),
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
        {
          id: 'CHUNK-002',
          startSeconds: 10,
          endSeconds: 20,
          cueIds: ['T01-000002'],
        },
      ],
    }),
    'utf8',
  );
  await writeFile(
    path.join(taskDir, 'package', 'instructions.md'),
    '# 处理规则\n\n## 1. 任务与证据边界',
    'utf8',
  );
  await writeFile(
    path.join(taskDir, 'package', 'output-template.md'),
    '# 视频标题｜知识总结\n\n## 通用内容总结\n\n## 专业知识分析\n\n## 输入与覆盖说明',
    'utf8',
  );
  await writeFile(
    path.join(taskDir, 'package', 'checklist.md'),
    '# 完成自检清单（输出前逐条检查）\n\n- [ ] 已核对证据',
    'utf8',
  );
  await writeFile(
    path.join(taskDir, 'package', 'source.json'),
    JSON.stringify({
      bvid: 'BV1GJ411x7h7',
      episodeNumber: 1,
      title: '示例',
      uploader: 'UP',
      subtitleType: 'ai',
      language: 'zh',
      packageRevision: 1,
      rulesVersion: '1.1.0',
    }),
    'utf8',
  );
  await writeFile(
    path.join(taskDir, 'package', 'evidence', 'CHUNK-001.md'),
    '# CHUNK-001\n\n- [T01-000001] 00:00:00 --> 00:00:05 示例字幕一\n',
    'utf8',
  );
  await writeFile(
    path.join(taskDir, 'package', 'evidence', 'CHUNK-002.md'),
    '# CHUNK-002\n\n- [T01-000002] 00:00:05 --> 00:00:10 示例字幕二\n',
    'utf8',
  );
}

describe('package prompt and clipboard channels', () => {
  let directory: string;
  let handlers: Map<string, RegisteredHandler['listener']>;
  let clipboardWrites: string[];

  beforeEach(async () => {
    directory = await mkdtemp(
      path.join(process.env.TEMP ?? '/tmp', 'video2knowledge-prompt-'),
    );
    handlers = new Map();
    clipboardWrites = [];
    const settingsStore = new SettingsStore(
      path.join(directory, 'settings.json'),
    );
    const taskRoot = path.join(directory, 'tasks');
    await settingsStore.saveTaskRoot(taskRoot);
    await writeTaskFixture(taskRoot);
    const taskStore = new TaskStore(taskRoot);
    const orchestration = new TaskOrchestration({
      taskStore,
      runJob: async (request): Promise<Bili23WorkerEvent> => ({
        jobId: request.jobId,
        kind: 'done',
        ok: false,
        error: getDownloadError('NETWORK_ERROR')!,
        artifacts: [],
      }),
    });
    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    registerLocalIpc({
      ipcMain: {
        handle: (channel, listener) => {
          handlers.set(channel, listener);
        },
      },
      settingsStore,
      taskStore,
      taskOrchestration: orchestration,
      chooseDirectory: async () => ({ canceled: true, filePaths: [] }),
      allowedOrigins: [TRUSTED_ORIGIN],
      clipboard: {
        writeText: (text: string) => {
          clipboardWrites.push(text);
        },
      },
    });
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  const call = (
    channel: string,
    origin: string,
    ...args: unknown[]
  ): Promise<unknown> => {
    const handler = handlers.get(channel);
    if (!handler) {
      throw new Error(`channel not registered: ${channel}`);
    }
    return handler({ senderFrame: { origin } }, ...args);
  };

  it('returns the composed prompt and writes it to the clipboard for a valid chunk', async () => {
    const result = (await call(
      'packagePrompt:get',
      TRUSTED_ORIGIN,
      TASK_ID,
      1,
    )) as { ok: boolean };
    expect(result).toMatchObject({
      ok: true,
      chunkId: 'CHUNK-001',
      chunkCount: 2,
    });
    if (!('prompt' in result) || typeof result.prompt !== 'string') {
      throw new Error('missing prompt');
    }
    expect(result.prompt).toContain('# 处理规则');
    expect(result.prompt).toContain('## 通用内容总结');
    expect(result.prompt).toContain('## 专业知识分析');
    expect(result.prompt).toContain('## 输入与覆盖说明');
    expect(result.prompt).toContain('# 自检清单（输出前逐条检查）');
    expect(result.prompt).toContain('- [ ] 已核对证据');
    expect(result.prompt).toContain('- 标题：示例');
    expect(result.prompt).toContain('规则版本 1.1.0');
    expect(result.prompt).toContain('第 1/2 块：CHUNK-001');
    expect(result.prompt).toContain(
      '- [T01-000001] 00:00:00 --> 00:00:05 示例字幕一',
    );
    await expect(
      call('clipboard:write', TRUSTED_ORIGIN, result.prompt),
    ).resolves.toEqual({ ok: true });
    expect(clipboardWrites).toEqual([result.prompt]);
  });

  it('rejects untrusted senders on both channels', async () => {
    await expect(
      call('packagePrompt:get', 'https://chat.deepseek.com', TASK_ID, 1),
    ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
    await expect(
      call('clipboard:write', 'https://chat.deepseek.com', 'text'),
    ).resolves.toEqual({ ok: false, code: 'UNTRUSTED_SENDER' });
    expect(clipboardWrites).toHaveLength(0);
  });

  it('validates arguments and package state', async () => {
    await expect(
      call('packagePrompt:get', TRUSTED_ORIGIN, 'bad-id', 1),
    ).resolves.toMatchObject({ ok: false, code: 'INVALID_TASK_ID' });
    await expect(
      call('packagePrompt:get', TRUSTED_ORIGIN, TASK_ID, 0),
    ).resolves.toMatchObject({ ok: false, code: 'INVALID_CHUNK' });
    await expect(
      call('packagePrompt:get', TRUSTED_ORIGIN, TASK_ID, 3),
    ).resolves.toMatchObject({ ok: false, code: 'CHUNK_OUT_OF_RANGE' });
    await expect(
      call(
        'packagePrompt:get',
        TRUSTED_ORIGIN,
        '20261227T120000-BV0000000000-p1',
        1,
      ),
    ).resolves.toMatchObject({ ok: false, code: 'TASK_NOT_FOUND' });
    await expect(
      call('packagePrompt:get', TRUSTED_ORIGIN, TASK_ID, '1'),
    ).resolves.toMatchObject({ ok: false, code: 'INVALID_CHUNK' });
  });

  it('writes trusted clipboard text', async () => {
    await expect(
      call('clipboard:write', TRUSTED_ORIGIN, 'PROMPT'),
    ).resolves.toEqual({ ok: true });
    expect(clipboardWrites).toEqual(['PROMPT']);
  });

  it('rejects invalid, oversized clipboard payloads and missing clipboard', async () => {
    await expect(
      call('clipboard:write', TRUSTED_ORIGIN, 42),
    ).resolves.toMatchObject({ ok: false, code: 'CLIPBOARD_INVALID' });
    await expect(
      call('clipboard:write', TRUSTED_ORIGIN, 'x'.repeat(1_000_001)),
    ).resolves.toMatchObject({ ok: false, code: 'CLIPBOARD_TOO_LARGE' });
    expect(clipboardWrites).toHaveLength(0);

    const { registerLocalIpc } = await import('../../src/main/ipc.js');
    const handlersWithoutClipboard = new Map<
      string,
      RegisteredHandler['listener']
    >();
    const settingsStore = new SettingsStore(
      path.join(directory, 'settings.json'),
    );
    const taskStore = new TaskStore(path.join(directory, 'tasks'));
    const orchestration = new TaskOrchestration({
      taskStore,
      runJob: async (request): Promise<Bili23WorkerEvent> => ({
        jobId: request.jobId,
        kind: 'done',
        ok: false,
        error: getDownloadError('NETWORK_ERROR')!,
        artifacts: [],
      }),
    });
    registerLocalIpc({
      ipcMain: {
        handle: (channel, listener) => {
          handlersWithoutClipboard.set(channel, listener);
        },
      },
      settingsStore,
      taskStore,
      taskOrchestration: orchestration,
      chooseDirectory: async () => ({ canceled: true, filePaths: [] }),
      allowedOrigins: [TRUSTED_ORIGIN],
    });
    const handler = handlersWithoutClipboard.get('clipboard:write')!;
    await expect(
      handler({ senderFrame: { origin: TRUSTED_ORIGIN } }, 'PROMPT'),
    ).resolves.toMatchObject({ ok: false, code: 'CLIPBOARD_UNAVAILABLE' });
  });
});
