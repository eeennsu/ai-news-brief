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

- [ ] `pnpm test`, `pnpm typecheck`, `pnpm lint`가 통과한다
- [ ] `node scripts/collect.mts --force`가 종료 코드 0으로 `since` 이후 후보를 1개 이상 낸다
- [ ] `node scripts/context.mts --force` 출력에 `searchDates`가 있고 기존 키가 그대로다
- [ ] `node scripts/articleMeta.mts <피드 후보 URL>`이 KST 발행 시각을 낸다
- [ ] 새 지시문을 처음 보는 Sonnet 에이전트가 따라(`--force`, 커밋·push·알림 제외) 1건 이상의 브리핑을 만들고 `validateBrief`가 `OK`를 낸다
- [ ] 그 브리핑의 기사마다 URL이 열리고 제목·발행 시각이 원문과 맞는다

### 다른 환경·조건 필요

- [ ] (main 머지·push 뒤 클라우드) 다음 평일 실행의 요약에서 피드 절반 이상이 `ok`이고 브리핑이 1건 이상이다
- [ ] (실기기) 그날 알림이 오고 앱에서 브리핑이 열린다

### 사람만 판단

- [ ] 고른 기사와 관련주 연결이 쓸 만한지
- [ ] `config/feeds.json`의 매체·키워드 목록이 취향에 맞는지
