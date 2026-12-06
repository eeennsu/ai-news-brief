import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toKstIso } from './dates.mts';

test('시간대가 있는 날짜를 KST ISO로 바꾼다', () => {
  assert.equal(toKstIso('Sat, 05 Dec 2026 22:27 GMT'), '2026-12-06T07:27:00+09:00');
  assert.equal(toKstIso('Sat, 05 Dec 2026 20:22:40 +0000'), '2026-12-06T05:22:40+09:00');
  assert.equal(toKstIso('Sun, 6 Dec 2026 13:56:01 +0900'), '2026-12-06T13:56:01+09:00');
  assert.equal(toKstIso('Sat, 05 Dec 2026 20:44:47 -0500'), '2026-12-06T10:44:47+09:00');
  assert.equal(toKstIso('2026-12-05T17:49:05-05:00'), '2026-12-06T07:49:05+09:00');
  assert.equal(toKstIso('2026-12-05T22:49:05Z'), '2026-12-06T07:49:05+09:00');
  assert.equal(toKstIso('Tue, 17 Nov 2026 17:03:00 EST'), '2026-11-18T07:03:00+09:00');
  assert.equal(toKstIso(' Sat, 05 Dec 2026 22:27 GMT\n'), '2026-12-06T07:27:00+09:00');
  assert.equal(toKstIso('Sun, 06 Dec 2026 14:00:00 KST'), '2026-12-06T14:00:00+09:00');
});

test('시간대가 없거나 읽을 수 없으면 null이다', () => {
  assert.equal(toKstIso('12-06-2026'), null);
  assert.equal(toKstIso('2026-12-06 05:06:17'), null);
  assert.equal(toKstIso('2026-12-06'), null);
  assert.equal(toKstIso('not a date'), null);
  assert.equal(toKstIso(''), null);
});
