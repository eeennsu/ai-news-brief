# 브리핑 수집 개편 설계

## 왜

예약 작업 `ai-news-brief`가 2026-11-09부터 12-04까지 20번 돌아 18번을 0건으로 커밋했다. 실행 로그 4개(11-10, 11-18, 11-26, 12-04 KST)에서 본 원인은 셋이다.

1. 수집을 WebSearch에만 기댄다. `standard` 모드에 따옴표 없는 날짜(`Nvidia AI chip news December 3 2026`)로 찾으면 결과가 몇 달 전 기사다. 12-04 실행은 검색 9번, WebFetch 0번, 52초로 끝났다. 11-18 실행만 `extended` 모드와 `"November 17, 2026"` 따옴표 검색으로 바꿔 2건을 냈다.
2. 찾은 후보는 발행 시각 규칙에서 버려진다. 날짜만 있는 페이지(Decrypt), 시간대 없는 시각(Investing.com), 수정 시각만 있는 라이브 블로그(CNBC·Yahoo), 날짜만 있는 SEC 발표문. WebFetch는 요약된 본문만 줘서 HTML의 `article:published_time` 메타를 보지 못한다.
3. 지시문 첫 문단의 "0건인 것은 실패가 아니다"가 수집 실패와 조용한 날을 구분하지 않는다. 수집이 실패해도 0건 브리핑이 커밋되고 알림이 나간다.

## 목표

- 평일 실행이 `since` 이후에 나온 AI·증시 기사 후보를 검색 색인에 기대지 않고 받는다.
- 후보의 발행 시각을 기계가 읽은 값으로 확정한다.
- 수집 실패가 0건 브리핑으로 커밋되지 않는다.
- 기존 원칙은 그대로다: 본문에서 확인한 사실만 쓴다, 지어내지 않는다.

## 하지 않는 것

- 앱(`src/`, `app/`) 코드와 `briefSchema`를 바꾸지 않는다. 설치된 APK가 그대로 읽어야 하고, `feat/redesign` 브랜치가 앱을 고치는 중이다.
- 예약 작업 설정(cron, 모델, 환경, 커넥터)을 바꾸지 않는다. 지시문은 레포 main에서 읽히므로 머지하면 반영된다.
- 지난 0건 브리핑(11-09~12-04)을 다시 채우지 않는다.
- 새 npm 의존성을 넣지 않는다.

## 접근

| 접근 | 내용 | 판단 |
| --- | --- | --- |
| A. 지시문만 고침 | 검색을 `extended` + 따옴표 날짜로 바꾸고 재검색을 강제 | 버림. 11-18·11-26 실행을 보면 그 검색도 하루 1~3개 페이지만 주고, 발행 시각 문제는 그대로다 |
| B. RSS 수집 스크립트 + 지시문 개편 | 스크립트가 매체 RSS에서 `since` 이후 항목을 발행 시각과 함께 뽑고, 에이전트는 고르고 본문을 확인한다. WebSearch는 보조 | 고름. 2026-12-06에 이 기기에서 피드 15개가 HTTP 200과 시간대 있는 `pubDate`를 줬다 |
| C. 뉴스 API(NewsAPI 등) | 키 발급·요금·환경 변수 필요 | 버림. 사용자 작업과 비밀값이 늘고 B로 충분하다 |

## 설계

### 1. `config/feeds.json`

```json
{
  "keywords": ["AI", "artificial intelligence", "Nvidia", "..."],
  "yahooTickers": ["NVDA", "MSFT", "GOOGL", "AMD", "AVGO", "TSM", "META", "AMZN"],
  "feeds": [{ "name": "CNBC", "url": "https://...", "filter": true }]
}
```

- `filter: true`인 피드는 제목+설명에 `keywords` 중 하나가 있어야 후보가 된다. AI 전용 피드는 `false`다.
- 키워드 비교는 대소문자를 가리지 않는다. 영문 키워드는 단어 경계로 맞춘다(`AI`가 `said`에 걸리지 않게). 한글 키워드는 부분 문자열로 맞춘다.
- `yahooTickers`와 `config/watchlist.json`의 US 종목 티커를 합쳐 `https://finance.yahoo.com/rss/headline?s=<쉼표로 이은 티커>` 피드 하나를 만든다. 이름은 `Yahoo Finance`, `filter: true`.
- 첫 피드 목록(2026-12-06 이 기기에서 HTTP 200·시간대 있는 발행 시각 확인):

| name | url | filter |
| --- | --- | --- |
| CNBC | `https://www.cnbc.com/id/19854910/device/rss/rss.html` | true |
| CNBC | `https://www.cnbc.com/id/10000664/device/rss/rss.html` | true |
| TechCrunch | `https://techcrunch.com/category/artificial-intelligence/feed/` | false |
| The Verge | `https://www.theverge.com/rss/ai-artificial-intelligence/index.xml` | false |
| NVIDIA | `https://nvidianews.nvidia.com/releases.xml` | false |
| Bloomberg | `https://feeds.bloomberg.com/technology/news.rss` | true |
| Ars Technica | `https://feeds.arstechnica.com/arstechnica/technology-lab` | true |
| The Register | `https://www.theregister.com/headlines.atom` | true |
| MarketWatch | `https://www.marketwatch.com/rss/topstories` | true |
| Seeking Alpha | `https://seekingalpha.com/market_currents.xml` | true |
| DIGITIMES | `https://www.digitimes.com/rss/daily.xml` | true |
| PR Newswire | `https://www.prnewswire.com/rss/technology-latest-news/technology-latest-news-list.rss` | true |
| 연합뉴스 | `https://www.yna.co.kr/rss/industry.xml` | true |
| 한국경제 | `https://www.hankyung.com/feed/it` | true |
| 전자신문 | `https://www.etnews.com/rss/Section901.xml` | true |
| 매일경제 | `https://www.mk.co.kr/rss/50200011/` | true |

  같은 `name`이 두 번 나와도 된다(CNBC 두 섹션). 시험에서 뺀 것: Reuters(401), SEC EDGAR(403), semiconductors.org(403), Investing.com(발행 시각에 시간대 없음), TrendForce(피드가 7월에서 멈춤), Google News(링크가 리디렉션 주소).
- 스키마는 `scripts/lib/schemas.mts`에 `feedsSchema`로 둔다.

### 2. `scripts/collect.mts`와 `scripts/lib/feeds.mts`

실행: `node scripts/collect.mts [--force]`. `--force`는 `context.mts`와 같은 뜻이다(주말·휴장일에도 돈다). stdout은 JSON 하나다.

```json
{
  "since": "2026-12-04T07:37:56+09:00",
  "now": "2026-12-07T07:37:40+09:00",
  "truncated": 42,
  "oldestKept": "2026-12-06T02:15:00+09:00",
  "feeds": [{ "name": "CNBC", "url": "https://...", "ok": true, "fetched": 30, "kept": 4 },
            { "name": "Bloomberg", "url": "https://...", "ok": false, "error": "HTTP 403" }],
  "candidates": [{ "title": "...", "url": "https://...", "source": "CNBC",
                   "publishedAt": "2026-12-07T05:10:00+09:00", "description": "..." }]
}
```

- `since`·`now`는 `context.mts`와 같은 방식으로 구한다. 그 계산을 `scripts/lib/context.mts`의 함수로 뽑아 두 스크립트가 같이 쓴다.
- 피드는 병렬로 받는다. 피드 하나의 제한 시간은 15초, `user-agent`는 `Mozilla/5.0 (compatible; ai-news-brief)`다. 피드 하나가 실패하면 그 줄만 `ok: false`로 적고 계속한다.
- 파서는 RSS 2.0 `<item>`과 Atom `<entry>`를 읽는다. 뽑는 값: 제목, 링크(RSS `<link>` 본문, Atom `<link href>` 중 `rel`이 없거나 `alternate`인 것), 발행 시각(RSS `pubDate`·`dc:date`, Atom `published`, 없으면 `updated`), 설명(`description`·`summary`·`content`). CDATA를 벗기고, HTML 태그를 지우고, 엔티티(`&amp; &lt; &gt; &quot; &#39; &apos;`와 숫자 엔티티)를 푼다. 설명은 300자에서 자른다.
- 발행 시각 문자열에 시간대(`GMT`, `UT`, `Z`, `+hhmm`, `-hh:mm`, `EST` 등 RFC 822 영문 약어)가 없으면 그 항목을 버린다. 파싱한 값은 KST 오프셋 ISO로 낸다.
- 링크는 https만 받는다. 추적용 쿼리 `?.tsrc=rss`, `utm_*`는 지운다.
- 후보 조건: `since < publishedAt <= now`, 키워드 조건(`filter`), URL이 `previous.urls`에 없음, URL 중복 없음(먼저 본 것을 남긴다).
- `candidates`는 발행 시각이 늦은 순이다. 150개에서 자른다.
- `truncated`는 150개 상한으로 잘려 나간 후보 수(없으면 0)다. 지시문은 0보다 크면 보조 검색 날짜에 `since`부터 `oldestKept`까지를 넣게 한다.
- `oldestKept`는 남은 후보 가운데 가장 오래된 `publishedAt`이고, 후보가 없으면 `null`이다.
- `kept`는 그 피드에서 후보가 된 수다.
- 종료 코드: 개장일이 아니면(`--force` 없음) `{"tradingDay": false, "reason": ...}`만 내고 0. 성공한 피드(요청이 되고 항목을 1개 이상 준 피드. 200으로 차단 페이지를 준 피드는 성공이 아니다)가 전체의 절반 미만이면 수집 실패다: 같은 JSON(`feeds`와 그때까지의 `candidates` 포함)을 stdout에 내고 1로 끝난다. 그 밖은 0이다. 피드는 건강한데 `since` 이후 항목이 없어 `candidates`가 비는 것은 실패가 아니다(0).
- 클라우드 환경에서 이 피드들이 열리는지는 이 설계에서 확인하지 못했다. `docs/routine-check.md`에 따르면 네트워크 Full 환경에서 Bash의 외부 요청(exp.host)은 된다. 매체별 차단은 위 절반 규칙과 피드별 `ok: false`로 견딘다.
- 순수 함수(파싱, 키워드 맞춤, 후보 거르기)는 `scripts/lib/feeds.mts`에 두고 `node:test`로 시험한다. 네트워크는 `collect.mts`만 건드린다.

### 3. `scripts/articleMeta.mts`와 `scripts/lib/articleMeta.mts`

실행: `node scripts/articleMeta.mts <url>`. 에이전트가 연 기사(피드 후보와 WebSearch 기사 모두)의 발행 시각을 HTML에서 읽는다.

- 읽는 순서: `<meta property="article:published_time">`, JSON-LD의 `datePublished`, `<meta name="pubdate|publishdate|date|parsely-pub-date|sailthru.date" ...>`, `<meta itemprop="datePublished">`. 속성 순서(`content`가 앞이든 뒤든)를 가리지 않는다.
- 시간대가 있는 값만 받는다. stdout은 `{"url": "...", "publishedAt": "<KST ISO>", "from": "article:published_time"}`이고 종료 코드 0이다. 못 찾으면 `{"url": "...", "publishedAt": null}`와 종료 코드 1이다. 요청 실패(HTTP 오류, 시간 초과 15초)는 `{"url": "...", "error": "..."}`와 종료 코드 1이다.
- 추출 함수는 `scripts/lib/articleMeta.mts`에 두고 HTML 문자열 fixture로 시험한다.

### 4. `scripts/context.mts`

출력에 `searchDates`를 더한다: `since`의 미국 동부 날짜부터 `date`까지 하루씩, `"December 3, 2026"` 형식의 배열. 미국 동부 날짜는 `since`에서 14시간을 뺀 KST 날짜로 근사한다(EST 기준, 서머타임 때 한 시간 차이는 날짜 범위를 하루 넓히는 쪽이라 무해하다).

### 5. `prompts/daily-brief.md`

단계 번호를 다시 매긴다. 바뀌는 내용:

- 첫 문단: 지어내지 않는다는 원칙은 그대로 두고, "0건인 것은 실패가 아니다"를 "후보를 모두 확인하고도 기준에 맞는 것이 없을 때만 0건이다. 수집이 실패한 날은 0건 브리핑을 쓰지 않고 멈춘다"로 바꾼다.
- 수집 단계: `node scripts/collect.mts`를 먼저 돌린다. 종료 코드 1이어도 출력의 `candidates`는 쓴다. 이때는 출력의 `feeds`를 요약에 적고, 피드 후보와 아래 보조 검색을 합쳐 실린 기사가 하나도 없으면 0건 브리핑을 쓰지 않고 파일·커밋·알림 없이 멈춘다.
- 보조 검색(WebSearch): 피드가 덮지 못하는 범위(규제·소송·수출 통제, M&A·IPO, 사고, `watchlist` 종목)를 찾는다. `mode`는 `extended`, 검색어에는 `searchDates`의 날짜를 큰따옴표로 묶어 넣는다(`Nvidia export controls "December 3, 2026"`). 따옴표 없는 날짜와 `standard` 모드는 옛 기사를 준다는 것을 한 줄로 적는다. 횟수는 곱이 아니라 합집합이다: 범위 셋(과 `watchlist` 종목)을 각각 한 번 이상 찾되, 검색어의 날짜를 돌려 써서 `searchDates`의 모든 날짜가 한 번 이상 들어가게 한다. 전체 6~12번이다.
- 확인 단계:
  - 피드 후보도 연 기사마다 `node scripts/articleMeta.mts <url>`을 실행한다. 종료 코드 0이면 그 `publishedAt`을 쓰고 `since` 이전이면 버린다. 종료 코드 1이면 `candidates[].publishedAt`(피드 값)을 쓴다.
  - 검색으로 찾은 기사는 `node scripts/articleMeta.mts <url>`의 `publishedAt`을 쓴다. 종료 코드 1이면 페이지 본문에 시간대와 함께 적힌 최초 발행 시각이 있을 때만 그 값을 쓰고, 없으면 버린다.
  - 본문 확인(WebFetch)은 그대로다. 본문이 열리지 않으면(403·유료 벽) 버리되, 같은 사건을 다룬 다른 후보가 있으면 그것을 연다.
  - 후보가 많으면 제목과 설명으로 먼저 거른다. 포함 범위 여섯 가지에 들고 상장사 주가에 닿는 것만 연다. 연 기사 수의 상한은 20개다.
  - 그 밖의 규칙(같은 사건은 원문에 가까운 하나, 직전 브리핑 사건의 후속 처리, 시황·칼럼·뉴스레터 제외, 재게시 사이트, 비상장사 기사, AI 자동 요약 사이트)은 그대로 둔다.
- 0건 조건: `collect.mts`가 0으로 끝났고 후보를 다 걸렀는데 남은 것이 없을 때만 0건 브리핑을 쓴다. 이때 실행 요약에 후보 수와 이유별 버린 수를 적는다.
- 실행 요약: 피드별 성공·실패, 후보 수, 연 기사 수, 버린 이유별 수, 보조 검색 횟수를 더한다. 끝 시각은 `node -e "console.log(new Date().toISOString())"`로 잰다(기존 지시문이 `date` 명령을 막아 끝 시각을 한 번도 적지 못했다).
- 작성·순서·검증·커밋·알림 단계의 내용은 그대로다.

### 6. README

"구조" 절에 수집 스크립트를, "종목과 선별 기준 고치기" 절에 `config/feeds.json`을, "알림이 안 온 날" 절에 "성공한 피드가 절반에 못 미쳤고 실린 기사도 없어 멈췄다"를 더한다. 사람이 읽는 문서라 `natural-korean`을 따른다.

## 제약

- scripts 규칙(레포 `CLAUDE.md`): `.mts`, 상대경로 import에 확장자, scripts가 import하는 `src` 파일은 패키지만 import, dayjs 플러그인은 `.js`까지.
- 코드 작성 전 conventions 스킬을 읽는다.
- Node 22.18 이상의 내장 `fetch`·`node:test`만 쓴다.
- 기존 테스트(`pnpm test`), `pnpm typecheck`, `pnpm lint`가 통과해야 한다.

## 만드는 사람에게 맡기는 것

- 파서 구현 방식(정규식이든 손으로 쓴 스캐너든). 위 입력 모양과 테스트만 맞으면 된다.
- `keywords`의 첫 목록. 영문은 AI·반도체·데이터센터·주요 회사명, 한글은 `인공지능`·`반도체`·`HBM`·`엔비디아`·`데이터센터`·`삼성전자`·`SK하이닉스`를 넣고 30~50개로 잡는다.
- 지시문의 문장. 위 내용이 빠지지 않고 기존 규칙이 지워지지 않으면 된다.

## 가정

- 수집 방식 — 고른 것: RSS 스크립트 — 버린 것: 지시문만 고치기, 뉴스 API — 이유: 위 "접근" 표.
- 피드 후보도 `articleMeta`로 발행 시각 확인(실패하면 피드 값) — 버린 것: 피드 발행 시각을 그대로 신뢰 — 이유: 2026-12-06 시험 실행에서 CNBC 피드 시각이 수정 시각이었다(최대 13시간 늦음). 수정 시각을 쓰면 `since` 이전 기사가 새 기사로 통과한다.
- 수집 실패 때 — 고른 것: 파일·커밋·알림 없이 멈춤 — 버린 것: 실패 알림 푸시 — 이유: README의 "알림이 안 온 날은 로그를 본다" 관례와 맞고, 실패 알림은 앱 스키마나 푸시 문구 변경이 필요하다.
- 0건 브리핑의 알림 — 고른 것: 지금처럼 보냄 — 버린 것: 0건이면 알림 생략 — 이유: 알림이 안 온 날을 실패로 읽는 관례를 지킨다. 수집이 고쳐지면 0건은 드물다.
- 앱·스키마 — 고른 것: 안 바꿈 — 버린 것: 브리핑에 수집 통계 필드 추가 — 이유: APK 재빌드와 `feat/redesign` 충돌을 피한다.
- 예약 작업 설정 — 고른 것: 안 바꿈 — 버린 것: 모델·시각·커넥터 변경 — 이유: 사용자 계정의 지속 설정이라 자리에 없는 동안 바꾸지 않는다.
- 수집 실패 기준 — 고른 것: 성공 피드가 절반 미만이거나 받은 항목 0 — 버린 것: 전부 실패일 때만, 핵심 피드 지정 — 이유: 피드 한두 개 차단은 흔하고, 대부분이 막힌 날의 0건은 믿을 수 없다(builder check 질문).
- 클라우드 도달성 — 고른 것: 확인 없이 만들고 머지 뒤 첫 실행에서 봄 — 버린 것: 시험용 예약 작업 생성 — 이유: 예약 작업 생성·실행은 계정에 남는 바깥 동작이다.
- `watchlist`가 비어 있음 — 고른 것: 그대로 둠 — 이유: 보유·관심 종목은 사용자만 안다.
- 연 기사 상한 20개 — 이유: 07:37 시작, 09:00 알림 컷오프 안에 끝나야 한다. 기사 하나 확인에 5~10초가 걸렸다(11-18 로그).
