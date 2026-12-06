import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readJson } from './files.mts';
import {
  buildFeedList,
  cleanUrl,
  isCollectionFailed,
  matchesKeywords,
  parseFeed,
  selectCandidates,
  type Candidate,
} from './feeds.mts';
import { feedsSchema } from './schemas.mts';

const RSS = `<?xml version="1.0"?><rss><channel><title>Feed</title>
<item><title><![CDATA[Nvidia &amp; AMD rally]]></title>
<link>https://example.com/a?x=1&amp;utm_source=rss&amp;y=2</link>
<pubDate>Sat, 05 Dec 2026 22:27 GMT</pubDate>
<description><![CDATA[<p>Chip <b>stocks</b> rose.</p>]]></description></item>
<item><title>No zone</title><link>https://example.com/b</link><pubDate>2026-12-06 05:06:17</pubDate></item>
<item><title>Http only</title><link>http://example.com/c</link><pubDate>Sat, 05 Dec 2026 22:27 GMT</pubDate></item>
<item><title>Dc date</title><link>https://example.com/d</link><dc:date>2026-12-05T22:00:00Z</dc:date></item>
</channel></rss>`;

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Feed</title>
<entry><title type="html">Google&#39;s new TPU</title>
<link rel="self" href="https://example.com/self"/>
<link rel="alternate" type="text/html" href="https://example.com/e"/>
<published>2026-12-05T17:49:05-05:00</published><updated>2026-12-05T23:00:00-05:00</updated>
<summary type="html">&lt;p&gt;Details&lt;/p&gt;</summary></entry>
<entry><title>Updated only</title><link href="https://example.com/f"/><updated>2026-12-05T22:49:05+00:00</updated><content>Body</content></entry>
</feed>`;

test('parseFeed: RSS에서 시간대 있는 https 항목만 읽는다', () => {
  const items = parseFeed(RSS);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    title: 'Nvidia & AMD rally',
    url: 'https://example.com/a?x=1&y=2',
    publishedAt: '2026-12-06T07:27:00+09:00',
    description: 'Chip stocks rose.',
  });
  assert.equal(items[1]?.url, 'https://example.com/d');
  assert.equal(items[1]?.publishedAt, '2026-12-06T07:00:00+09:00');
});

test('parseFeed: Atom에서 alternate 링크와 published를 쓴다', () => {
  const items = parseFeed(ATOM);
  assert.deepEqual(items, [
    {
      title: "Google's new TPU",
      url: 'https://example.com/e',
      publishedAt: '2026-12-06T07:49:05+09:00',
      description: 'Details',
    },
    {
      title: 'Updated only',
      url: 'https://example.com/f',
      publishedAt: '2026-12-06T07:49:05+09:00',
      description: 'Body',
    },
  ]);
});

test('parseFeed: 설명 길이와 중첩 엔티티와 빈 입력', () => {
  const long = `<rss><item><title>T</title><link>https://e.com/x</link><pubDate>Sat, 05 Dec 2026 22:27 GMT</pubDate><description>${'a'.repeat(400)}</description></item></rss>`;
  assert.equal(parseFeed(long)[0]?.description.length, 300);
  const nested = `<rss><item><title>T</title><link>https://e.com/x</link><pubDate>Sat, 05 Dec 2026 22:27 GMT</pubDate><description>&lt;p&gt;A &amp;amp; B&lt;/p&gt;</description></item></rss>`;
  assert.equal(parseFeed(nested)[0]?.description, 'A & B');
  assert.deepEqual(parseFeed('<html><body>Access denied</body></html>'), []);
  assert.deepEqual(parseFeed(''), []);
  const bad = `<rss><item><title>Bad &#99999999; &#x110000; end</title><link>https://e.com/x</link><pubDate>Sat, 05 Dec 2026 22:27 GMT</pubDate></item><item><title>Ok</title><link>https://e.com/y</link><pubDate>Sat, 05 Dec 2026 22:27 GMT</pubDate></item></rss>`;
  assert.deepEqual(
    parseFeed(bad).map((i) => i.title),
    ['Bad &#99999999; &#x110000; end', 'Ok'],
  );
});

test('cleanUrl', () => {
  assert.equal(
    cleanUrl('https://finance.yahoo.com/m/x.html?.tsrc=rss'),
    'https://finance.yahoo.com/m/x.html',
  );
  assert.equal(
    cleanUrl('https://e.com/a?utm_source=x&id=3&utm_medium=y'),
    'https://e.com/a?id=3',
  );
  assert.equal(cleanUrl('http://e.com/a'), null);
  assert.equal(cleanUrl('not a url'), null);
  assert.equal(cleanUrl('  https://e.com/a  '), 'https://e.com/a');
});

test('matchesKeywords', () => {
  const keywords = ['AI', 'Nvidia', 'data center', '반도체'];
  for (const text of [
    'AI chips surge',
    'An AI-powered tool',
    'Generative (AI) boom',
    'nvidia falls',
    'New Data Center plans',
    '반도체주 급등',
  ])
    assert.equal(matchesKeywords(text, keywords), true, text);
  for (const text of ['He said no', 'Dubai fund', 'OpenAI raises', 'Painting sale', ''])
    assert.equal(matchesKeywords(text, keywords), false, text);
  assert.equal(matchesKeywords('오픈ai 투자 유치', ['오픈AI']), true);
});

test('buildFeedList: Yahoo 피드를 US 종목과 합쳐 붙인다', () => {
  const base = { name: 'X', url: 'https://x.com/rss', filter: true };
  const config = { keywords: ['AI'], yahooTickers: ['NVDA', 'MSFT'], feeds: [base] };
  const watchlist = {
    holdings: [
      { market: 'US' as const, ticker: 'AMD', name: 'AMD' },
      { market: 'KR' as const, ticker: '005930', name: '삼성전자' },
    ],
    interests: [{ market: 'US' as const, ticker: 'NVDA', name: '엔비디아' }],
  };
  assert.deepEqual(buildFeedList(config, watchlist), [
    base,
    {
      name: 'Yahoo Finance',
      url: 'https://finance.yahoo.com/rss/headline?s=NVDA,MSFT,AMD',
      filter: true,
    },
  ]);
  assert.deepEqual(
    buildFeedList({ ...config, yahooTickers: [] }, { holdings: [], interests: [] }),
    [base],
  );
});

const item = (url: string, publishedAt: string): Candidate => ({
  title: url,
  url,
  publishedAt,
  description: '',
  source: 'S',
});

test('selectCandidates', () => {
  const options = {
    since: '2026-12-04T07:37:56+09:00',
    now: '2026-12-07T07:37:40+09:00',
    previousUrls: ['https://e.com/old?utm_source=x'],
    limit: 2,
  };
  const result = selectCandidates(
    [
      item('https://e.com/at-since', '2026-12-04T07:37:56+09:00'),
      item('https://e.com/before', '2026-12-03T00:00:00+09:00'),
      item('https://e.com/future', '2026-12-07T07:37:41+09:00'),
      item('https://e.com/old', '2026-12-05T00:00:00+09:00'),
      item('https://e.com/dup', '2026-12-05T01:00:00+09:00'),
      { ...item('https://e.com/dup', '2026-12-06T01:00:00+09:00'), source: 'Second' },
      item('https://e.com/now', '2026-12-07T07:37:40+09:00'),
      item('https://e.com/mid', '2026-12-06T00:00:00+09:00'),
    ],
    options,
  );
  assert.deepEqual(
    result.map((c) => c.url),
    ['https://e.com/now', 'https://e.com/mid'],
  );
  const dup = selectCandidates(
    [item('https://e.com/dup', '2026-12-05T01:00:00+09:00'), item('https://e.com/dup?utm_x=1', '2026-12-06T01:00:00+09:00')],
    { ...options, limit: 5 },
  );
  assert.deepEqual(dup.map((c) => c.publishedAt), ['2026-12-05T01:00:00+09:00']);
});

test('isCollectionFailed', () => {
  assert.equal(isCollectionFailed([]), true);
  assert.equal(
    isCollectionFailed([
      { ok: true, fetched: 5 },
      { ok: true, fetched: 5 },
      { ok: false },
      { ok: false },
    ]),
    false,
  );
  assert.equal(
    isCollectionFailed([{ ok: true, fetched: 5 }, { ok: false }, { ok: false }, { ok: false }]),
    true,
  );
  assert.equal(
    isCollectionFailed([
      { ok: true, fetched: 30 },
      { ok: true, fetched: 0 },
      { ok: true, fetched: 0 },
      { ok: true, fetched: 0 },
    ]),
    true,
  );
  assert.equal(isCollectionFailed([{ ok: true, fetched: 0 }, { ok: true, fetched: 0 }]), true);
});

test('config/feeds.json이 스키마를 지키고 피드가 16개다', () => {
  assert.equal(readJson('config/feeds.json', feedsSchema).feeds.length, 16);
});
