import { toKstIso } from './dates.mts';
import type { Feed, FeedsConfig, Watchlist } from './schemas.mts';

export type FeedItem = { title: string; url: string; publishedAt: string; description: string };
export type Candidate = FeedItem & { source: string };

const DESCRIPTION_MAX = 300;
const MIN_SUCCESS_RATIO = 0.5;
const MAX_CODE_POINT = 0x10_ffff;
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

const unCdata = (s: string): string => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');

const decode = (s: string): string =>
  s.replace(
    /&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi,
    (match, hex?: string, dec?: string, name?: string) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? match;
      const code = Number.parseInt(hex ?? dec ?? '', hex ? 16 : 10);
      // 범위 밖 코드 포인트는 fromCodePoint가 던지므로 원문을 둔다.
      return Number.isNaN(code) || code > MAX_CODE_POINT ? match : String.fromCodePoint(code);
    },
  );

// 엔티티로 감싼 HTML(&lt;p&gt;)을 풀고 태그를 지운 뒤, 그 안의 엔티티(&amp;amp;)를 한 번 더 푼다.
const cleanText = (s: string): string =>
  decode(decode(unCdata(s)).replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();

const tagContent = (block: string, name: string): string | undefined =>
  new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(block)?.[1];

const attr = (tag: string, name: string): string | undefined =>
  new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`).exec(tag)?.[1];

const findLink = (block: string): string | undefined => {
  for (const [tag] of block.matchAll(/<link\b[^>]*>/g)) {
    const rel = attr(tag, 'rel');
    const href = attr(tag, 'href');
    if (href && (!rel || rel === 'alternate')) return href;
  }
  return tagContent(block, 'link');
};

export const cleanUrl = (raw: string): string | null => {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:') return null;
    for (const key of [...url.searchParams.keys()])
      if (key === '.tsrc' || key.startsWith('utm_')) url.searchParams.delete(key);
    return url.href;
  } catch {
    return null;
  }
};

const parseBlock = (block: string): FeedItem | null => {
  const title = cleanText(tagContent(block, 'title') ?? '');
  const link = findLink(block);
  const url = link ? cleanUrl(decode(unCdata(link))) : null;
  const rawDate = ['pubDate', 'dc:date', 'published', 'updated']
    .map((name) => tagContent(block, name))
    .find((v) => v !== undefined);
  const publishedAt = rawDate ? toKstIso(cleanText(rawDate)) : null;
  if (!title || !url || !publishedAt) return null;
  const description = cleanText(
    tagContent(block, 'description') ??
      tagContent(block, 'summary') ??
      tagContent(block, 'content') ??
      '',
  ).slice(0, DESCRIPTION_MAX);
  return { title, url, publishedAt, description };
};

export const parseFeed = (xml: string): FeedItem[] =>
  [...xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/g)].flatMap(([block]) => {
    const parsed = parseBlock(block);
    return parsed ? [parsed] : [];
  });

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);

export const matchesKeywords = (text: string, keywords: string[]): boolean => {
  const lower = text.toLowerCase();
  return keywords.some((keyword) =>
    /[가-힣]/.test(keyword)
      ? lower.includes(keyword.toLowerCase())
      : new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(keyword)}(?![A-Za-z0-9])`, 'i').test(text),
  );
};

export const buildFeedList = (config: FeedsConfig, watchlist: Watchlist): Feed[] => {
  const usTickers = [...watchlist.holdings, ...watchlist.interests]
    .filter((stock) => stock.market === 'US')
    .map((stock) => stock.ticker);
  const tickers = [...new Set([...config.yahooTickers, ...usTickers])];
  if (tickers.length === 0) return config.feeds;
  return [
    ...config.feeds,
    {
      name: 'Yahoo Finance',
      url: `https://finance.yahoo.com/rss/headline?s=${tickers.join(',')}`,
      filter: true,
    },
  ];
};

export const selectCandidates = (
  items: Candidate[],
  options: { since: string; now: string; previousUrls: string[]; limit: number },
): Candidate[] => {
  const since = Date.parse(options.since);
  const now = Date.parse(options.now);
  const seen = new Set(options.previousUrls.map((url) => cleanUrl(url) ?? url));
  const picked: Candidate[] = [];
  for (const candidate of items) {
    const time = Date.parse(candidate.publishedAt);
    const key = cleanUrl(candidate.url) ?? candidate.url;
    if (time <= since || time > now || seen.has(key)) continue;
    seen.add(key);
    picked.push(candidate);
  }
  return picked
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, options.limit);
};

export const isCollectionFailed = (results: { ok: boolean; fetched?: number }[]): boolean => {
  const succeeded = results.filter((r) => r.ok && (r.fetched ?? 0) >= 1).length;
  return results.length === 0 || succeeded < results.length * MIN_SUCCESS_RATIO;
};
