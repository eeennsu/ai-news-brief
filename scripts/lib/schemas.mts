import { z } from 'zod';

import { stockRefSchema } from '../../src/entities/brief/contracts.ts';

export const watchlistSchema = z.object({
  holdings: z.array(stockRefSchema),
  interests: z.array(stockRefSchema),
});

export const holidaysSchema = z.object({
  source: z.url(),
  checkedAt: z.iso.date(),
  years: z.array(z.number().int()),
  dates: z.array(z.iso.date()),
});

export type Watchlist = z.infer<typeof watchlistSchema>;
export type Holidays = z.infer<typeof holidaysSchema>;

export const feedsSchema = z.object({
  keywords: z.array(z.string().min(1)).min(1),
  yahooTickers: z.array(z.string().regex(/^[A-Z]{1,5}(\.[A-Z])?$/)),
  feeds: z
    .array(z.object({ name: z.string().min(1), url: z.url({ protocol: /^https$/ }), filter: z.boolean() }))
    .min(1),
});

export type FeedsConfig = z.infer<typeof feedsSchema>;
export type Feed = FeedsConfig['feeds'][number];
