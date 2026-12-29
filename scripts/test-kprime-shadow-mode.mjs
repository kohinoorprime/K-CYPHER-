import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const shadow = require('../backend/kprime-shadow-mode.js');
const backtestEngine = require('../backend/kprime-backtest.js');
const step = 900000;
const start = 1700000000000;

function candle(index, open, close, high, low) {
  return { time: start + index * step, open, high, low, close, volume: 1000 };
}
const candles = Array.from({ length: 80 }, (_, i) => {
  const open = 100 + i * 0.01;
  return candle(i, open, open + 0.02, open + 0.1, open - 0.1);
});
const storageMap = new Map();
const storage = {
  getItem(key) { return storageMap.has(key) ? storageMap.get(key) : null; },
  setItem(key, value) { storageMap.set(key, value); }
};
const input = {
  storage, candles, symbol: 'BTC', timeframe: '15m', intervalMs: step,
  atr: 1, maxHoldBars: 3, asOfMs: start + 100000000,
  signal: { signal: 'BUY', risk: { entry: 100, stopLoss: 99, target1: 101.5 } },
  strategies: { strategies: [
    { name: 'Trend Following', direction: 'LONG', status: 'WATCH LONG' },
    { name: 'Range Reversion', direction: 'SHORT', status: 'NO SETUP' }
  ] },
  regime: { regime: 'TRENDING UP' },
  trust: { ready: true, status: 'TRUSTED', score: 100 },
  backtestEngine
};

const first = shadow.process(input);
assert.equal(first.addedCount, 2);
assert.equal(first.pendingCount, 2);
assert.equal(first.saved, true);
assert.equal(first.storage, 'LOCAL DEVICE STORAGE');

const repeated = shadow.process(input);
assert.equal(repeated.addedCount, 0, 'same signal candle must not create duplicate observations');

const extended = candles.slice();
extended.push(candle(80, 100.8, 101.0, 101.2, 100.6));
extended.push(candle(81, 101.0, 101.2, 101.4, 100.9));
extended.push(candle(82, 101.2, 101.4, 101.6, 101.0));
const blockedRefresh = shadow.process({
  ...input, candles: extended,
  trust: { ready: false, status: 'BLOCKED', score: 20 }
});
assert.equal(blockedRefresh.pendingCount, 2, 'blocked data must not settle pending observations');
assert.equal(blockedRefresh.closedCount, 0);
assert.equal(blockedRefresh.addedCount, 0);

const settled = shadow.process({
  ...input, candles: extended,
  signal: { signal: 'HOLD' },
  strategies: { strategies: [] }
});
assert.equal(settled.pendingCount, 0);
assert.equal(settled.closedCount, 2);
assert.ok(settled.observations.every(item => item.status === 'CLOSED'));
assert.ok(settled.observations.every(item => Number.isFinite(item.netR)));

const blocked = shadow.process({
  ...input,
  signal: { signal: 'SELL' },
  trust: { ready: false, status: 'BLOCKED', score: 20 }
});
assert.equal(blocked.addedCount, 0, 'blocked data must not create shadow candidates');

const invalidStorage = { getItem() { return '{broken'; }, setItem() { throw new Error('quota'); } };
assert.deepEqual(shadow.load(invalidStorage), []);
assert.equal(shadow.save(invalidStorage, []), false);
process.stdout.write('K-PRIME shadow mode tests passed.\n');
