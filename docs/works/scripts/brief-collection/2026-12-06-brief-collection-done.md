# 끝남 기준: 브리핑 수집 개편

## 범위

출처: 없음

- [뺌] 지난 0건 브리핑(11-09~12-04) 다시 채우기 — 지난 뉴스는 개장 전 참고 자료로서 쓸모가 없다
- [뺌] 앱 화면·`briefSchema` 변경(수집 통계 표시 등) — APK 재빌드가 필요하고 `feat/redesign`이 앱을 고치는 중이다
- [뺌] 예약 작업 설정 변경(모델·시각·커넥터) — 사용자 계정의 지속 설정이다
- [뺌] 수집 실패 알림 푸시 — 앱 스키마나 푸시 문구 변경이 필요하다
- [뺌] `config/watchlist.json` 채우기 — 보유·관심 종목은 사용자만 안다

## 확인

### 이 세션에서 확인

- [x] `pnpm test`, `pnpm typecheck`, `pnpm lint`가 통과한다 — 본 것: 2026-12-06 `pnpm test` pass 56 · fail 0, typecheck·lint 종료 코드 0
- [x] `node scripts/collect.mts --force`가 종료 코드 0으로 `since` 이후 후보를 1개 이상 낸다 — 본 것: 종료 코드 0, 피드 17/17 ok, 후보 150(truncated 22), 전부 `+09:00`이고 `since` 2026-12-04T07:37:56+09:00보다 늦음
- [x] `node scripts/context.mts --force` 출력에 `searchDates`가 있고 기존 키가 그대로다 — 본 것: 키 now,date,tradingDay,since,searchDates,previous,watchlist, searchDates December 3~6, 2026
- [x] `node scripts/articleMeta.mts <피드 후보 URL>`이 KST 발행 시각을 낸다 — 본 것: CNBC ai-engineering-jobs 기사 → `2026-12-06T15:00:01+09:00`, from article:published_time, 종료 코드 0
- [x] 새 지시문을 처음 보는 Sonnet 에이전트가 따라(`--force`, 커밋·push·알림 제외) 1건 이상의 브리핑을 만들고 `validateBrief`가 `OK`를 낸다 — 본 것: 2회차(커밋 3a80778 지시문) 7건, `validateBrief` OK, 연 기사 19, 보조 검색 9번, 약 3분
- [x] 그 브리핑의 기사마다 URL이 열리고 제목·발행 시각이 원문과 맞는다 — 본 것: 7건 모두 HTTP 200, `publishedAt`이 페이지 `article:published_time`·JSON-LD와 같음, 제목은 og:title과 같음(1회차에서 CNBC 피드 시각이 수정 시각인 것을 찾아 3a80778로 고침)
- [ ] (발견) DIGITIMES 유료 벽 기사를 도입부만으로 요약해 실었다. 지시문은 유료 벽을 버리라고 한다 — 실패: 2회차 7건 중 2건(CoreWeave 대출, H200 OEM) — 남김: 사용자 결정 2026-12-06 버림, 지시문에 도입부만 보이는 유료 기사도 버린다고 적음. 다음 실행에서 확인

### 다른 환경·조건 필요

- [ ] (main 머지·push 뒤 클라우드) 다음 평일 실행의 요약에서 피드 절반 이상이 `ok`이고 브리핑이 1건 이상이다
- [ ] (실기기) 그날 알림이 오고 앱에서 브리핑이 열린다

### 사람만 판단

- [ ] 고른 기사와 관련주 연결이 쓸 만한지
- [ ] `config/feeds.json`의 매체·키워드 목록이 취향에 맞는지
