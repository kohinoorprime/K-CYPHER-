import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const History = require('../backend/kprime-history.js');

const step = 60_000;
const now = 1_700_000_000_000;
const boundary = Math.floor(now / step) * step;
const valid = time => [time, '100', '102', '99', '101', '12', time+step-1, '1212', 50, '7', '707', '0'];
const rows = [
  valid(boundary - 4 * step),
  // Invalid OHLC at its own timestamp: close is above the candle high.
  [boundary - 3 * step, '100', '99', '98', '101', '12'],
  valid(boundary - 2 * step),
  valid(boundary - step),
  // Current, still-forming candle must not be included.
  valid(boundary)
];
const calls = [];
const mockFetch = async url => {
  calls.push(url);
  const parsed = new URL(url);
  const start = Number(parsed.searchParams.get('startTime'));
  const end = Number(parsed.searchParams.get('endTime'));
  const limit = Number(parsed.searchParams.get('limit'));
  const page = rows.filter(row => row[0] >= start && row[0] <= end).slice(0, limit);
  return { ok: true, json: async () => page };
};

const result = await History.fetchHistoricalCandles({
  symbol: 'BTC', interval: '1m', days: 1, maxPages: 5,
  pageLimit: 2, pauseMs: 0, now,
  hosts: ['https://mock.exchange'], fetchImpl: mockFetch
});
assert.equal(result.ok, true);
assert.equal(result.candleCount, 3);
assert.equal(result.pageCount, 2, 'pagination must continue until the requested range is covered');
assert.equal(result.candles[0].takerBuyBaseVolume, 7);
assert.equal(result.candles[0].takerBuyQuoteVolume, 707);
assert.equal(result.candles[0].tradeCount, 50);
assert.deepEqual(result.candles.map(c => c.time), [
  boundary - 4 * step, boundary - 2 * step, boundary - step
]);
assert.ok(result.candles.every(c => c.high >= c.open && c.high >= c.close));
assert.ok(result.candles.every(c => c.low <= c.open && c.low <= c.close));
assert.ok(calls.every(url => new URL(url).searchParams.get('symbol') === 'BTCUSDT'));
assert.ok(calls.every(url => Number(new URL(url).searchParams.get('endTime')) === boundary - 1));

const fallbackCalls = [];
const fallback = await History.fetchHistoricalCandles({
  symbol: 'ETH', interval: '1m', days: 1, maxPages: 2,
  pageLimit: 1000, pauseMs: 0, now,
  hosts: ['https://primary.mock', 'https://backup.mock'],
  fetchImpl: async url => {
    fallbackCalls.push(url);
    if (url.startsWith('https://primary.mock')) return { ok: false, status: 503 };
    return { ok: true, json: async () => [valid(boundary - step)] };
  }
});
assert.equal(fallback.ok, true);
assert.equal(fallback.provider, 'https://backup.mock');
assert.equal(fallbackCalls.length, 2, 'a failed host should fall back to the next provider');

const invalid = await History.fetchHistoricalCandles({
  symbol: 'BTC', interval: '10m', fetchImpl: mockFetch
});
assert.equal(invalid.ok, false);
assert.equal(invalid.error, 'invalid_options');

process.stdout.write('K-PRIME historical candle validation and pagination tests passed.\\n');
