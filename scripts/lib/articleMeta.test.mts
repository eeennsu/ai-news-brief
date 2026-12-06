import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractPublishedAt } from './articleMeta.mts';

const KST = '2026-11-18T07:03:00+09:00';
const ld = (json: string) => `<script type="application/ld+json">${json}</script>`;

test('article:published_time을 속성 순서와 따옴표에 상관없이 읽는다', () => {
  assert.deepEqual(
    extractPublishedAt(
      '<meta property="article:published_time" content="2026-11-17T17:03:00-05:00">',
    ),
    { publishedAt: KST, from: 'article:published_time' },
  );
  assert.equal(
    extractPublishedAt(`<meta content='2026-11-17T22:03:00Z' property='article:published_time'/>`)
      ?.publishedAt,
    KST,
  );
});

test('JSON-LD의 객체, 배열, @graph에서 datePublished를 찾는다', () => {
  assert.deepEqual(
    extractPublishedAt(
      ld('{"@type":"NewsArticle","datePublished":"2026-11-17T17:03:00-05:00"}'),
    ),
    { publishedAt: KST, from: 'json-ld' },
  );
  assert.equal(
    extractPublishedAt(
      ld(
        '[{"@type":"Organization"},{"@type":"Article","datePublished":"2026-11-17T22:03:00+00:00"}]',
      ),
    )?.publishedAt,
    KST,
  );
  assert.equal(
    extractPublishedAt(
      ld(
        '{"@graph":[{"@type":"WebPage"},{"@type":"NewsArticle","datePublished":"2026-11-17T22:03:00Z"}]}',
      ),
    )?.publishedAt,
    KST,
  );
});

test('name 메타와 itemprop을 읽는다', () => {
  assert.equal(
    extractPublishedAt('<meta name="parsely-pub-date" content="2026-11-17T22:03:00Z">')?.from,
    'parsely-pub-date',
  );
  assert.equal(
    extractPublishedAt('<meta itemprop="datePublished" content="2026-11-17T22:03:00Z">')?.from,
    'itemprop:datePublished',
  );
});

test('article:published_time이 JSON-LD보다 앞선다', () => {
  assert.deepEqual(
    extractPublishedAt(
      `${ld('{"datePublished":"2026-11-17T10:00:00Z"}')}<meta property="article:published_time" content="2026-11-17T22:03:00Z">`,
    ),
    { publishedAt: KST, from: 'article:published_time' },
  );
});

test('시간대 값이 없거나 읽을 수 없으면 다음 후보로 가고 끝내 없으면 null이다', () => {
  assert.equal(
    extractPublishedAt('<meta property="article:published_time" content="2026-11-17">'),
    null,
  );
  assert.equal(
    extractPublishedAt(
      `<meta property="article:published_time" content="2026-11-17">${ld('{"datePublished":"2026-11-17T22:03:00Z"}')}`,
    )?.from,
    'json-ld',
  );
  assert.equal(
    extractPublishedAt('<meta property="article:modified_time" content="2026-11-17T22:03:00Z">'),
    null,
  );
  assert.equal(extractPublishedAt(ld('{broken')), null);
  assert.equal(extractPublishedAt(''), null);
});
