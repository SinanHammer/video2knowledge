import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  Bili23Client,
  defaultHashFile,
} from '../../src/external/bili23-client.js';
import type { Bili23ClientOptions } from '../../src/external/bili23-client.js';

const FIXTURE = path.resolve(
  process.cwd(),
  'tests/fixtures/bili23-fake/fake-bili23.mjs',
);

const PARSE_JSON = JSON.stringify({
  title: '测试视频',
  uploader: 'UP主',
  category: '科技',
  episodes: [
    { number: 1, title: 'P1', duration: 2400, bvid: 'BV12345678901', cid: 111 },
    { number: 2, title: 'P2', duration: 300, bvid: 'BV12345678901', cid: 222 },
  ],
});

interface TempContext {
  root: string;
  configDir: string;
}

let temp: TempContext;

beforeEach(async () => {
  temp = await createTempContext();
});

afterEach(async () => {
  await fs.rm(temp.root, { recursive: true, force: true });
});

async function createTempContext(): Promise<TempContext> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bili23-client-'));
  const configDir = path.join(root, 'config');
  await fs.mkdir(configDir, { recursive: true });
  return { root, configDir };
}

function createClient(
  overrides: Partial<Bili23ClientOptions> & {
    env?: Record<string, string>;
  } = {},
): Bili23Client {
  const { env, ...rest } = overrides;
  return new Bili23Client({
    command: process.execPath,
    argsPrefix: [FIXTURE],
    spawnEnv: {
      ...process.env,
      ...env,
      FAKE_CONFIG_PATH: path.join(temp.configDir, 'config.json'),
    },
    ...rest,
  });
}

describe('bili23 client', () => {
  describe('probeEnvironment', () => {
    it('records version and credential existence on success (spec R1: Version is recorded)', async () => {
      await fs.writeFile(
        path.join(temp.configDir, 'config.json'),
        '{}',
        'utf8',
      );
      const client = createClient();
      const result = await client.probeEnvironment();
      expect(result).toEqual({
        ok: true,
        version: '3.0.0',
        cookieConfigured: false,
      });
    });

    it('reports cookie.json existence without reading its content (spec R7: Credential file content is never read)', async () => {
      await fs.writeFile(
        path.join(temp.configDir, 'config.json'),
        '{}',
        'utf8',
      );
      await fs.writeFile(
        path.join(temp.configDir, 'cookie.json'),
        'TOPSECRET-COOKIE-CONTENT',
        'utf8',
      );
      const existenceCalls: string[] = [];
      const client = createClient({
        fileExists: async (target) => {
          existenceCalls.push(target);
          return true;
        },
      });
      const result = await client.probeEnvironment();
      expect(result).toEqual({
        ok: true,
        version: '3.0.0',
        cookieConfigured: true,
      });
      expect(existenceCalls).toEqual([
        path.join(temp.configDir, 'config.json'),
        path.join(temp.configDir, 'cookie.json'),
      ]);
      expect(JSON.stringify(result)).not.toContain('TOPSECRET');
    });

    it('initializes config.json through bili23 config set when it is missing', async () => {
      const configPath = path.join(temp.configDir, 'config.json');
      const existenceCalls: string[] = [];
      const client = createClient({
        fileExists: async (target) => {
          existenceCalls.push(target);
          return fs
            .access(target)
            .then(() => true)
            .catch(() => false);
        },
      });
      const result = await client.probeEnvironment();
      expect(result).toEqual({
        ok: true,
        version: '3.0.0',
        cookieConfigured: false,
      });
      expect(existenceCalls).toEqual([
        configPath,
        configPath,
        path.join(temp.configDir, 'cookie.json'),
      ]);
      expect(JSON.parse(await fs.readFile(configPath, 'utf8'))).toEqual({
        video_quality_id: 80,
      });
    });

    it('fails with CONFIG_ERROR when config.json cannot be initialized', async () => {
      const existenceCalls: string[] = [];
      const client = createClient({
        env: { FAKE_CONFIG_SET_NO_WRITE: '1' },
        fileExists: async (target) => {
          existenceCalls.push(target);
          return false;
        },
      });
      const result = await client.probeEnvironment();
      expect(result.ok).toBe(false);
      expect(existenceCalls).toEqual([
        path.join(temp.configDir, 'config.json'),
        path.join(temp.configDir, 'config.json'),
      ]);
      if (!result.ok) {
        expect(result.error.code).toBe('CONFIG_ERROR');
        expect(result.error.needsUser).toBe(false);
      }
    });

    it('fails with BILI23_NOT_FOUND when the CLI is missing (spec R1: CLI missing)', async () => {
      const client = new Bili23Client({
        command: 'definitely-not-a-real-bili23-binary',
        argsPrefix: [],
      });
      const result = await client.probeEnvironment();
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('BILI23_NOT_FOUND');
        expect(result.error.message.length).toBeGreaterThan(0);
      }
    });

    it('fails with BILI23_VERSION_UNKNOWN when version output does not match (spec R1)', async () => {
      const client = createClient({ env: { FAKE_VERSION: 'not-a-version' } });
      const result = await client.probeEnvironment();
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('BILI23_VERSION_UNKNOWN');
      }
    });
  });

  describe('WBI key sync', () => {
    it('writes WBI keys into config.json before parsing while preserving other fields', async () => {
      const configPath = path.join(temp.configDir, 'config.json');
      await fs.writeFile(
        configPath,
        JSON.stringify({ video_quality_id: 80, user_agent: 'agent' }, null, 2),
        'utf8',
      );
      let fetched = 0;
      const client = createClient({
        env: { FAKE_STDOUT: PARSE_JSON },
        fetchWbiKeys: async () => {
          fetched += 1;
          return { imgKey: 'img-key', subKey: 'sub-key' };
        },
      });
      const result = await client.parseLink(
        'https://www.bilibili.com/video/BV12345678901?p=2',
        2,
      );
      expect(result.ok).toBe(true);
      expect(fetched).toBe(1);
      expect(JSON.parse(await fs.readFile(configPath, 'utf8'))).toEqual({
        video_quality_id: 80,
        user_agent: 'agent',
        img_key: 'img-key',
        sub_key: 'sub-key',
      });
    });

    it('keeps parse working with existing config when WBI key fetch fails', async () => {
      const configPath = path.join(temp.configDir, 'config.json');
      await fs.writeFile(
        configPath,
        JSON.stringify({ img_key: 'existing-img', sub_key: 'existing-sub' }),
        'utf8',
      );
      const client = createClient({
        env: { FAKE_STDOUT: PARSE_JSON },
        fetchWbiKeys: async () => {
          throw new Error('network unavailable');
        },
      });
      const result = await client.parseLink(
        'https://www.bilibili.com/video/BV12345678901?p=2',
        2,
      );
      expect(result.ok).toBe(true);
      expect(JSON.parse(await fs.readFile(configPath, 'utf8'))).toEqual({
        img_key: 'existing-img',
        sub_key: 'existing-sub',
      });
    });
  });

  describe('parseLink', () => {
    it('returns metadata of the target episode on success (spec R2: Metadata persisted)', async () => {
      const client = createClient({ env: { FAKE_STDOUT: PARSE_JSON } });
      const result = await client.parseLink(
        'https://www.bilibili.com/video/BV12345678901?p=2',
        2,
      );
      expect(result).toEqual({
        ok: true,
        title: '测试视频',
        uploader: 'UP主',
        durationSeconds: 300,
        bvid: 'BV12345678901',
        episodeNumber: 2,
      });
    });

    it('fails with LINK_PARSE_FAILED and diagnostic on exit 4 (spec R2: Parse failure)', async () => {
      const client = createClient({
        env: { FAKE_EXIT: '4', FAKE_STDERR: '解析失败\nat line 1\n' },
      });
      const result = await client.parseLink(
        'https://www.bilibili.com/video/BV12345678901?p=1',
        1,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('LINK_PARSE_FAILED');
        expect(result.diagnostic).toContain('at line 1');
      }
    });

    it('fails with LINK_PARSE_FAILED on unusable JSON or missing required fields (spec R2)', async () => {
      const corrupt = createClient({ env: { FAKE_STDOUT: 'not-json' } });
      const corruptResult = await corrupt.parseLink('https://example.com', 1);
      expect(corruptResult.ok).toBe(false);
      if (!corruptResult.ok) {
        expect(corruptResult.error.code).toBe('LINK_PARSE_FAILED');
      }

      const incomplete = createClient({
        env: {
          FAKE_STDOUT: JSON.stringify({
            title: 't',
            uploader: 'u',
            episodes: [{ number: 1 }],
          }),
        },
      });
      const incompleteResult = await incomplete.parseLink(
        'https://example.com',
        1,
      );
      expect(incompleteResult.ok).toBe(false);
      if (!incompleteResult.ok) {
        expect(incompleteResult.error.code).toBe('LINK_PARSE_FAILED');
      }
    });

    it('fails with EPISODE_NOT_FOUND when the target episode is absent (design D3/D8)', async () => {
      const client = createClient({ env: { FAKE_STDOUT: PARSE_JSON } });
      const result = await client.parseLink('https://example.com', 9);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('EPISODE_NOT_FOUND');
      }
    });

    it('selects a collection target by input BVID instead of global episode number (spec: Collection target is selected by input BVID)', async () => {
      const collectionJson = JSON.stringify({
        title: '合集：古墓.风水',
        uploader: '',
        category: '知识',
        episodes: [
          {
            number: 1,
            title: '合集第一集',
            duration: 2075,
            bvid: 'BV1QS3TzHEca',
            cid: 30823288663,
          },
          {
            number: 11,
            title: '秦始皇真的是暴君吗？',
            duration: 1684,
            bvid: 'BV1QnPszSEq5',
            cid: 36496805631,
          },
          {
            number: 12,
            title: '合集第十二集',
            duration: 900,
            bvid: 'BV1Other000001',
            cid: 999,
          },
        ],
      });
      const client = createClient({ env: { FAKE_STDOUT: collectionJson } });
      const result = await client.parseLink(
        'https://www.bilibili.com/video/BV1QnPszSEq5?p=1',
        1,
      );
      expect(result).toEqual({
        ok: true,
        title: '秦始皇真的是暴君吗？',
        uploader: '',
        durationSeconds: 1684,
        bvid: 'BV1QnPszSEq5',
        episodeNumber: 1,
      });
    });

    it('selects the requested part among multiple episodes with the same input BVID and rejects out-of-range parts (spec: Multi-part video selects the requested part by input BVID)', async () => {
      const multiPart = createClient({ env: { FAKE_STDOUT: PARSE_JSON } });
      const second = await multiPart.parseLink(
        'https://www.bilibili.com/video/BV12345678901?p=2',
        2,
      );
      expect(second).toEqual({
        ok: true,
        title: '测试视频',
        uploader: 'UP主',
        durationSeconds: 300,
        bvid: 'BV12345678901',
        episodeNumber: 2,
      });
      const outOfRange = await multiPart.parseLink(
        'https://www.bilibili.com/video/BV12345678901?p=3',
        3,
      );
      expect(outOfRange.ok).toBe(false);
      if (!outOfRange.ok) {
        expect(outOfRange.error.code).toBe('EPISODE_NOT_FOUND');
      }
    });

    it('rejects a part number beyond a single matched episode with EPISODE_NOT_FOUND', async () => {
      const single = JSON.stringify({
        title: '单 P 视频',
        uploader: 'UP主',
        episodes: [
          {
            number: 1,
            title: '正片',
            duration: 120,
            bvid: 'BV12345678901',
            cid: 111,
          },
        ],
      });
      const client = createClient({ env: { FAKE_STDOUT: single } });
      const result = await client.parseLink(
        'https://www.bilibili.com/video/BV12345678901?p=2',
        2,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('EPISODE_NOT_FOUND');
      }
    });

    it('fails with LINK_PARSE_FAILED when no parsed episode matches the input BVID', async () => {
      const otherVideo = JSON.stringify({
        title: '另一个视频',
        uploader: 'UP主',
        episodes: [
          {
            number: 1,
            title: '别的视频',
            duration: 100,
            bvid: 'BV1QS3TzHEca',
            cid: 222,
          },
        ],
      });
      const client = createClient({ env: { FAKE_STDOUT: otherVideo } });
      const result = await client.parseLink(
        'https://www.bilibili.com/video/BV1QnPszSEq5?p=1',
        1,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('LINK_PARSE_FAILED');
      }
    });

    it('fails with LINK_PARSE_FAILED when the matched episode has invalid fields', async () => {
      const invalid = JSON.stringify({
        title: '合集',
        uploader: '',
        episodes: [
          {
            number: 5,
            title: '',
            duration: 100,
            bvid: 'BV1QnPszSEq5',
            cid: 333,
          },
          {
            number: 6,
            title: '另一集',
            duration: 200,
            bvid: 'BV1Other000001',
            cid: 444,
          },
        ],
      });
      const client = createClient({ env: { FAKE_STDOUT: invalid } });
      const result = await client.parseLink(
        'https://www.bilibili.com/video/BV1QnPszSEq5?p=1',
        1,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('LINK_PARSE_FAILED');
      }
    });

    it('fails with LINK_PARSE_FAILED when a short link resolves to a collection with multiple BVIDs (spec: Short link to a collection fails without guessing)', async () => {
      const collection = JSON.stringify({
        title: '合集',
        uploader: '',
        episodes: [
          {
            number: 1,
            title: '第一集',
            duration: 2075,
            bvid: 'BV1QS3TzHEca',
            cid: 111,
          },
          {
            number: 2,
            title: '第二集',
            duration: 1684,
            bvid: 'BV1QnPszSEq5',
            cid: 222,
          },
        ],
      });
      const client = createClient({ env: { FAKE_STDOUT: collection } });
      const result = await client.parseLink('https://b23.tv/abc123', 1);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('LINK_PARSE_FAILED');
        expect(result.error.retryAction).toContain('完整视频链接');
      }
    });

    it('keeps number-based matching for a short link resolving to a single BVID (spec: Short link to one video keeps existing matching)', async () => {
      const client = createClient({ env: { FAKE_STDOUT: PARSE_JSON } });
      const result = await client.parseLink('https://b23.tv/abc123', 2);
      expect(result).toEqual({
        ok: true,
        title: '测试视频',
        uploader: 'UP主',
        durationSeconds: 300,
        bvid: 'BV12345678901',
        episodeNumber: 2,
      });
    });

    it('keeps the top-level title for a non-collection episode even when the episode title differs', async () => {
      const single = JSON.stringify({
        title: '顶层视频标题',
        uploader: 'UP主',
        episodes: [
          {
            number: 1,
            title: '分 P 标题',
            duration: 99,
            bvid: 'BV12345678901',
            cid: 111,
          },
        ],
      });
      const client = createClient({ env: { FAKE_STDOUT: single } });
      const result = await client.parseLink(
        'https://www.bilibili.com/video/BV12345678901?p=1',
        1,
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.title).toBe('顶层视频标题');
        expect(result.episodeNumber).toBe(1);
      }
    });

    it('maps non-zero parse exits through the shared table (spec R2: BILI23_OTHER)', async () => {
      const client = createClient({ env: { FAKE_EXIT: '70' } });
      const result = await client.parseLink('https://example.com', 1);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('BILI23_OTHER');
      }
    });
  });

  describe('verifyArtifacts', () => {
    it('writes manifest entries with kind, sha256 and size for verified files (spec R4: Manifest written)', async () => {
      const attemptDir = path.join(temp.root, 'attempt-001');
      await fs.mkdir(attemptDir, { recursive: true });
      await fs.writeFile(path.join(attemptDir, 'video.mp4'), 'VIDEO-CONTENT');
      await fs.writeFile(path.join(attemptDir, 'subtitle.srt'), 'SRT');
      await fs.writeFile(path.join(attemptDir, 'meta.nfo'), 'NFO');

      const client = createClient();
      const result = await client.verifyArtifacts(attemptDir, []);
      expect(result.ok).toBe(true);
      if (result.ok) {
        const kinds = result.files.map((entry) => entry.kind).sort();
        expect(kinds).toEqual(['metadata', 'subtitle', 'video']);
        const video = result.files.find((entry) => entry.kind === 'video');
        expect(video?.fileName).toBe('video.mp4');
        expect(video?.sizeBytes).toBe(Buffer.byteLength('VIDEO-CONTENT'));
        expect(video?.sha256).toBe(
          createHash('sha256').update('VIDEO-CONTENT').digest('hex'),
        );
      }
    });

    it('fails with ARTIFACTS_MISSING when no video appeared (spec R4: Missing video)', async () => {
      const attemptDir = path.join(temp.root, 'attempt-001');
      await fs.mkdir(attemptDir, { recursive: true });
      await fs.writeFile(path.join(attemptDir, 'subtitle.srt'), 'SRT');
      const client = createClient();
      const result = await client.verifyArtifacts(attemptDir, []);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('ARTIFACTS_MISSING');
        expect(result.files.map((entry) => entry.fileName)).toEqual([
          'subtitle.srt',
        ]);
      }
    });

    it('succeeds with subtitle absent (spec R4: Subtitle absence still succeeds)', async () => {
      const attemptDir = path.join(temp.root, 'attempt-001');
      await fs.mkdir(attemptDir, { recursive: true });
      await fs.writeFile(path.join(attemptDir, 'video.mp4'), 'V');
      await fs.writeFile(path.join(attemptDir, 'meta.nfo'), 'N');
      const client = createClient();
      const result = await client.verifyArtifacts(attemptDir, []);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.files.map((entry) => entry.kind).sort()).toEqual([
          'metadata',
          'video',
        ]);
      }
    });

    it('fails with ARTIFACT_UNREADABLE and hashes nothing current for it (spec R4: Unreadable)', async () => {
      const attemptDir = path.join(temp.root, 'attempt-001');
      await fs.mkdir(attemptDir, { recursive: true });
      await fs.writeFile(path.join(attemptDir, 'bad.mp4'), 'B');
      await fs.writeFile(path.join(attemptDir, 'good.srt'), 'S');
      const client = createClient({
        hashFile: async (target) => {
          if (target.endsWith('bad.mp4')) {
            throw new Error('EACCES: unreadable');
          }
          return defaultHashFile(target);
        },
      });
      const result = await client.verifyArtifacts(attemptDir, []);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('ARTIFACT_UNREADABLE');
        expect(result.files).toEqual([]);
      }
    });

    it('discovers files in nested subdirectories (CRITICAL #2: recursive snapshot diff)', async () => {
      const attemptDir = path.join(temp.root, 'attempt-001');
      await fs.mkdir(path.join(attemptDir, 'nested'), { recursive: true });
      await fs.writeFile(path.join(attemptDir, 'nested', 'video.mp4'), 'V');
      const client = createClient();
      const before = await client.snapshotAttemptDir(attemptDir);
      expect(before).toEqual(['nested/video.mp4']);
      const result = await client.verifyArtifacts(attemptDir, []);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.files).toEqual([
          {
            fileName: 'nested/video.mp4',
            kind: 'video',
            sizeBytes: 1,
            sha256: createHash('sha256').update('V').digest('hex'),
          },
        ]);
      }
    });

    it('fails with ARTIFACTS_MISSING when the diff is empty (spec R4 via design D6)', async () => {
      const attemptDir = path.join(temp.root, 'attempt-001');
      await fs.mkdir(attemptDir, { recursive: true });
      const client = createClient();
      const result = await client.verifyArtifacts(attemptDir, []);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('ARTIFACTS_MISSING');
        expect(result.files).toEqual([]);
      }
    });

    it('only considers files that appeared after the snapshot (design D6 snapshot diff)', async () => {
      const attemptDir = path.join(temp.root, 'attempt-001');
      await fs.mkdir(attemptDir, { recursive: true });
      await fs.writeFile(path.join(attemptDir, 'old-partial.mp4'), 'OLD');
      const client = createClient();
      const result = await client.verifyArtifacts(attemptDir, [
        'old-partial.mp4',
      ]);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.files).toEqual([]);
      }
    });
  });

  describe('diagnostics', () => {
    it('sanitizes stderr diagnostics: filter cookie lines, strip control chars, cap 200 chars (spec R7: Diagnostics are sanitized)', async () => {
      const longLine = `E: ${'x'.repeat(300)}`;
      const stderr = [
        'Traceback (most recent call last):',
        '  File "C:\\secret\\cookie_loader.py" cookie jar loaded',
        '  File "C:\\Users\\ThinkPad\\AppData\\Local\\bili23\\cli.py", line 12',
        `\t${longLine}`,
        '',
      ].join('\n');
      const client = createClient({
        env: { FAKE_EXIT: '4', FAKE_STDERR: stderr },
      });
      const result = await client.parseLink('https://example.com', 1);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.diagnostic).not.toBeNull();
        expect(result.diagnostic).not.toContain('cookie');
        expect(result.diagnostic).not.toContain('C:\\');
        expect(result.diagnostic).not.toContain('ThinkPad');
        expect(result.diagnostic).not.toContain('\t');
        expect(result.diagnostic?.length).toBeLessThanOrEqual(200);
        expect(result.diagnostic?.startsWith('E: ')).toBe(true);
      }
    });

    it('returns null diagnostic when stderr contains only cookie lines (WARNING #4 / S1)', async () => {
      const client = createClient({
        env: { FAKE_EXIT: '4', FAKE_STDERR: 'cookie=TOPSECRET\n' },
      });
      const result = await client.parseLink('https://example.com', 1);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.diagnostic).toBeNull();
        expect(JSON.stringify(result)).not.toContain('TOPSECRET');
      }
    });

    it('decodes GBK stderr through the fallback decoder (context: 真机 GBK 证据)', async () => {
      const client = createClient({
        env: {
          FAKE_EXIT: '6',
          FAKE_STDERR_B64: 'zfjC57TtzvOjusGsvdOzrMqx',
        },
      });
      const result = await client.parseLink('https://example.com', 1);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('NETWORK_ERROR');
        expect(result.diagnostic).toContain('网络错误');
      }
    });

    it('killChild terminates an in-flight child process (design Risks: orphan bili23)', async () => {
      const client = new Bili23Client({
        command: process.execPath,
        argsPrefix: ['-e', 'setInterval(() => {}, 1000)'],
      });
      const pending = client.probeEnvironment();
      await new Promise((resolve) => setTimeout(resolve, 80));
      client.killChild();
      const result = await pending;
      expect(result.ok).toBe(false);
    });
  });
});
