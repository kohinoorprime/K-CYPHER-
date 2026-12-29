import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { build } = require('../backend/kprime-signal-evidence.js');

const signal = {
  signal: 'BUY',
  dataTimestamp: 1700000000000,
  risk: { entry: 100, stopLoss: 98, target1: 104 }
};
const indicators = { ema9: 102, ema21: 101, rsi: 60, macdHistogram: 0.4, vwap: 99 };
const trusted = { ready: true, status: 'TRUSTED', score: 100 };
const card = build({
  signal, indicators, price: 102,
  regime: { regime: 'TRENDING UP', direction: 'UP' },
  strategy: { name: 'Trend Following', direction: 'LONG' },
  trust: trusted, timeframe: '15m', timestamp: signal.dataTimestamp
});
assert.equal(card.rawSignal, 'BUY');
assert.equal(card.effectiveSignal, 'BUY');
assert.equal(card.publishable, true);
assert.ok(card.supportCount >= 6);
assert.equal(card.trust.score, 100);
assert.equal(card.timeframe, '15m');

const blocked = build({
  signal, indicators, price: 102,
  regime: { regime: 'TRENDING UP', direction: 'UP' },
  strategy: { direction: 'LONG' },
  trust: { ready: false, status: 'BLOCKED', score: 40 }
});
assert.equal(blocked.rawSignal, 'BUY');
assert.equal(blocked.effectiveSignal, 'HOLD');
assert.equal(blocked.publishable, false);
assert.equal(blocked.status, 'BLOCKED BY DATA QUALITY');

const conflict = build({
  signal, indicators: { ema9: 99, ema21: 101, rsi: 35, macdHistogram: -1, vwap: 103 },
  price: 100, regime: { direction: 'DOWN' },
  strategy: { direction: 'SHORT' }, trust: trusted
});
assert.ok(conflict.conflictCount >= 4);

const hold = build({ signal: 'HOLD', trust: trusted });
assert.equal(hold.effectiveSignal, 'HOLD');
assert.equal(hold.publishable, true);
process.stdout.write('K-PRIME signal evidence tests passed.\n');
