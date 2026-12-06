import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findPreviousDate, getSearchDates, getSince, getTradingDay } from './context.mts';

const holidays = {
  source: 'https://open.krx.co.kr',
  checkedAt: '2026-10-25',
  years: [2026],
  dates: ['2026-12-25'],
};

test('평일이고 휴장일이 아니면 개장일이다', () =>
  assert.deepEqual(getTradingDay('2026-10-26', holidays), { tradingDay: true }));
test('주말은 개장일이 아니다', () =>
  assert.deepEqual(getTradingDay('2026-10-25', holidays), {
    tradingDay: false,
    reason: 'weekend',
  }));
test('휴장일 목록에 있으면 개장일이 아니다', () =>
  assert.deepEqual(getTradingDay('2026-12-25', holidays), {
    tradingDay: false,
    reason: 'holiday',
  }));
test('목록이 그해를 덮지 않으면 평일에 throw한다', () =>
  assert.throws(() => getTradingDay('2027-01-04', holidays), /2027/));
test('직전 브리핑은 오늘보다 앞선 가장 늦은 날짜다', () =>
  assert.equal(
    findPreviousDate(
      ['2026-10-22.json', '2026-10-26.json', '2026-10-23.json', '.gitkeep'],
      '2026-10-26',
    ),
    '2026-10-23',
  ));
test('직전 브리핑이 없으면 null이다', () =>
  assert.equal(findPreviousDate(['2026-10-26.json'], '2026-10-26'), null));
test('정상 운행(직전 개장일 07:37)에서는 값이 그대로다', () =>
  assert.equal(
    getSince('2026-10-23T07:37:00+09:00', '2026-10-26T07:37:00+09:00', holidays),
    '2026-10-23T07:37:00+09:00',
  ));
test('직전이 없으면 since는 24시간 전이다', () =>
  assert.equal(getSince(null, '2026-10-26T07:37:00+09:00', holidays), '2026-10-25T07:37:00+09:00'));
test('직전 브리핑이 오래됐으면 직전 개장일 00:00 KST로 자른다', () =>
  assert.equal(
    getSince('2026-10-23T07:37:00+09:00', '2026-11-09T07:37:00+09:00', holidays),
    '2026-11-06T00:00:00+09:00',
  ));
test('하한은 휴장일과 주말을 건너뛴 직전 개장일이다', () =>
  assert.equal(
    getSince('2026-12-01T07:37:00+09:00', '2026-12-28T07:37:00+09:00', holidays),
    '2026-12-24T00:00:00+09:00',
  ));
test('직전 개장일 뒤에 휴장일이 끼어도 직전 브리핑이 하한보다 늦으면 그대로다', () =>
  assert.equal(
    getSince('2026-12-24T07:37:00+09:00', '2026-12-28T07:37:00+09:00', holidays),
    '2026-12-24T07:37:00+09:00',
  ));
test('검색 날짜는 since의 미국 동부 날짜부터 date까지다', () => {
  assert.deepEqual(getSearchDates('2026-12-03T07:38:25+09:00', '2026-12-04'), [
    'December 2, 2026',
    'December 3, 2026',
    'December 4, 2026',
  ]);
  assert.deepEqual(getSearchDates('2026-12-04T07:37:56+09:00', '2026-12-07'), [
    'December 3, 2026',
    'December 4, 2026',
    'December 5, 2026',
    'December 6, 2026',
    'December 7, 2026',
  ]);
  assert.deepEqual(getSearchDates('2026-12-03T12:00:00+09:00', '2026-12-04'), [
    'December 2, 2026',
    'December 3, 2026',
    'December 4, 2026',
  ]);
  assert.deepEqual(getSearchDates('2026-12-31T20:00:00+09:00', '2027-01-01'), [
    'December 31, 2026',
    'January 1, 2027',
  ]);
});
