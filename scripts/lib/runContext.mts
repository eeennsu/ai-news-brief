import type { z } from 'zod';

import { briefSchema } from '../../src/entities/brief/contracts.ts';
import { nowKst } from '../../src/shared/lib/dayjs.ts';
import { findPreviousDate, getSince, getTradingDay } from './context.mts';
import { BRIEFS_DIR, listBriefNames, readJson } from './files.mts';
import { holidaysSchema, watchlistSchema, type Watchlist } from './schemas.mts';

type Trading = { tradingDay: true } | { tradingDay: false; reason: 'weekend' | 'holiday' };

export type RunContext = {
  now: string;
  date: string;
  trading: Trading;
  since: string;
  previous: z.infer<typeof briefSchema> | null;
  watchlist: Watchlist;
};

export const loadRunContext = (force: boolean): RunContext => {
  const now = nowKst();
  const date = now.format('YYYY-MM-DD');
  const holidays = readJson('data/krx-holidays.json', holidaysSchema);
  const watchlist = readJson('config/watchlist.json', watchlistSchema);
  const previousDate = findPreviousDate(listBriefNames(), date);
  const previous = previousDate
    ? readJson(`${BRIEFS_DIR}/${previousDate}.json`, briefSchema)
    : null;
  return {
    now: now.format(),
    date,
    trading: force ? { tradingDay: true } : getTradingDay(date, holidays),
    since: getSince(previous?.generatedAt ?? null, now.format(), holidays),
    previous,
    watchlist,
  };
};
