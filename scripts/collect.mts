import {
  buildFeedList,
  isCollectionFailed,
  matchesKeywords,
  parseFeed,
  selectCandidates,
  type Candidate,
} from './lib/feeds.mts';
import { readJson } from './lib/files.mts';
import { loadRunContext } from './lib/runContext.mts';
import { feedsSchema, type Feed } from './lib/schemas.mts';

const TIMEOUT_MS = 15_000;
const CANDIDATE_LIMIT = 150;
const USER_AGENT = 'Mozilla/5.0 (compatible; ai-news-brief)';

type FetchResult = { ok: true; items: Candidate[] } | { ok: false; error: string };

const { now, trading, since, previous, watchlist } = loadRunContext(
  process.argv.includes('--force'),
);

if (!trading.tradingDay) {
  process.stdout.write(`${JSON.stringify({ tradingDay: false, reason: trading.reason })}\n`);
} else {
  const config = readJson('config/feeds.json', feedsSchema);

  const fetchFeed = async (feed: Feed): Promise<FetchResult> => {
    try {
      const response = await fetch(feed.url, {
        headers: { 'user-agent': USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) return { ok: false, error: `HTTP ${response.status}` };
      const items = parseFeed(await response.text()).map((item) => ({
        ...item,
        source: feed.name,
      }));
      return { ok: true, items };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };

  const feeds = buildFeedList(config, watchlist);
  const results = await Promise.all(feeds.map(fetchFeed));

  // 같은 name이 둘(CNBC)이라 source로는 피드를 못 가리므로 URL로 피드를 찾는다.
  const feedUrlByItemUrl = new Map<string, string>();
  const all: Candidate[] = [];
  results.forEach((result, index) => {
    const feed = feeds[index];
    if (!feed || !result.ok) return;
    for (const item of result.items) {
      if (feed.filter && !matchesKeywords(`${item.title} ${item.description}`, config.keywords))
        continue;
      if (!feedUrlByItemUrl.has(item.url)) feedUrlByItemUrl.set(item.url, feed.url);
      all.push(item);
    }
  });

  const eligible = selectCandidates(all, {
    since,
    now,
    previousUrls: previous?.items.map((item) => item.url) ?? [],
    limit: Infinity,
  });
  const candidates = eligible.slice(0, CANDIDATE_LIMIT);
  const truncated = eligible.length - candidates.length;
  const oldestKept = candidates.at(-1)?.publishedAt ?? null;

  const rows = results.map((result, index) => {
    const feed = feeds[index] as Feed;
    if (!result.ok) return { name: feed.name, url: feed.url, ok: false, error: result.error };
    return {
      name: feed.name,
      url: feed.url,
      ok: true,
      fetched: result.items.length,
      kept: candidates.filter((c) => feedUrlByItemUrl.get(c.url) === feed.url).length,
    };
  });

  process.stdout.write(`${JSON.stringify({ since, now, truncated, oldestKept, feeds: rows, candidates }, null, 2)}\n`);
  process.exitCode = isCollectionFailed(rows) ? 1 : 0;
}
