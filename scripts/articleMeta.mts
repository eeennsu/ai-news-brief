import { extractPublishedAt } from './lib/articleMeta.mts';

const TIMEOUT_MS = 15_000;
const USER_AGENT = 'Mozilla/5.0 (compatible; ai-news-brief)';

const url = process.argv[2];

if (!url?.startsWith('https://')) {
  process.stderr.write('사용법: node scripts/articleMeta.mts <https URL>\n');
  process.exit(1);
}

const print = (value: object, code: number): void => {
  process.stdout.write(`${JSON.stringify(value)}\n`);
  process.exitCode = code;
};

try {
  const response = await fetch(url, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    print({ url, error: `HTTP ${response.status}` }, 1);
  } else {
    const found = extractPublishedAt(await response.text());
    if (found) print({ url, ...found }, 0);
    else print({ url, publishedAt: null }, 1);
  }
} catch (error) {
  print({ url, error: error instanceof Error ? error.message : String(error) }, 1);
}
