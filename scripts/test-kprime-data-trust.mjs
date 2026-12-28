import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { analyze } = require('../backend/kprime-data-trust.js');
const step = 15 * 60 * 1000;
const now = 1700000000000;
const expectedLast = Math.floor(now / step) * step - step;

function makeCandles(count = 100) {
  return Array.from({ length: count }, (_, i) => {
    const open = 100 + i * 0.1;
    const close = open + 0.05;
    return {
      time: expectedLast - (count - i - 1) * step,
      open, high: close + 0.1, low: open - 0.1, close, volume: 1000
    };
  });
}

const good = makeCandles();
const trusted = analyze({ candles: good, timeframe: '15m', provider: 'fixture', asOfMs: now });
assert.equal(trusted.status, 'TRUSTED');
assert.equal(trusted.score, 100);
assert.equal(trusted.ready, true);

const oneGap = good.filter((_, index) => index !== 50);
const gapResult = analyze({ candles: oneGap, timeframe: '15m', provider: 'fixture', asOfMs: now });
assert.equal(gapResult.status, 'WARNING');
assert.ok(gapResult.reasons.some(reason => reason.includes('missing interval')));

const stale = good.map(c => ({ ...c, time: c.time - step * 2 }));
assert.equal(analyze({ candles: stale, timeframe: '15m', provider: 'fixture', asOfMs: now }).status, 'BLOCKED');

const missingTime = good.map((c, i) => i === 10 ? { ...c, time: null } : c);
assert.equal(analyze({ candles: missingTime, timeframe: '15m', provider: 'fixture', asOfMs: now }).status, 'BLOCKED');

const duplicate = good.map((c, i) => i === 20 ? { ...c, time: good[19].time } : c);
assert.equal(analyze({ candles: duplicate, timeframe: '15m', provider: 'fixture', asOfMs: now }).status, 'BLOCKED');

const invalid = good.map((c, i) => i === 20 ? { ...c, high: c.low - 1 } : c);
assert.equal(analyze({ candles: invalid, timeframe: '15m', provider: 'fixture', asOfMs: now }).status, 'BLOCKED');

const future = good.map((c, i) => i === 99 ? { ...c, time: c.time + step } : c);
assert.equal(analyze({ candles: future, timeframe: '15m', provider: 'fixture', asOfMs: now }).status, 'BLOCKED');

const noVolume = good.map(c => ({ ...c, volume: 0 }));
assert.equal(analyze({ candles: noVolume, timeframe: '15m', provider: 'fixture', asOfMs: now }).status, 'WARNING');

process.stdout.write('K-PRIME data trust tests passed.\n');
