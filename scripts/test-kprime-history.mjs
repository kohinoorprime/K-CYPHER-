import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { fetchHistoricalCandles } = require('../backend/kprime-history.js');

const minute = 60_000;
const base = Date.UTC(2026, 0, 1);
const row = time => [time, '100', '102', '99', '101', '12'];

function response(rows) {
  return { ok: true, status: 200, json: async () => rows };
}

const pageMock = async urlText => {
  const url = new URL(urlText);
  const start = Number(url.searchParams.get('startTime'));
  const limit = Number(url.searchParams.get('limit'));
  const pageStart = Math.max(start, base);
  const startIndex = Math.floor((pageStart - base) / minute);
  const rows = [];
  for (let i = startIndex; i < startIndex + limit && i < 5; i += 1) {
    rows.push(row(base + i * minute));
  }
  return response(rows);
};

const result = await fetchHistoricalCandles({
  symbol: 'btc',
  interval: '1m',
  days: 1,
  now: base + 6 * minute,
  maxPages: 10,
  pageLimit: 2,
  pauseMs: 0,
  fetchImpl: pageMock,
  hosts: ['https://unit.test']
});
assert.equal(result.ok, true);
assert.equal(result.candleCount, 5);
assert.equal(result.pageCount, 3);
assert.deepEqual(result.candles.map(c => c.time), [
  base, base + minute, base + 2 * minute, base + 3 * minute, base + 4 * minute
]);
assert.equal(result.candles[0].open, 100);
assert.equal(result.candles[0].high, 102);
assert.equal(result.candles[0].low, 99);
assert.equal(result.candles[0].close, 101);
assert.equal(result.candles[0].volume, 12);

let hostAttempts = 0;
const fallback = await fetchHistoricalCandles({
  symbol: 'ETH',
  interval: '1m',
  days: 1,
  now: base + 2 * minute,
  maxPages: 2,
  pageLimit: 10,
  pauseMs: 0,
  hosts: ['https://bad.test', 'https://good.test'],
  fetchImpl: async urlText => {
    hostAttempts += 1;
    if (urlText.startsWith('https://bad.test')) throw new Error('network');
    return response([row(base)]);
  }
});
assert.equal(fallback.ok, true);
assert.equal(hostAttempts, 2);
assert.equal(fallback.provider, 'https://good.test');

const deduped = await fetchHistoricalCandles({
  symbol: 'BTC',
  interval: '1m',
  days: 1,
  now: base + 2 * minute,
  maxPages: 1,
  pageLimit: 10,
  pauseMs: 0,
  hosts: ['https://unit.test'],
  fetchImpl: async () => response([row(base), row(base), ['bad']])
});
assert.equal(deduped.candleCount, 1);

const truncated = await fetchHistoricalCandles({
  symbol: 'BTC',
  interval: '1m',
  days: 1,
  now: base + 50_000 * minute,
  maxPages: 1,
  pageLimit: 1,
  pauseMs: 0,
  hosts: ['https://unit.test'],
  fetchImpl: async urlText => {
    const url = new URL(urlText);
    return response([row(Number(url.searchParams.get('startTime')))]);
  }
});
assert.equal(truncated.truncated, true);

const invalid = await fetchHistoricalCandles({
  symbol: 'BTC',
  interval: '2m',
  days: 1,
  fetchImpl: async () => response([])
});
assert.equal(invalid.ok, false);
assert.equal(invalid.error, 'invalid_options');

process.stdout.write('K-PRIME historical candle pagination tests passed.\n');
