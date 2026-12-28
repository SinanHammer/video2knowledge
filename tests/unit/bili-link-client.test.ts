import { describe, expect, it, vi } from 'vitest';
import {
  BiliLinkClient,
  type BiliLinkHttpOptions,
  type BiliLinkHttpResponse,
} from '../../src/external/bili-link-client.js';
import { BiliLoginError } from '../../src/external/bili-login-client.js';

interface HttpCall {
  url: string;
  options: BiliLinkHttpOptions;
}

function createHttp(
  handler: (
    url: string,
    options: BiliLinkHttpOptions,
  ) => BiliLinkHttpResponse | Promise<BiliLinkHttpResponse>,
): {
  http: {
    get: (
      url: string,
      options: BiliLinkHttpOptions,
    ) => Promise<BiliLinkHttpResponse>;
  };
  calls: HttpCall[];
} {
  const calls: HttpCall[] = [];
  return {
    calls,
    http: {
      get: async (url, options) => {
        calls.push({ url, options });
        return handler(url, options);
      },
    },
  };
}

function viewResponse(
  overrides: Record<string, unknown> = {},
): BiliLinkHttpResponse {
  return {
    status: 200,
    body: {
      code: 0,
      data: {
        bvid: 'BV1E7wtzaEdq',
        title: '从 LLM 到 Agent Skill，一期视频带你打通底层逻辑！',
        owner: { name: '马克的技术工作坊' },
        duration: 1951,
        pages: [
          {
            page: 1,
            cid: 30000000001,
            part: '正片',
            duration: 1951,
          },
        ],
        ...overrides,
      },
    },
  };
}

const CANONICAL_SINGLE = 'https://www.bilibili.com/video/BV1E7wtzaEdq?p=1';

describe('bili link client', () => {
  describe('parseVideoLink', () => {
    it('parses a single-page video anonymously with the view endpoint (AC1)', async () => {
      const { http, calls } = createHttp(() => viewResponse());
      const client = new BiliLinkClient({ http });
      const result = await client.parseVideoLink(CANONICAL_SINGLE, 1);

      expect(result).toEqual({
        ok: true,
        title: '从 LLM 到 Agent Skill，一期视频带你打通底层逻辑！',
        uploader: '马克的技术工作坊',
        durationSeconds: 1951,
        bvid: 'BV1E7wtzaEdq',
        episodeNumber: 1,
      });
      expect(calls).toHaveLength(1);
      expect(calls[0]?.url).toBe(
        'https://api.bilibili.com/x/web-interface/view?bvid=BV1E7wtzaEdq',
      );
      expect(calls[0]?.options.timeoutMs).toBe(15_000);
      const headers = calls[0]?.options.headers ?? {};
      expect(headers.Referer).toBe('https://www.bilibili.com/');
      expect(headers.Accept).toBe('application/json');
      expect(headers['User-Agent']).toBeTruthy();
      expect(
        Object.keys(headers).some((name) => name.toLowerCase() === 'cookie'),
      ).toBe(false);
    });

    it('selects the requested page by page number in a multi-part video (AC2)', async () => {
      const { http } = createHttp(() => ({
        status: 200,
        body: {
          code: 0,
          data: {
            bvid: 'BV12345678901',
            title: '多 P 视频',
            owner: { name: 'UP主' },
            duration: 3600,
            pages: [
              { page: 1, cid: 111, duration: 2400 },
              { page: 2, cid: 222, duration: 300 },
              { page: 3, cid: 333, duration: 900 },
            ],
          },
        },
      }));
      const client = new BiliLinkClient({ http });
      const result = await client.parseVideoLink(
        'https://www.bilibili.com/video/BV12345678901?p=2',
        2,
      );
      expect(result).toEqual({
        ok: true,
        title: '多 P 视频',
        uploader: 'UP主',
        durationSeconds: 300,
        bvid: 'BV12345678901',
        episodeNumber: 2,
      });
    });

    it('uses the target video title for a collection member and ignores collection names (AC3)', async () => {
      const { http, calls } = createHttp(() => ({
        status: 200,
        body: {
          code: 0,
          data: {
            bvid: 'BV1QnPszSEq5',
            title: '秦始皇真的是暴君吗？',
            owner: { name: 'UP主' },
            duration: 1684,
            pages: [{ page: 1, cid: 36496805631, duration: 1684 }],
          },
        },
      }));
      const client = new BiliLinkClient({ http });
      const result = await client.parseVideoLink(
        'https://www.bilibili.com/video/BV1QnPszSEq5?p=1',
        1,
      );
      expect(result).toEqual({
        ok: true,
        title: '秦始皇真的是暴君吗？',
        uploader: 'UP主',
        durationSeconds: 1684,
        bvid: 'BV1QnPszSEq5',
        episodeNumber: 1,
      });
      expect(calls[0]?.url).toContain('bvid=BV1QnPszSEq5');
    });

    it('returns EPISODE_NOT_FOUND when pages has no matching page, including p>1 on a single-page video (AC2)', async () => {
      for (const episode of [2, 9]) {
        const { http } = createHttp(() => viewResponse());
        const client = new BiliLinkClient({ http });
        const result = await client.parseVideoLink(CANONICAL_SINGLE, episode);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('EPISODE_NOT_FOUND');
        }
      }
    });

    it('falls back to data.duration when the target page omits duration', async () => {
      const { http } = createHttp(() => ({
        status: 200,
        body: {
          code: 0,
          data: {
            bvid: 'BV1E7wtzaEdq',
            title: '标题',
            duration: 100,
            pages: [{ page: 1, cid: 111 }],
          },
        },
      }));
      const client = new BiliLinkClient({ http });
      const result = await client.parseVideoLink(CANONICAL_SINGLE, 1);
      expect(result).toEqual({
        ok: true,
        title: '标题',
        uploader: '',
        durationSeconds: 100,
        bvid: 'BV1E7wtzaEdq',
        episodeNumber: 1,
      });
    });

    it.each([
      ['missing bvid', { bvid: undefined }],
      ['mismatched bvid', { bvid: 'BV1Other000001' }],
      ['empty title', { title: '' }],
      ['missing pages', { pages: undefined }],
      ['non-array pages', { pages: 'not-array' }],
      ['empty pages', { pages: [] }],
      ['non-object page entry', { pages: ['bad'] }],
      ['non-numeric cid', { pages: [{ page: 1, cid: '111', duration: 10 }] }],
      [
        'non-positive page duration',
        { pages: [{ page: 1, cid: 111, duration: 0 }] },
      ],
      [
        'negative page duration',
        { pages: [{ page: 1, cid: 111, duration: -5 }] },
      ],
      ['no duration', { duration: undefined, pages: [{ page: 1, cid: 111 }] }],
    ])(
      'fails with LINK_PARSE_FAILED on invalid fields: %s (AC4)',
      async (_name, overrides) => {
        const { http } = createHttp(() => viewResponse(overrides));
        const client = new BiliLinkClient({ http });
        const result = await client.parseVideoLink(CANONICAL_SINGLE, 1);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('LINK_PARSE_FAILED');
        }
      },
    );

    it('fails with LINK_PARSE_FAILED on API errors, malformed payloads and HTTP errors (AC4)', async () => {
      const responses: BiliLinkHttpResponse[] = [
        { status: 200, body: { code: -400, message: 'bad' } },
        { status: 200, body: { code: 0, data: null } },
        { status: 200, body: null },
        { status: 500, body: null },
        { status: 412, body: null },
      ];
      for (const response of responses) {
        const { http } = createHttp(() => response);
        const client = new BiliLinkClient({ http });
        const result = await client.parseVideoLink(CANONICAL_SINGLE, 1);
        expect(result.ok, JSON.stringify(response)).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('LINK_PARSE_FAILED');
        }
      }
    });

    it('fails with LINK_PARSE_FAILED on an invalid source URL', async () => {
      const { http, calls } = createHttp(() => viewResponse());
      const client = new BiliLinkClient({ http });
      const result = await client.parseVideoLink('https://example.com', 1);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('LINK_PARSE_FAILED');
      }
      expect(calls).toHaveLength(0);
    });

    it('maps network and timeout failures to NETWORK_ERROR (AC4)', async () => {
      const failures: unknown[] = [
        new Error('socket timeout'),
        new BiliLoginError('BILI_LOGIN_NETWORK', 'offline'),
        new BiliLoginError('BILI_LOGIN_PROXY_FAILED', 'proxy failed'),
      ];
      for (const error of failures) {
        const { http } = createHttp(() => {
          throw error;
        });
        const client = new BiliLinkClient({ http });
        const result = await client.parseVideoLink(CANONICAL_SINGLE, 1);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('NETWORK_ERROR');
        }
      }
    });

    it('maps risk-control or HTTP errors thrown by requestJson to LINK_PARSE_FAILED', async () => {
      for (const code of [
        'BILI_LOGIN_RISK_CONTROL',
        'BILI_LOGIN_HTTP_ERROR',
        'BILI_LOGIN_ERROR',
      ]) {
        const { http } = createHttp(() => {
          throw new BiliLoginError(code, 'blocked');
        });
        const client = new BiliLinkClient({ http });
        const result = await client.parseVideoLink(CANONICAL_SINGLE, 1);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('LINK_PARSE_FAILED');
        }
      }
    });
  });

  describe('probeShortLink', () => {
    function videoViewBody(
      bvid: string,
      pages: Array<Record<string, unknown>>,
    ): BiliLinkHttpResponse {
      return {
        status: 200,
        body: {
          code: 0,
          data: {
            bvid,
            title: '测试视频',
            owner: { name: 'UP主' },
            duration: 120,
            pages,
          },
        },
      };
    }

    it('follows an HTTPS redirect to a video URL without Cookie and prefers explicit p (AC5)', async () => {
      const { http, calls } = createHttp((url) => {
        if (url === 'https://b23.tv/abc123?p=2') {
          return {
            status: 302,
            body: null,
            location: 'https://www.bilibili.com/video/BV12345678901?p=3',
          };
        }
        return videoViewBody('BV12345678901', [
          { page: 1, cid: 111, duration: 100 },
          { page: 2, cid: 222, duration: 200 },
          { page: 3, cid: 333, duration: 300 },
        ]);
      });
      const client = new BiliLinkClient({ http });
      const result = await client.probeShortLink(
        'https://b23.tv/abc123?p=2',
        2,
        true,
      );
      expect(result).toEqual({
        ok: true,
        bvid: 'BV12345678901',
        episodeNumber: 2,
      });
      expect(calls).toHaveLength(2);
      expect(calls[0]?.options.acceptRedirectStatus).toBe(true);
      expect(calls[1]?.url).toBe(
        'https://api.bilibili.com/x/web-interface/view?bvid=BV12345678901',
      );
      for (const call of calls) {
        expect(
          Object.keys(call.options.headers).some(
            (name) => name.toLowerCase() === 'cookie',
          ),
        ).toBe(false);
      }
    });

    it('uses the redirect URL p when the short link has no explicit p, otherwise defaults to 1 (AC5)', async () => {
      const withP = createHttp((url) => {
        if (url.startsWith('https://api.bilibili.com/')) {
          return videoViewBody('BV12345678901', [
            { page: 1, cid: 111, duration: 100 },
            { page: 3, cid: 333, duration: 300 },
          ]);
        }
        return {
          status: 301,
          body: null,
          location: 'https://www.bilibili.com/video/BV12345678901?p=3',
        };
      });
      const clientWithP = new BiliLinkClient({ http: withP.http });
      await expect(
        clientWithP.probeShortLink('https://b23.tv/abc123', 1, false),
      ).resolves.toEqual({
        ok: true,
        bvid: 'BV12345678901',
        episodeNumber: 3,
      });

      const withoutP = createHttp((url) => {
        if (url.startsWith('https://api.bilibili.com/')) {
          return videoViewBody('BV12345678901', [
            { page: 1, cid: 111, duration: 100 },
          ]);
        }
        return {
          status: 302,
          body: null,
          location:
            'https://m.bilibili.com/video/BV12345678901?spm_id_from=333',
        };
      });
      const clientWithoutP = new BiliLinkClient({ http: withoutP.http });
      await expect(
        clientWithoutP.probeShortLink('https://b23.tv/abc123', 1, false),
      ).resolves.toEqual({
        ok: true,
        bvid: 'BV12345678901',
        episodeNumber: 1,
      });
    });

    it('defaults episodeSpecified to true for legacy probe calls', async () => {
      const { http } = createHttp((url) => {
        if (url.startsWith('https://api.bilibili.com/')) {
          return videoViewBody('BV12345678901', [
            { page: 1, cid: 111, duration: 100 },
            { page: 2, cid: 222, duration: 200 },
          ]);
        }
        return {
          status: 302,
          body: null,
          location: 'https://www.bilibili.com/video/BV12345678901',
        };
      });
      const client = new BiliLinkClient({ http });
      await expect(
        client.probeShortLink('https://b23.tv/abc123', 2),
      ).resolves.toEqual({
        ok: true,
        bvid: 'BV12345678901',
        episodeNumber: 2,
      });
    });

    it('rejects invalid p in the redirect URL with LINK_PARSE_FAILED (AC5)', async () => {
      for (const location of [
        'https://www.bilibili.com/video/BV12345678901?p=0',
        'https://www.bilibili.com/video/BV12345678901?p=abc',
        'https://www.bilibili.com/video/BV12345678901?p=1&p=2',
      ]) {
        const { http, calls } = createHttp(() => ({
          status: 302,
          body: null,
          location,
        }));
        const client = new BiliLinkClient({ http });
        const result = await client.probeShortLink(
          'https://b23.tv/abc123',
          1,
          false,
        );
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('LINK_PARSE_FAILED');
        }
        expect(calls).toHaveLength(1);
      }
    });

    it('resolves relative Location values against the current URL (AC5)', async () => {
      const { http } = createHttp((url) => {
        if (url.startsWith('https://api.bilibili.com/')) {
          return videoViewBody('BV12345678901', [
            { page: 1, cid: 111, duration: 100 },
          ]);
        }
        if (url === 'https://b23.tv/start') {
          return { status: 302, body: null, location: '/hop1' };
        }
        return {
          status: 302,
          body: null,
          location: '//www.bilibili.com/video/BV12345678901',
        };
      });
      const client = new BiliLinkClient({ http });
      await expect(
        client.probeShortLink('https://b23.tv/start', 1, false),
      ).resolves.toEqual({
        ok: true,
        bvid: 'BV12345678901',
        episodeNumber: 1,
      });
    });

    it('enforces the 45-second total deadline and shrinks per-hop timeouts (AC5)', async () => {
      const now = vi.spyOn(Date, 'now');
      try {
        let clock = 1_000_000;
        now.mockImplementation(() => clock);
        const { http, calls } = createHttp((url) => {
          clock += 20_000;
          if (url === 'https://b23.tv/start') {
            return { status: 302, body: null, location: 'https://b23.tv/hop1' };
          }
          return { status: 302, body: null, location: 'https://b23.tv/hop2' };
        });
        const client = new BiliLinkClient({ http });
        const result = await client.probeShortLink(
          'https://b23.tv/start',
          1,
          false,
        );
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('NETWORK_ERROR');
        }
        expect(calls.map((call) => call.options.timeoutMs)).toEqual([
          15_000, 15_000, 5_000,
        ]);
      } finally {
        now.mockRestore();
      }
    });

    it('limits redirects to five hops (AC5)', async () => {
      let requestIndex = 0;
      const five = createHttp((url) => {
        if (url.startsWith('https://api.bilibili.com/')) {
          return videoViewBody('BV12345678901', [
            { page: 1, cid: 111, duration: 100 },
          ]);
        }
        requestIndex += 1;
        if (requestIndex <= 5) {
          return {
            status: 302,
            body: null,
            location:
              requestIndex === 5
                ? 'https://www.bilibili.com/video/BV12345678901'
                : `https://b23.tv/hop${requestIndex}`,
          };
        }
        throw new Error('too many requests');
      });
      const clientFive = new BiliLinkClient({ http: five.http });
      await expect(
        clientFive.probeShortLink('https://b23.tv/start', 1, false),
      ).resolves.toEqual({
        ok: true,
        bvid: 'BV12345678901',
        episodeNumber: 1,
      });

      let redirectIndex = 0;
      const six = createHttp((url) => {
        if (url.startsWith('https://api.bilibili.com/')) {
          return videoViewBody('BV12345678901', [
            { page: 1, cid: 111, duration: 100 },
          ]);
        }
        redirectIndex += 1;
        return {
          status: 302,
          body: null,
          location: `https://b23.tv/hop${redirectIndex}`,
        };
      });
      const clientSix = new BiliLinkClient({ http: six.http });
      const result = await clientSix.probeShortLink(
        'https://b23.tv/start',
        1,
        false,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('LINK_PARSE_FAILED');
      }
      expect(
        six.calls.some((call) =>
          call.url.startsWith('https://api.bilibili.com/'),
        ),
      ).toBe(false);
    });

    it('rejects off-allowlist, non-HTTPS, missing-location and non-video redirects with LINK_PARSE_FAILED (AC5)', async () => {
      const cases: Array<
        (...args: [string, BiliLinkHttpOptions]) => BiliLinkHttpResponse
      > = [
        () => ({
          status: 302,
          body: null,
          location: 'https://evil.example/video/BV12345678901',
        }),
        () => ({
          status: 302,
          body: null,
          location: 'http://www.bilibili.com/video/BV12345678901',
        }),
        () => ({
          status: 302,
          body: null,
          location: 'https://user:pass@www.bilibili.com/video/BV12345678901',
        }),
        () => ({
          status: 302,
          body: null,
          location: 'https://www.bilibili.com:8443/video/BV12345678901',
        }),
        () => ({ status: 304, body: null }),
        () => ({ status: 302, body: null }),
        () => ({
          status: 302,
          body: null,
          location: 'https://www.bilibili.com/bangumi/play/ep123',
        }),
        () => ({ status: 200, body: null }),
        () => ({ status: 404, body: null }),
      ];
      for (const handler of cases) {
        const { http } = createHttp(handler);
        const client = new BiliLinkClient({ http });
        const result = await client.probeShortLink(
          'https://b23.tv/abc123',
          1,
          false,
        );
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('LINK_PARSE_FAILED');
        }
      }
    });

    it('propagates view validation errors from the probe and maps network failures (AC5)', async () => {
      const noPages = createHttp((url) => {
        if (url.startsWith('https://api.bilibili.com/')) {
          return {
            status: 200,
            body: {
              code: 0,
              data: {
                bvid: 'BV12345678901',
                title: '测试视频',
                pages: [],
              },
            },
          };
        }
        return {
          status: 302,
          body: null,
          location: 'https://www.bilibili.com/video/BV12345678901',
        };
      });
      const clientNoPages = new BiliLinkClient({ http: noPages.http });
      const viewFailure = await clientNoPages.probeShortLink(
        'https://b23.tv/abc123',
        1,
        false,
      );
      expect(viewFailure.ok).toBe(false);
      if (!viewFailure.ok) {
        expect(viewFailure.error.code).toBe('LINK_PARSE_FAILED');
      }

      const missingPage = createHttp((url) => {
        if (url.startsWith('https://api.bilibili.com/')) {
          return videoViewBody('BV12345678901', [
            { page: 1, cid: 111, duration: 100 },
          ]);
        }
        return {
          status: 302,
          body: null,
          location: 'https://www.bilibili.com/video/BV12345678901?p=2',
        };
      });
      const clientMissingPage = new BiliLinkClient({
        http: missingPage.http,
      });
      const episodeFailure = await clientMissingPage.probeShortLink(
        'https://b23.tv/abc123',
        1,
        false,
      );
      expect(episodeFailure.ok).toBe(false);
      if (!episodeFailure.ok) {
        expect(episodeFailure.error.code).toBe('EPISODE_NOT_FOUND');
      }

      const failing = createHttp(() => {
        throw new BiliLoginError('BILI_LOGIN_NETWORK', 'offline');
      });
      const clientNetwork = new BiliLinkClient({ http: failing.http });
      const networkFailure = await clientNetwork.probeShortLink(
        'https://b23.tv/abc123',
        1,
        false,
      );
      expect(networkFailure.ok).toBe(false);
      if (!networkFailure.ok) {
        expect(networkFailure.error.code).toBe('NETWORK_ERROR');
      }
    });

    it('rejects non-b23, non-HTTPS, explicit-port or userinfo probe sources without making requests', async () => {
      const { http, calls } = createHttp(() => viewResponse());
      const client = new BiliLinkClient({ http });
      for (const source of [
        'http://b23.tv/abc123',
        'https://www.bilibili.com/video/BV12345678901',
        'https://b23.tv:8443/abc123',
        'https://user@b23.tv/abc123',
        'not-a-url',
      ]) {
        const result = await client.probeShortLink(source, 1, false);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('LINK_PARSE_FAILED');
        }
      }
      expect(calls).toHaveLength(0);
    });
  });
});
