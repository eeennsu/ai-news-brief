import { toKstIso } from './dates.mts';

type Published = { publishedAt: string; from: string };

const META_TAG = /<meta\s[^>]*>/gi;
const ATTRIBUTE = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const LD_JSON = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
const NAME_META = /^(pubdate|publishdate|date|parsely-pub-date|sailthru\.date)$/i;

type Meta = Record<string, string>;

const readMetas = (html: string): Meta[] =>
  [...html.matchAll(META_TAG)].map(([tag]) => {
    const attrs: Meta = {};
    for (const [, key, double, single] of tag.matchAll(ATTRIBUTE)) {
      attrs[(key as string).toLowerCase()] = double ?? single ?? '';
    }
    return attrs;
  });

// shortcut: 엔티티(&amp; 등)는 풀지 않는다, 날짜 값에 쓰인 사이트가 나오면 고친다.
const jsonLdDates = (html: string): string[] => {
  const dates: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node !== 'object' || node === null) return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'datePublished' && typeof value === 'string') dates.push(value);
      else walk(value);
    }
  };
  for (const [, body] of html.matchAll(LD_JSON)) {
    try {
      walk(JSON.parse(body as string));
    } catch {
      // 깨진 JSON-LD는 건너뛴다.
    }
  }
  return dates;
};

export const extractPublishedAt = (html: string): Published | null => {
  const metas = readMetas(html);
  const candidates: { from: string; value: string }[] = [
    ...metas
      .filter((m) => m.property === 'article:published_time')
      .map((m) => ({ from: 'article:published_time', value: m.content ?? '' })),
    ...jsonLdDates(html).map((value) => ({ from: 'json-ld', value })),
    ...metas
      .filter((m) => NAME_META.test(m.name ?? ''))
      .map((m) => ({ from: (m.name as string).toLowerCase(), value: m.content ?? '' })),
    ...metas
      .filter((m) => m.itemprop === 'datePublished')
      .map((m) => ({ from: 'itemprop:datePublished', value: m.content ?? '' })),
  ];
  for (const { from, value } of candidates) {
    const publishedAt = toKstIso(value);
    if (publishedAt) return { publishedAt, from };
  }
  return null;
};
