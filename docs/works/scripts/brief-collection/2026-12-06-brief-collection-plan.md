# 브리핑 수집 개편 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 예약 작업이 RSS 피드에서 `since` 이후 기사 후보를 발행 시각과 함께 받고, 수집 실패를 0건 브리핑으로 커밋하지 않게 한다.

**Architecture:** 순수 함수(피드 파싱·키워드 맞춤·후보 거르기·메타 추출·날짜 변환)는 `scripts/lib/`에 두고 `node:test`로 시험한다. 네트워크는 CLI 두 개(`scripts/collect.mts`, `scripts/articleMeta.mts`)만 건드린다. 에이전트 지시문 `prompts/daily-brief.md`가 이 CLI를 부르도록 고친다.

**Tech Stack:** Node 22.18+ type stripping(`.mts`), 내장 `fetch`, `node:test`, zod, dayjs. 새 의존성 없음.

**Spec:** `docs/works/scripts/brief-collection/2026-12-06-brief-collection-design.md`

## Global Constraints

- 코드 작성 전 conventions 스킬을 읽는다.
- scripts는 `.mts`로 쓰고 상대경로 import에 확장자를 붙인다(`./foo.mts`, `../../src/shared/lib/dayjs.ts`).
- scripts가 import하는 `src` 파일은 패키지만 import한다. `@shared/*` alias는 node가 풀지 못한다.
- dayjs 플러그인은 `dayjs/plugin/utc.js`처럼 `.js`까지 적는다.
- 새 npm 의존성을 넣지 않는다.
- `src/`, `app/`, `briefSchema`, `scripts/lib/checkBrief.mts`, `scripts/validateBrief.mts`, `scripts/sendPush.mts`는 고치지 않는다.
- 시각은 KST 오프셋 ISO(`2026-12-07T05:10:00+09:00`)로 낸다. `toKst(...).format()`이 이 모양을 낸다.
- 태스크마다 끝에 `pnpm test`, `pnpm typecheck`, `pnpm lint`가 통과해야 한다. `node scripts/*.mts`의 stderr `MODULE_TYPELESS_PACKAGE_JSON` 경고는 오류가 아니다.
- 커밋 제목은 한국어 명사형, 접두어는 `feat:` `fix:` `refactor:` `docs:` `chore:` 중 하나. push·머지·PR은 하지 않는다.
- 커밋 메시지 끝: `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`

## Review Focus

1. 피드 XML의 CDATA·엔티티: `<title><![CDATA[A &amp; B]]></title>`, 링크의 `&amp;` → 제목 `A & B`, 링크의 `&`가 복원돼야 한다 (Task 1).
2. 시간대 없는 발행 시각 `2026-12-06 05:06:17`은 버리고, 초가 없는 `Sat, 05 Dec 2026 22:27 GMT`는 받아야 한다 (Task 1).
3. 키워드 `AI`가 `said`·`Dubai`·`OpenAI`에 걸리지 않고 `AI chips`·`AI-powered`·`(AI)`에는 걸려야 한다. 한글 `반도체`는 `반도체주`에 걸려야 한다 (Task 1).
4. 피드가 200으로 HTML(차단 페이지)을 주면 항목 0개인 성공으로 세고, 성공 피드가 절반 미만이거나 항목 합계가 0이면 실패여야 한다 (Task 1 `isCollectionFailed`, Task 2).
5. `previous.urls`의 URL과 피드 URL이 추적 쿼리만 다를 때 같은 기사로 걸러져야 한다 (Task 1).
6. 메타 태그의 속성 순서(`content`가 `property` 앞)와 JSON-LD 배열·`@graph` 안의 `datePublished` (Task 3).

---

### Task 1: 피드 파서와 후보 거르기

**Files:**
- Create: `scripts/lib/dates.mts`, `scripts/lib/dates.test.mts`
- Create: `scripts/lib/feeds.mts`, `scripts/lib/feeds.test.mts`
- Create: `config/feeds.json`
- Modify: `scripts/lib/schemas.mts` (끝에 추가)

**Interfaces:**
- Consumes: `toKst` from `../../src/shared/lib/dayjs.ts`, `Watchlist` from `./schemas.mts`
- Produces:
  - `dates.mts`: `toKstIso(raw: string): string | null` — 시간대가 붙은 날짜 문자열(RFC 822 또는 ISO 8601)을 KST 오프셋 ISO로 바꾼다. 시간대가 없거나 파싱이 안 되면 `null`.
  - `schemas.mts`: `feedsSchema`, `type FeedsConfig = { keywords: string[]; yahooTickers: string[]; feeds: Feed[] }`, `type Feed = { name: string; url: string; filter: boolean }`
  - `feeds.mts`:
    - `type FeedItem = { title: string; url: string; publishedAt: string; description: string }`
    - `type Candidate = FeedItem & { source: string }`
    - `parseFeed(xml: string): FeedItem[]`
    - `cleanUrl(raw: string): string | null`
    - `matchesKeywords(text: string, keywords: string[]): boolean`
    - `buildFeedList(config: FeedsConfig, watchlist: Watchlist): Feed[]`
    - `selectCandidates(items: Candidate[], options: { since: string; now: string; previousUrls: string[]; limit: number }): Candidate[]`
    - `isCollectionFailed(results: { ok: boolean; fetched?: number }[]): boolean`

- [ ] **Step 1: `dates.test.mts` 작성**

```ts
assert.equal(toKstIso('Sat, 05 Dec 2026 22:27 GMT'), '2026-12-06T07:27:00+09:00');
assert.equal(toKstIso('Sat, 05 Dec 2026 20:22:40 +0000'), '2026-12-06T05:22:40+09:00');
assert.equal(toKstIso('Sun, 6 Dec 2026 13:56:01 +0900'), '2026-12-06T13:56:01+09:00');
assert.equal(toKstIso('Sat, 05 Dec 2026 20:44:47 -0500'), '2026-12-06T10:44:47+09:00');
assert.equal(toKstIso('2026-12-05T17:49:05-05:00'), '2026-12-06T07:49:05+09:00');
assert.equal(toKstIso('2026-12-05T22:49:05Z'), '2026-12-06T07:49:05+09:00');
assert.equal(toKstIso('Tue, 17 Nov 2026 17:03:00 EST'), '2026-11-18T07:03:00+09:00');
assert.equal(toKstIso(' Sat, 05 Dec 2026 22:27 GMT\n'), '2026-12-06T07:27:00+09:00'); // 앞뒤 공백
assert.equal(toKstIso('Sun, 06 Dec 2026 14:00:00 KST'), '2026-12-06T14:00:00+09:00');
assert.equal(toKstIso('12-06-2026'), null); // 끝의 -2026은 시간대가 아니다
assert.equal(toKstIso('2026-12-06 05:06:17'), null); // 시간대 없음
assert.equal(toKstIso('2026-12-06'), null);
assert.equal(toKstIso('not a date'), null);
assert.equal(toKstIso(''), null);
```

- [ ] **Step 2: 실행해 실패 확인** — `node --test scripts/lib/dates.test.mts` → 모듈 없음으로 FAIL

- [ ] **Step 3: `toKstIso` 구현**

입력을 `trim`한다. 끝의 `KST`는 `+0900`으로 바꾼다. 시각(`hh:mm` 또는 `hh:mm:ss`, 소수 초 허용) 바로 뒤에(공백 허용) `Z`, `GMT`, `UT`, `UTC`, `[+-]hh:mm`, `[+-]hhmm`, `EST|EDT|CST|CDT|MST|MDT|PST|PDT` 중 하나가 문자열 끝에 올 때만 `Date.parse`로 읽고 `toKst(new Date(ms).toISOString()).format()`을 낸다. `Date.parse`가 `NaN`이면 `null`.

- [ ] **Step 4: 통과 확인** — `node --test scripts/lib/dates.test.mts` → PASS

- [ ] **Step 5: `feeds.test.mts` 작성**

`parseFeed`:

```ts
const RSS = `<?xml version="1.0"?><rss><channel><title>Feed</title>
<item><title><![CDATA[Nvidia &amp; AMD rally]]></title>
<link>https://example.com/a?x=1&amp;utm_source=rss&amp;y=2</link>
<pubDate>Sat, 05 Dec 2026 22:27 GMT</pubDate>
<description><![CDATA[<p>Chip <b>stocks</b> rose.</p>]]></description></item>
<item><title>No zone</title><link>https://example.com/b</link><pubDate>2026-12-06 05:06:17</pubDate></item>
<item><title>Http only</title><link>http://example.com/c</link><pubDate>Sat, 05 Dec 2026 22:27 GMT</pubDate></item>
<item><title>Dc date</title><link>https://example.com/d</link><dc:date>2026-12-05T22:00:00Z</dc:date></item>
</channel></rss>`;
// → 2개: a(제목 'Nvidia & AMD rally', url 'https://example.com/a?x=1&y=2',
//   publishedAt '2026-12-06T07:27:00+09:00', description 'Chip stocks rose.'), d

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Feed</title>
<entry><title type="html">Google&#39;s new TPU</title>
<link rel="self" href="https://example.com/self"/>
<link rel="alternate" type="text/html" href="https://example.com/e"/>
<published>2026-12-05T17:49:05-05:00</published><updated>2026-12-05T23:00:00-05:00</updated>
<summary type="html">&lt;p&gt;Details&lt;/p&gt;</summary></entry>
<entry><title>Updated only</title><link href="https://example.com/f"/><updated>2026-12-05T22:49:05+00:00</updated><content>Body</content></entry>
</feed>`;
// → e(제목 "Google's new TPU", publishedAt '2026-12-06T07:49:05+09:00', description 'Details'),
//   f(publishedAt '2026-12-06T07:49:05+09:00', description 'Body')
```

추가 단언: 설명이 400자면 300자로 잘린다. 설명 `&lt;p&gt;A &amp;amp; B&lt;/p&gt;`(엔티티로 감싼 HTML 안의 엔티티)는 `A & B`가 된다. `parseFeed('<html><body>Access denied</body></html>')`는 `[]`. `parseFeed('')`는 `[]`.

`cleanUrl`: `'https://finance.yahoo.com/m/x.html?.tsrc=rss'` → `'https://finance.yahoo.com/m/x.html'`; `'https://e.com/a?utm_source=x&id=3&utm_medium=y'` → `'https://e.com/a?id=3'`; `'http://e.com/a'` → `null`; `'not a url'` → `null`; 앞뒤 공백은 지운다.

`matchesKeywords`(키워드 `['AI', 'Nvidia', 'data center', '반도체']`):
- true: `'AI chips surge'`, `'An AI-powered tool'`, `'Generative (AI) boom'`, `'nvidia falls'`, `'New Data Center plans'`, `'반도체주 급등'`
- false: `'He said no'`, `'Dubai fund'`, `'OpenAI raises'`, `'Painting sale'`, `''`
- 키워드 `['오픈AI']`: `'오픈ai 투자 유치'` → true (한글 키워드도 대소문자를 가리지 않는다)

`buildFeedList`: `yahooTickers: ['NVDA','MSFT']`, watchlist `holdings: [{market:'US',ticker:'AMD',name:'AMD'},{market:'KR',ticker:'005930',name:'삼성전자'}]`, `interests: [{market:'US',ticker:'NVDA',name:'엔비디아'}]` → `config.feeds` 뒤에 `{ name: 'Yahoo Finance', url: 'https://finance.yahoo.com/rss/headline?s=NVDA,MSFT,AMD', filter: true }` 하나가 붙는다(KR 제외, 중복 제거). `yahooTickers`와 US 종목이 모두 없으면 붙지 않는다.

`selectCandidates`(`since: '2026-12-04T07:37:56+09:00'`, `now: '2026-12-07T07:37:40+09:00'`, `limit: 2`):
- `publishedAt`이 `since`와 같거나 이전이면 빠진다. `now`보다 늦으면 빠진다. `now`와 같으면 남는다.
- `previousUrls: ['https://e.com/old?utm_source=x']`일 때 url `'https://e.com/old'`인 항목이 빠진다(양쪽을 `cleanUrl`로 맞춘다).
- 같은 url 둘이면 입력에서 먼저 온 것이 남는다.
- 결과는 `publishedAt`이 늦은 순이고 `limit`개에서 잘린다.

`isCollectionFailed`:
피드는 `ok`이고 `fetched`가 1 이상일 때만 성공으로 센다(200으로 차단 페이지를 준 피드는 항목이 0개다). 실패 줄은 `fetched` 없이 넘어온다.

- `[]` → true
- `[{ok:true,fetched:5},{ok:true,fetched:5},{ok:false},{ok:false}]` → false (성공 2/4)
- `[{ok:true,fetched:5},{ok:false},{ok:false},{ok:false}]` → true (성공 1/4)
- `[{ok:true,fetched:30},{ok:true,fetched:0},{ok:true,fetched:0},{ok:true,fetched:0}]` → true (항목 0개 피드는 성공이 아니다)
- 전부 `{ok:true,fetched:0}` → true

- [ ] **Step 6: 실행해 실패 확인** — `node --test scripts/lib/feeds.test.mts` → FAIL

- [ ] **Step 7: `schemas.mts`에 `feedsSchema` 추가**

`keywords`: 비지 않은 문자열 배열(1개 이상). `yahooTickers`: `/^[A-Z]{1,5}(\.[A-Z])?$/` 문자열 배열. `feeds`: `{ name: 비지 않은 문자열, url: https URL, filter: boolean }` 배열(1개 이상).

- [ ] **Step 8: `feeds.mts` 구현**

- `parseFeed`: `<item>…</item>`과 `<entry>…</entry>` 블록을 뽑아 각각 읽는다. 제목·링크·발행 시각 중 하나라도 없거나 `cleanUrl`·`toKstIso`가 `null`이면 그 항목을 건너뛴다. 발행 시각은 `pubDate` → `dc:date` → `published` → `updated` 순. Atom 링크는 `rel`이 없거나 `alternate`인 `href`. 텍스트는 CDATA 벗기기 → 엔티티 풀기(`&amp; &lt; &gt; &quot; &#39; &apos;`, `&#NN;`, `&#xHH;`) → 태그 지우기 → 엔티티 한 번 더 풀기(엔티티로 감싼 HTML 안의 `&amp;amp;`) → 공백 접기 순으로 정리한다. 링크는 CDATA 벗기기와 엔티티 풀기만 한다. 설명은 300자.
- `cleanUrl`: `new URL`로 읽고 `https:`가 아니면 `null`. 쿼리에서 `.tsrc`와 `utm_`로 시작하는 키를 지운다.
- `matchesKeywords`: 한글이 든 키워드는 부분 문자열(양쪽을 소문자로 바꿔 비교), 그 밖은 `(?<![A-Za-z0-9])키워드(?![A-Za-z0-9])`를 대소문자 무시로 맞춘다. 키워드의 정규식 특수문자는 이스케이프한다.
- `isCollectionFailed`: 성공(`ok`이고 `fetched >= 1`) 수 × 2 < 전체 수이면 true. 빈 배열도 true.

- [ ] **Step 9: `config/feeds.json` 작성**

`feeds`는 spec "설계 1"의 표 16줄을 그 순서와 값 그대로 넣는다. `yahooTickers`: `["NVDA","MSFT","GOOGL","AMD","AVGO","TSM","META","AMZN"]`. `keywords`는 30~50개: 영문은 `AI`, `artificial intelligence`, `Nvidia`, `OpenAI`, `Anthropic`, `chip`, `chips`, `semiconductor`, `GPU`, `HBM`, `data center`, `datacenter`, `TSMC`, `AMD`, `Broadcom`, `Micron`, `Microsoft`, `Alphabet`, `Google`, `Meta`, `Amazon`, `Tesla`, `Apple`, `Intel`, `Oracle`, `Palantir`, `CoreWeave`, `capex`, `export controls`, `LLM` 등, 한글은 `인공지능`, `반도체`, `엔비디아`, `데이터센터`, `삼성전자`, `SK하이닉스`, `하이닉스`, `파운드리`, `오픈AI`.

`feeds.test.mts`에 한 줄 더: `readJson('config/feeds.json', feedsSchema)`가 던지지 않고 `feeds.length === 16`이다.

- [ ] **Step 10: 통과 확인** — `pnpm test` → 전부 PASS. `pnpm typecheck`, `pnpm lint` → 오류 0

- [ ] **Step 11: 커밋**

```bash
git add scripts/lib/dates.mts scripts/lib/dates.test.mts scripts/lib/feeds.mts scripts/lib/feeds.test.mts scripts/lib/schemas.mts config/feeds.json
git commit -m "feat: RSS 피드 파서와 후보 거르기 추가"
```

### Task 2: 수집 CLI와 컨텍스트 공유

**Files:**
- Create: `scripts/lib/runContext.mts`
- Create: `scripts/collect.mts`
- Modify: `scripts/lib/context.mts` (함수 추가), `scripts/lib/context.test.mts` (테스트 추가)
- Modify: `scripts/context.mts`

**Interfaces:**
- Consumes: Task 1의 `parseFeed`, `matchesKeywords`, `buildFeedList`, `selectCandidates`, `isCollectionFailed`, `Candidate`, `feedsSchema`
- Produces:
  - `context.mts`(lib): `getSearchDates(since: string, date: string): string[]`
  - `runContext.mts`: `loadRunContext(force: boolean): { now: string; date: string; trading: { tradingDay: true } | { tradingDay: false; reason: 'weekend' | 'holiday' }; since: string; previous: Brief | null; watchlist: Watchlist }`
  - CLI `node scripts/collect.mts [--force]` — stdout JSON은 spec "설계 2"의 모양

- [ ] **Step 1: `context.test.mts`에 `getSearchDates` 테스트 추가**

```ts
// since 12-03 07:38 KST → 미국 동부 날짜 12-02
assert.deepEqual(getSearchDates('2026-12-03T07:38:25+09:00', '2026-12-04'),
  ['December 2, 2026', 'December 3, 2026', 'December 4, 2026']);
// 월요일: since 금요일 07:37 KST
assert.deepEqual(getSearchDates('2026-12-04T07:37:56+09:00', '2026-12-07'),
  ['December 3, 2026', 'December 4, 2026', 'December 5, 2026', 'December 6, 2026', 'December 7, 2026']);
// 14시간 경계: since 12:00 KST는 미국 동부로 전날 22:00
assert.deepEqual(getSearchDates('2026-12-03T12:00:00+09:00', '2026-12-04'),
  ['December 2, 2026', 'December 3, 2026', 'December 4, 2026']);
// 월·해가 넘어갈 때
assert.deepEqual(getSearchDates('2026-12-31T20:00:00+09:00', '2027-01-01'),
  ['December 31, 2026', 'January 1, 2027']);
```

- [ ] **Step 2: 실패 확인** — `node --test scripts/lib/context.test.mts` → FAIL

- [ ] **Step 3: `getSearchDates` 구현** — 시작일은 `toKst(since).subtract(14, 'hour')`의 날짜, 끝은 `date`. 하루씩 `'MMMM D, YYYY'`로 낸다.

- [ ] **Step 4: `runContext.mts` 작성과 `scripts/context.mts` 교체**

`scripts/context.mts`가 지금 하는 일(holidays·watchlist·직전 브리핑 읽기, `--force`, `getSince`)을 `loadRunContext`로 옮긴다. `context.mts`는 `loadRunContext(force)`를 불러 기존 출력에 `searchDates`만 더해 낸다. 기존 키(`now`, `date`, `tradingDay`, `reason`, `since`, `previous`, `watchlist`)의 이름과 모양은 그대로다.

확인: `node scripts/context.mts --force` 출력에 `"searchDates"` 배열이 있고 나머지 키가 그대로다.

- [ ] **Step 5: `collect.mts` 작성**

- `loadRunContext(force)`. `tradingDay`가 false면 `{"tradingDay": false, "reason": "..."}`를 내고 종료 코드 0.
- `buildFeedList(readJson('config/feeds.json', feedsSchema), watchlist)`의 피드를 `Promise.all`로 받는다. 요청마다 `AbortSignal.timeout(15000)`, 헤더 `user-agent: Mozilla/5.0 (compatible; ai-news-brief)`. `response.ok`가 아니면 `{ ok: false, error: 'HTTP <status>' }`, 예외면 `{ ok: false, error: <message> }`.
- 성공한 피드: `parseFeed` → `filter`면 `matchesKeywords(title + ' ' + description, keywords)` → `source: feed.name`을 붙인다. `fetched`는 `parseFeed`가 낸 수다.
- `selectCandidates(all, { since, now, previousUrls: previous?.items.map(i => i.url) ?? [], limit: 150 })`.
- 피드별 `kept`는 최종 후보 중 그 피드에서 온 항목 수다. 같은 `name`이 둘(CNBC)이라 `source`로는 못 가린다. `collect.mts` 안에서 항목 URL → 피드 URL `Map`을 만들어 센다(`Candidate` 타입은 바꾸지 않는다).
- stdout: `{ since, now, feeds, candidates }`(2칸 들여쓰기). `isCollectionFailed`면 종료 코드 1, 아니면 0. 종료 코드는 `process.exitCode`로 정한다(`process.exit`는 큰 stdout을 자를 수 있다).
- 설정 오류 같은 예외는 잡지 않는다. 그때 stdout에는 JSON이 없고 stderr에 오류가 나며 종료 코드는 1이다.

- [ ] **Step 6: 실제 실행 확인**

Run: `node scripts/collect.mts --force`
Expected: 종료 코드 0, `feeds` 17줄(16 + Yahoo Finance) 중 `ok: true`가 9줄 이상, `candidates`가 1개 이상이고 모든 `publishedAt`이 `+09:00`으로 끝나며 `since`보다 늦다. 보고에 `ok: false`인 피드와 오류를 적는다.

Run: `node scripts/collect.mts` (주말이면)
Expected: `{"tradingDay": false, "reason": "weekend"}`와 종료 코드 0

- [ ] **Step 7: 통과 확인** — `pnpm test`, `pnpm typecheck`, `pnpm lint`

- [ ] **Step 8: 커밋**

```bash
git add scripts/lib/runContext.mts scripts/lib/context.mts scripts/lib/context.test.mts scripts/context.mts scripts/collect.mts
git commit -m "feat: RSS 수집 CLI와 검색 날짜 목록 추가"
```

### Task 3: 기사 발행 시각 추출 CLI

**Files:**
- Create: `scripts/lib/articleMeta.mts`, `scripts/lib/articleMeta.test.mts`
- Create: `scripts/articleMeta.mts`

**Interfaces:**
- Consumes: Task 1의 `toKstIso` (`./dates.mts`), Task 2의 CLI `scripts/collect.mts`(Step 5의 실제 실행에서만)
- Produces:
  - `extractPublishedAt(html: string): { publishedAt: string; from: string } | null`
  - CLI `node scripts/articleMeta.mts <url>` — spec "설계 3"의 출력과 종료 코드

- [ ] **Step 1: `articleMeta.test.mts` 작성**

```ts
// 1) 속성 순서 둘 다
extractPublishedAt('<meta property="article:published_time" content="2026-11-17T17:03:00-05:00">')
// → { publishedAt: '2026-11-18T07:03:00+09:00', from: 'article:published_time' }
extractPublishedAt(`<meta content='2026-11-17T22:03:00Z' property='article:published_time'/>`)
// → 같은 publishedAt
// 2) JSON-LD: 객체, 배열, @graph
extractPublishedAt('<script type="application/ld+json">{"@type":"NewsArticle","datePublished":"2026-11-17T17:03:00-05:00"}</script>')
// → from: 'json-ld'
extractPublishedAt('<script type="application/ld+json">[{"@type":"Organization"},{"@type":"Article","datePublished":"2026-11-17T22:03:00+00:00"}]</script>')
extractPublishedAt('<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":"NewsArticle","datePublished":"2026-11-17T22:03:00Z"}]}</script>')
// 3) name 메타와 itemprop
extractPublishedAt('<meta name="parsely-pub-date" content="2026-11-17T22:03:00Z">') // from: 'parsely-pub-date'
extractPublishedAt('<meta itemprop="datePublished" content="2026-11-17T22:03:00Z">') // from: 'itemprop:datePublished'
// 4) 우선순위: article:published_time이 JSON-LD보다 앞선다. 문서에 JSON-LD가 먼저 나와도 같다
extractPublishedAt('<script type="application/ld+json">{"datePublished":"2026-11-17T10:00:00Z"}</script><meta property="article:published_time" content="2026-11-17T22:03:00Z">')
// → { publishedAt: '2026-11-18T07:03:00+09:00', from: 'article:published_time' }
// 5) null인 경우
extractPublishedAt('<meta property="article:published_time" content="2026-11-17">') // 시간대 없음 → 다음 후보로, 없으면 null
extractPublishedAt('<meta property="article:modified_time" content="2026-11-17T22:03:00Z">') // null
extractPublishedAt('<script type="application/ld+json">{broken</script>') // null (던지지 않는다)
extractPublishedAt('') // null
```

- [ ] **Step 2: 실패 확인** — `node --test scripts/lib/articleMeta.test.mts` → FAIL

- [ ] **Step 3: `extractPublishedAt` 구현**

순서: `article:published_time` → JSON-LD `datePublished`(문서의 모든 `ld+json` 스크립트를 `JSON.parse`해 객체·배열·`@graph`를 재귀로 훑는다. 파싱 실패는 건너뛴다) → `name`이 `pubdate|publishdate|date|parsely-pub-date|sailthru.date`인 메타(`from`은 그 이름) → `itemprop="datePublished"`. 후보 값마다 `toKstIso`가 `null`이면 다음 후보로 간다.

- [ ] **Step 4: `scripts/articleMeta.mts` 작성**

인자가 없거나 https URL이 아니면 `사용법: node scripts/articleMeta.mts <https URL>`을 내고 종료 코드 1. 요청은 `AbortSignal.timeout(15000)`과 `user-agent: Mozilla/5.0 (compatible; ai-news-brief)`. 출력(한 줄 JSON)과 종료 코드는 spec "설계 3" 그대로.

- [ ] **Step 5: 통과와 실제 실행 확인**

Run: `pnpm test`, `pnpm typecheck`, `pnpm lint`
Run: `node scripts/collect.mts --force`의 후보 중 TechCrunch나 CNBC URL 하나로 `node scripts/articleMeta.mts <url>`
Expected: 종료 코드 0, `publishedAt`이 `+09:00`으로 끝난다. 그 값과 피드의 `publishedAt` 차이를 보고에 적는다.
Run: `node scripts/articleMeta.mts https://example.com/`
Expected: `{"url":"https://example.com/","publishedAt":null}`와 종료 코드 1

- [ ] **Step 6: 커밋**

```bash
git add scripts/lib/articleMeta.mts scripts/lib/articleMeta.test.mts scripts/articleMeta.mts
git commit -m "feat: 기사 발행 시각 추출 CLI 추가"
```

### Task 4: 지시문과 README 개편

**Files:**
- Modify: `prompts/daily-brief.md`
- Modify: `README.md`

**Interfaces:**
- Consumes: Task 2의 `collect.mts` 출력 모양과 `context.mts`의 `searchDates`, Task 3의 `articleMeta.mts` 출력과 종료 코드
- Produces: 없음

지시문은 에이전트가 읽는 문서다. `writing-for-agents` 스킬을 읽고 쓴다. README는 사람이 읽는다. `natural-korean` 스킬을 읽고 쓴다. 두 문서 모두 '-다'체다.

- [ ] **Step 1: `prompts/daily-brief.md`를 spec "설계 5"대로 고친다**

단계 구성: 1 의존성 설치 → 2 컨텍스트 읽기 → 3 수집(`collect.mts`) → 4 보조 검색 → 5 확인 → 6 작성 → 7 순서와 건수 → 8 검증 → 9 커밋과 push → 10 알림 발송 → 11 실행 요약. 문서 안에서 다른 단계를 가리키는 번호를 모두 새 번호로 맞춘다.

반드시 들어갈 것:
- 첫 문단: "없는 뉴스를 지어내거나 확인하지 못한 기사를 넣는 것이 가장 큰 실패다"는 그대로. 이어서 0건은 후보를 모두 확인하고도 기준에 맞는 것이 없을 때만 쓰고, 수집이 실패한 날은 0건 브리핑을 쓰지 않고 멈춘다는 것.
- 2단계: 출력 예시에 `searchDates`를 넣고 뜻을 한 줄로 적는다.
- 3단계: 출력이 커서(후보 150개면 수만 자) 파일로 받는다: `node scripts/collect.mts > /tmp/collect.json 2>/tmp/collect.err; echo "exit=$?"` 뒤에 `/tmp/collect.json`을 Read로 연다. 출력 예시(spec "설계 2"의 JSON), `feeds[].ok`·`candidates[]` 필드 뜻. 종료 코드 1이고 파일이 JSON이면 수집 실패다: `candidates`는 쓰고, `feeds`의 실패 줄을 요약에 적고, 끝까지 실린 기사가 없으면 파일·커밋·알림 없이 멈춘다. 파일이 비었거나 JSON이 아니면 스크립트 오류다: `/tmp/collect.err`의 내용을 요약에 적고 바로 멈춘다.
- 4단계: 보조 검색은 피드가 덮지 못하는 범위 셋(규제·소송·수출 통제 / M&A·투자 유치·IPO / 사고)과 `watchlist` 종목을 WebSearch `mode: "extended"`로 찾는다. 검색어에 `searchDates`의 날짜를 큰따옴표로 묶어 넣는다. 예 3개(`Nvidia export controls "December 3, 2026"` 꼴). 따옴표 없는 날짜와 `standard` 모드는 몇 달 전 기사를 준다는 이유 한 줄. 횟수: 범위 셋을 각각 한 번 이상 찾되 검색어의 날짜를 돌려 써서 `searchDates`의 모든 날짜가 한 번 이상 들어가게 한다. 전체 6~12번이다. `watchlist`가 비면 종목 검색은 건너뛴다. 포함 범위 여섯 가지와 제외 목록은 5단계의 거르는 기준으로 옮기고, 기존의 "각 범위를 한 번 이상 검색한다"는 지운다(여섯 범위 가운데 셋은 피드가 덮는다).
- 5단계: 후보를 제목·설명으로 먼저 거른다. 포함 범위 여섯 가지에 들고 상장사 주가에 닿는 것만 열고, 여는 기사는 20개까지다. 발행 시각 규칙을 출처별로 나눈다: 피드 후보는 `candidates[].publishedAt`을 그대로 쓰고 페이지에서 다시 확인하지 않는다. 검색으로 찾은 기사는 `node scripts/articleMeta.mts <url>`의 `publishedAt`을 쓰고, 종료 코드 1이면 본문에 시간대와 함께 적힌 최초 발행 시각이 있을 때만 그 값을 쓰며 없으면 버린다. 본문이 열리지 않으면 버리되 같은 사건의 다른 후보를 연다. 기존 규칙 가운데 남기는 것: 한 URL은 한 번만 연다, `previous.urls`, 같은 사건은 원문에 가까운 하나, 직전 브리핑 사건의 후속 기사 처리, 본문에 있는 내용만 쓴다, 시황·주간 회고·전망·칼럼·뉴스레터 제외, 재게시 사이트, 유료 벽, 비상장사 기사, AI 자동 요약 사이트, 회사 발표문·공시, 버린 후보 수와 이유 세기. 기존 규칙 가운데 고치는 것: 페이지에서 발행 시각을 확인하지 못하면 버린다는 문장들은 검색 기사용 규칙으로만 남긴다. 재게시 사이트와 회사 발표문·공시 규칙도 같다: 피드 후보이면 발행 시각은 피드 값을 쓰고(원 출처 페이지의 발행 시각을 요구하지 않는다), 재게시 사이트(Yahoo Finance 모음 링크 등)는 원 출처 기사를 열어 본문을 확인한다. 위 두 목록에 없는 기존 규칙은 그대로 둔다(검색 기사의 발행 시각이 `since` 이전이면 버린다, 수정 시각을 발행 시각으로 쓰지 않는다, 요일만으로 시각을 정하지 않는다, 기준을 낮춰 채우지 않는다, 검색 결과의 연도가 올해가 아니면 버린다, 매일 같은 검색어만 쓰지 않는다 등).
- 7단계: 0건 브리핑은 `collect.mts`가 종료 코드 0이었고 후보를 다 걸러 남은 것이 없을 때만 쓴다.
- 11단계: 기존 항목에 피드별 성공·실패(실패한 피드 이름과 오류), 후보 수, 연 기사 수, 보조 검색 횟수를 더한다. 끝 시각은 `node -e "console.log(new Date().toISOString())"`로 잰다.
- 공통 규칙의 "날짜와 현재 시각은 `date` 명령이 아니라 2단계 출력을 쓴다"는 그대로 두고, 끝 시각만 위 명령으로 잰다고 덧붙인다.
- 6·8·9·10단계(작성·검증·커밋·알림)의 내용은 번호만 바꾸고 그대로 둔다. 예외 하나: 작성 단계의 `publishedAt` 필드 설명을 "피드 후보는 `candidates[].publishedAt`, 검색 기사는 5단계에서 확정한 발행 시각"으로 고친다.

- [ ] **Step 2: 지시문 자체 점검**

Run: `grep -n "단계" prompts/daily-brief.md`
Expected: 본문이 가리키는 단계 번호가 모두 새 제목과 맞는다. `standard`를 쓰라는 문장과 따옴표 없는 날짜 검색 예시가 없다.

- [ ] **Step 3: `README.md` 고침**

- "구조" 2번: 에이전트가 `scripts/collect.mts`로 매체 RSS에서 직전 브리핑 이후 기사 후보를 받고, 피드가 덮지 못하는 범위는 검색으로 보충한다는 것. 검색으로 찾은 기사의 발행 시각은 `scripts/articleMeta.mts`가 읽는다는 것.
- "종목과 선별 기준 고치기": `config/feeds.json`(피드 목록, 키워드, Yahoo Finance 티커) 한 줄. 고친 뒤 `node scripts/collect.mts --force`로 확인한다는 것.
  이 절 끝의 "둘 다 Claude Code에 시켜서 고쳐도 된다"는 "셋 다"로 고친다.
- "알림이 안 온 날": "성공한 피드가 절반에 못 미쳤고 실린 기사도 없어 멈췄다. 로그의 실행 요약에 실패한 피드가 적혀 있다" 한 줄.

- [ ] **Step 4: 통과 확인** — `pnpm test`, `pnpm lint`. 두 문서는 고치기 전부터 `prettier --check`에 걸리므로 prettier로 다시 쓰지 않는다.

- [ ] **Step 5: 커밋**

```bash
git add prompts/daily-brief.md README.md
git commit -m "feat: 지시문을 RSS 수집과 따옴표 날짜 검색으로 개편"
```
