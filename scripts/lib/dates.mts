import { toKst } from '../../src/shared/lib/dayjs.ts';

const ZONE_AFTER_TIME =
  /\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*(Z|GMT|UTC?|[+-]\d{2}:?\d{2}|(E|C|M|P)[SD]T)$/;

// 시간대가 없는 날짜는 서버 로컬 시간으로 읽히므로 null을 낸다.
export const toKstIso = (raw: string): string | null => {
  const text = raw.trim().replace(/\bKST$/, '+0900');
  if (!ZONE_AFTER_TIME.test(text)) return null;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? null : toKst(new Date(ms).toISOString()).format();
};
