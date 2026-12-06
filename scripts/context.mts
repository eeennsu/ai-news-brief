import { getSearchDates } from './lib/context.mts';
import { loadRunContext } from './lib/runContext.mts';

const { now, date, trading, since, previous, watchlist } = loadRunContext(
  process.argv.includes('--force'),
);

const context = {
  now,
  date,
  ...trading,
  since,
  searchDates: getSearchDates(since, date),
  previous: previous && {
    date: previous.date,
    generatedAt: previous.generatedAt,
    urls: previous.items.map((item) => item.url),
  },
  watchlist,
};

process.stdout.write(`${JSON.stringify(context, null, 2)}\n`);
