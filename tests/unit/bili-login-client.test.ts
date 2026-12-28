import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BILI_LOGIN_GENERATE_URL,
  BILI_LOGIN_POLL_URL,
  BILI_LOGIN_RISK_CONTROL,
  generateQrCode,
  parseLoginCookies,
  pollQrCode,
  requestJson,
  writeCookieFile,
  type BiliLoginRequestOptions,
} from '../../src/external/bili-login-client.js';

const { httpsRequestMock } = vi.hoisted(() => ({
  httpsRequestMock: vi.fn(),
}));

vi.mock('node:https', () => ({
  default: { request: httpsRequestMock },
}));

interface FakeHttpsResponse extends EventEmitter {
  statusCode: number;
  headers: Record<string, string | string[]>;
}

function mockHttpsResponse(
  status: number,
  headers: Record<string, string | string[]>,
  bodyText = '',
): void {
  httpsRequestMock.mockImplementationOnce(
    (_options: unknown, callback: (response: FakeHttpsResponse) => void) => {
      const request = new EventEmitter() as EventEmitter & {
        setTimeout: () => void;
        destroy: () => void;
        end: () => void;
      };
      request.setTimeout = () => {};
      request.destroy = () => {};
      request.end = () => {
        const response = new EventEmitter() as FakeHttpsResponse;
        response.statusCode = status;
        response.headers = headers;
        callback(response);
        queueMicrotask(() => {
          response.emit('data', Buffer.from(bodyText));
          response.emit('end');
        });
      };
      return request;
    },
  );
}

const REQUEST_HEADERS = {
  'User-Agent': expect.stringMatching(/Mozilla\/5\.0/),
  Referer: 'https://www.bilibili.com/',
  Accept: 'application/json',
};

function jsonResponse(
  body: unknown,
  status = 200,
): {
  status: number;
  body: unknown;
} {
  return { status, body };
}

describe('bili login client', () => {
  const directories: string[] = [];

  afterEach(async () => {
    for (const directory of directories.splice(0)) {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('requests a QR code URL with browser headers and returns url plus key', async () => {
    const request = vi.fn(async () =>
      jsonResponse({
        code: 0,
        data: {
          url: 'https://account.bilibili.com/h5/account-h5/auth/scan-web?qrcode_key=abc',
          qrcode_key: 'abc',
        },
      }),
    );
    const result = await generateQrCode({ request });
    expect(result).toEqual({
      url: 'https://account.bilibili.com/h5/account-h5/auth/scan-web?qrcode_key=abc',
      qrcodeKey: 'abc',
    });
    const [url, options] = request.mock.calls[0] as unknown as [
      string,
      BiliLoginRequestOptions,
    ];
    expect(url.startsWith(`${BILI_LOGIN_GENERATE_URL}?`)).toBe(true);
    expect(url).toContain('source=main-fe-header');
    expect(options.headers).toEqual(REQUEST_HEADERS);
    expect(options.timeoutMs).toBe(10_000);
  });

  it('maps HTTP 412 from the generate endpoint to a readable risk-control error', async () => {
    const request = vi.fn(async () => ({ status: 412, body: null }));
    await expect(generateQrCode({ request })).rejects.toMatchObject({
      code: BILI_LOGIN_RISK_CONTROL,
      message: expect.stringContaining('412'),
    });
  });

  it('maps non-zero Bilibili codes from generate to an error message', async () => {
    const request = vi.fn(async () =>
      jsonResponse({ code: -400, message: 'bad request' }),
    );
    await expect(generateQrCode({ request })).rejects.toMatchObject({
      message: expect.stringContaining('bad request'),
    });
  });

  it('polls the qrcode_key and maps waiting, scanned, expired and success', async () => {
    const request = vi.fn(async () =>
      jsonResponse({ code: 0, data: { code: 86101 } }),
    );
    await expect(pollQrCode('abc', { request })).resolves.toEqual({
      status: 'waiting',
      cookies: null,
    });
    const [url, options] = request.mock.calls[0] as unknown as [
      string,
      BiliLoginRequestOptions,
    ];
    expect(url).toBe(`${BILI_LOGIN_POLL_URL}?qrcode_key=abc`);
    expect(options.headers).toEqual(REQUEST_HEADERS);

    request.mockResolvedValueOnce(
      jsonResponse({ code: 0, data: { code: 86090 } }),
    );
    await expect(pollQrCode('abc', { request })).resolves.toEqual({
      status: 'scanned',
      cookies: null,
    });

    request.mockResolvedValueOnce(
      jsonResponse({ code: 0, data: { code: 86038 } }),
    );
    await expect(pollQrCode('abc', { request })).resolves.toEqual({
      status: 'expired',
      cookies: null,
    });

    request.mockResolvedValueOnce(
      jsonResponse({
        code: 0,
        data: {
          code: 0,
          url: 'https://passport.bilibili.com/cb?SESSDATA=s1&bili_jct=b2&DedeUserID=u3&DedeUserID__ckMd5=m4&refresh_token=r5',
        },
      }),
    );
    await expect(pollQrCode('abc', { request })).resolves.toEqual({
      status: 'succeeded',
      cookies: {
        SESSDATA: 's1',
        bili_jct: 'b2',
        DedeUserID: 'u3',
        DedeUserID__ckMd5: 'm4',
      },
    });
  });

  it('exchanges the crossDomain ticket link for Set-Cookie login cookies', async () => {
    const request = vi.fn(async (url: string) => {
      if (url.startsWith(BILI_LOGIN_POLL_URL)) {
        return jsonResponse({
          code: 0,
          data: {
            code: 0,
            url: 'https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=one-time-ticket',
          },
        });
      }
      return {
        status: 302,
        body: null,
        setCookie: [
          'SESSDATA=s1%2Cabc; Path=/; Domain=.biligame.com; HttpOnly',
          'bili_jct=b2; Path=/',
          'DedeUserID=u3; Path=/',
          'DedeUserID__ckMd5=m4; Path=/',
          'buvid3=ignored; Path=/',
        ],
      };
    });
    await expect(pollQrCode('abc', { request })).resolves.toEqual({
      status: 'succeeded',
      cookies: {
        SESSDATA: 's1,abc',
        bili_jct: 'b2',
        DedeUserID: 'u3',
        DedeUserID__ckMd5: 'm4',
      },
    });
    expect(request).toHaveBeenCalledTimes(2);
    const [crossUrl, crossOptions] = request.mock.calls[1] as unknown as [
      string,
      BiliLoginRequestOptions,
    ];
    expect(crossUrl).toBe(
      'https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=one-time-ticket',
    );
    expect(crossOptions.headers).toEqual(REQUEST_HEADERS);
    expect(crossOptions.timeoutMs).toBe(10_000);
    expect(crossOptions.acceptRedirectStatus).toBe(true);
  });

  it('returns the 302 crossDomain response with its Set-Cookie headers from requestJson', async () => {
    mockHttpsResponse(
      302,
      {
        location: 'https://www.bilibili.com',
        'set-cookie': ['SESSDATA=s1; Path=/'],
      },
      '',
    );
    await expect(
      requestJson(
        'https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=t',
        { env: {}, acceptRedirectStatus: true },
      ),
    ).resolves.toEqual({
      status: 302,
      body: null,
      setCookie: ['SESSDATA=s1; Path=/'],
      location: 'https://www.bilibili.com',
    });

    mockHttpsResponse(302, { location: 'https://www.bilibili.com' }, '');
    await expect(
      requestJson(
        'https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=t',
        { env: {} },
      ),
    ).rejects.toMatchObject({ message: expect.stringContaining('HTTP 302') });
  });

  it('does not request an unexpected crossDomain URL and never leaks the ticket', async () => {
    const request = vi.fn(async (url: string) => {
      if (url.startsWith(BILI_LOGIN_POLL_URL)) {
        return jsonResponse({
          code: 0,
          data: {
            code: 0,
            url: 'https://evil.example/x/passport-login/web/crossDomain?ticket=secret',
          },
        });
      }
      throw new Error('unexpected request');
    });
    await expect(pollQrCode('abc', { request })).resolves.toEqual({
      status: 'succeeded',
      cookies: {},
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('returns empty cookies when the crossDomain response has no SESSDATA Set-Cookie', async () => {
    const request = vi.fn(async (url: string) => {
      if (url.startsWith(BILI_LOGIN_POLL_URL)) {
        return jsonResponse({
          code: 0,
          data: {
            code: 0,
            url: 'https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=t',
          },
        });
      }
      return { status: 302, body: null, setCookie: ['bili_jct=b2; Path=/'] };
    });
    await expect(pollQrCode('abc', { request })).resolves.toEqual({
      status: 'succeeded',
      cookies: { bili_jct: 'b2' },
    });
  });

  it('maps 412 from the crossDomain exchange to the risk-control error', async () => {
    const request = vi.fn(async (url: string) => {
      if (url.startsWith(BILI_LOGIN_POLL_URL)) {
        return jsonResponse({
          code: 0,
          data: {
            code: 0,
            url: 'https://passport.biligame.com/x/passport-login/web/crossDomain?ticket=t',
          },
        });
      }
      return { status: 412, body: null };
    });
    await expect(pollQrCode('abc', { request })).rejects.toMatchObject({
      code: BILI_LOGIN_RISK_CONTROL,
    });
  });

  it('returns null for an unknown poll status', async () => {
    const request = vi.fn(async () =>
      jsonResponse({ code: 0, data: { code: 12345 } }),
    );
    await expect(pollQrCode('abc', { request })).resolves.toEqual({
      status: 'waiting',
      cookies: null,
    });
  });

  it('rejects poll when the endpoint returns HTTP 412', async () => {
    const request = vi.fn(async () => ({ status: 412, body: null }));
    await expect(pollQrCode('abc', { request })).rejects.toMatchObject({
      code: BILI_LOGIN_RISK_CONTROL,
    });
  });

  it('parses only the four bili23 cookie fields from the callback URL', () => {
    expect(
      parseLoginCookies(
        'https://passport.bilibili.com/cb?SESSDATA=s1&bili_jct=b2&DedeUserID=u3&DedeUserID__ckMd5=m4&refresh_token=r5',
      ),
    ).toEqual({
      SESSDATA: 's1',
      bili_jct: 'b2',
      DedeUserID: 'u3',
      DedeUserID__ckMd5: 'm4',
    });
    expect(parseLoginCookies('https://passport.bilibili.com/cb')).toEqual({});
  });

  it('writes cookie.json atomically with only the bili23 fields and no leftovers', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'bili-login-cookie-'));
    directories.push(directory);
    await writeCookieFile(directory, {
      SESSDATA: 's1',
      bili_jct: 'b2',
      DedeUserID: 'u3',
      DedeUserID__ckMd5: 'm4',
      refresh_token: 'ignored',
    });
    const raw = await readFile(path.join(directory, 'cookie.json'), 'utf8');
    expect(JSON.parse(raw)).toEqual({
      SESSDATA: 's1',
      bili_jct: 'b2',
      DedeUserID: 'u3',
      DedeUserID__ckMd5: 'm4',
    });
    expect(raw).toBe(
      JSON.stringify(
        {
          SESSDATA: 's1',
          bili_jct: 'b2',
          DedeUserID: 'u3',
          DedeUserID__ckMd5: 'm4',
        },
        null,
        2,
      ),
    );
    const leftovers = await readFile(
      path.join(directory, 'cookie.json.tmp'),
      'utf8',
    ).catch(() => null);
    expect(leftovers).toBeNull();
  });

  it('replaces an existing cookie.json and rejects when SESSDATA is missing', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'bili-login-cookie-'));
    directories.push(directory);
    await writeFile(
      path.join(directory, 'cookie.json'),
      '{"old":true}',
      'utf8',
    );
    await writeCookieFile(directory, { SESSDATA: 'new' });
    expect(
      JSON.parse(await readFile(path.join(directory, 'cookie.json'), 'utf8')),
    ).toEqual({ SESSDATA: 'new' });

    await expect(
      writeCookieFile(directory, { bili_jct: 'b2' }),
    ).rejects.toThrow(/SESSDATA/);
  });
});
