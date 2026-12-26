import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { evaluate } = require('../backend/kprime-strategies.js');

function makeTrend(count = 100, slope = 0.8) {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + i * slope;
    const open = close - slope * 0.4;
    return { open, high: close + 0.25, low: open - 0.25, close, volume: 1000 };
  });
}
const up = makeTrend();
const down = makeTrend(100, -0.8).map(c => ({ ...c, open: c.close + 0.3, high: c.open + 0.2, low: c.close - 0.2 }));
const insufficient = evaluate({ candles: up.slice(0, 25) });
assert.equal(insufficient.status, 'DATA INSUFFICIENT');

const invalid = up.map((c, i) => i === 99 ? { ...c, high: c.low - 1 } : c);
assert.equal(evaluate({ candles: invalid }).status, 'DATA INVALID');

const blocked = evaluate({ candles: up, regime: { regime: 'HIGH VOLATILITY' }, timeframe: '15m' });
assert.equal(blocked.status, 'HIGH VOLATILITY · SETUPS BLOCKED');
assert.ok(blocked.strategies.every(s => s.status === 'BLOCKED'));

const trend = evaluate({ candles: up, regime: { regime: 'TRENDING UP' }, timeframe: '1h' });
assert.equal(trend.strategies.length, 5);
assert.equal(trend.strategies[0].name, 'Trend Following');
assert.equal(trend.strategies[0].direction, 'LONG');
assert.equal(trend.strategies[0].status, 'WATCH LONG');
assert.ok(trend.strategies[0].alignmentScore === 100);

const noSellAgainstRegime = evaluate({ candles: down, regime: { regime: 'TRENDING UP' } });
assert.notEqual(noSellAgainstRegime.strategies[0].status, 'WATCH SHORT');
assert.equal(noSellAgainstRegime.note.includes('not a win probability'), true);

const neutral = evaluate({ candles: up, regime: { regime: 'RANGE / SIDEWAYS' } });
assert.equal(neutral.strategies[0].status, 'BLOCKED');
assert.equal(neutral.strategies[4].name, 'Range Reversion');

process.stdout.write('K-PRIME multi-strategy engine tests passed.\n');
