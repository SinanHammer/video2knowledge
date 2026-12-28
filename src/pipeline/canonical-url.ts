import type {
  CanonicalVideoReference,
  CanonicalizationErrorCode,
  CanonicalizationResult,
  VideoInputAnalysis,
} from '../shared/task-contracts.js';

const SUPPORTED_HOSTS = new Set([
  'www.bilibili.com',
  'bilibili.com',
  'm.bilibili.com',
]);
const BVID_PATTERN = /^BV[0-9A-Za-z]+$/;
const VIDEO_PATH_PATTERN = /^\/[Vv]ideo\/(BV[0-9A-Za-z]+)\/?$/;
const EPISODE_PATTERN = /^[1-9][0-9]*$/;

function fail(
  code: CanonicalizationErrorCode,
  message: string,
): VideoInputAnalysis {
  return { ok: false, code, message };
}

function createResult(
  bvid: string,
  episodeNumber: number,
): CanonicalizationResult {
  const canonicalUrl = new URL(
    `https://www.bilibili.com/video/${encodeURIComponent(bvid)}`,
  );
  canonicalUrl.searchParams.set('p', String(episodeNumber));

  const value: CanonicalVideoReference = {
    canonicalUrl: canonicalUrl.toString(),
    bvid,
    episodeNumber,
  };

  return { ok: true, value };
}

export function analyzeVideoInput(input: string): VideoInputAnalysis {
  const trimmed = input.trim();

  if (trimmed === '') {
    return fail('EMPTY_INPUT', '请输入 B 站 BV 号或视频 URL。');
  }

  if (BVID_PATTERN.test(trimmed)) {
    return {
      ok: true,
      bvid: trimmed,
      episodeNumber: 1,
      episodeSpecified: false,
    };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return fail('INVALID_BVID', '输入不是有效的 BV 号或视频 URL。');
  }

  if (url.protocol !== 'https:') {
    return fail('UNSUPPORTED_HOST', '仅支持 HTTPS 的 bilibili.com 视频 URL。');
  }

  if (url.hostname === 'b23.tv') {
    return fail(
      'UNSUPPORTED_SHORT_LINK',
      '首版暂不展开 b23.tv 短链，请粘贴完整视频链接或 BV 号。',
    );
  }

  if (!SUPPORTED_HOSTS.has(url.hostname)) {
    return fail('UNSUPPORTED_HOST', '仅支持 bilibili.com 的视频 URL。');
  }

  const pathMatch = VIDEO_PATH_PATTERN.exec(url.pathname);
  if (!pathMatch?.[1]) {
    return fail(
      'UNSUPPORTED_URL_PATH',
      'URL 必须指向 bilibili.com/video/<BV 号>。',
    );
  }

  const episodeValues = url.searchParams.getAll('p');
  if (episodeValues.length > 1) {
    return fail('INVALID_EPISODE', 'URL 中包含多个 p 参数，请只保留一个分 P。');
  }

  const episodeValue = episodeValues[0];
  const episodeNumber = episodeValue === undefined ? 1 : Number(episodeValue);

  if (
    episodeValue !== undefined &&
    (!EPISODE_PATTERN.test(episodeValue) ||
      !Number.isSafeInteger(episodeNumber) ||
      episodeNumber < 1)
  ) {
    return fail('INVALID_EPISODE', 'p 参数必须是大于 0 的整数。');
  }

  return {
    ok: true,
    bvid: pathMatch[1],
    episodeNumber,
    episodeSpecified: episodeValue !== undefined,
  };
}

export function canonicalizeVideoInput(input: string): CanonicalizationResult {
  const analyzed = analyzeVideoInput(input);
  if (!analyzed.ok) {
    return analyzed;
  }
  return createResult(analyzed.bvid, analyzed.episodeNumber);
}
