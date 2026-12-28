export function extractBilibiliVideoBvid(source: string): string | null {
  try {
    const parsed = new URL(source);
    if (parsed.protocol !== 'https:') {
      return null;
    }
    if (
      parsed.hostname !== 'www.bilibili.com' &&
      parsed.hostname !== 'bilibili.com' &&
      parsed.hostname !== 'm.bilibili.com'
    ) {
      return null;
    }
    const match = /^\/video\/(BV[0-9A-Za-z]+)\/?$/.exec(parsed.pathname);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}
