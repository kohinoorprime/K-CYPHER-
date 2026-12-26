import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { evaluate } = require('../backend/kprime-strategies.js');

function makeTrend(direction = 1, count = 110) {
  let price = 200;
  const closes = [price];
  const increments = direction > 0
    ? [0.9, -0.7, 0.9, -0.7, 0.9, -0.7]
    : [-0.9, 0.7, -0.9, 0.7, -0.9, 0.7];
  for (let i = 1; i < count; i += 1) {
    price += increments[(i - 1) % increments.length];
    closes.push(price);
  }
  return closes.map((close, i) => {
    const open = i ? closes[i - 1] : close;
    return {
      open, high: Math.max(open, close) + 0.3,
      low: Math.min(open, close) - 0.3, close, volume: 1000
    };
  });
}

const up = makeTrend(1);
const down = makeTrend(-1);
assert.equal(evaluate({ candles: up.slice(0, 25) }).status, 'DATA INSUFFICIENT');

const invalid = up.map((c, i) => i === up.length - 1 ? { ...c, high: c.low - 1 } : c);
assert.equal(evaluate({ candles: invalid }).status, 'DATA INVALID');

const blocked = evaluate({ candles: up, regime: { regime: 'HIGH VOLATILITY' }, timeframe: '15m' });
assert.equal(blocked.status, 'HIGH VOLATILITY · SETUPS BLOCKED');
assert.ok(blocked.strategies.every(s => s.status === 'BLOCKED'));

const trendUp = evaluate({ candles: up, regime: { regime: 'TRENDING UP' }, timeframe: '1h' });
assert.equal(trendUp.strategies.length, 5);
assert.equal(trendUp.strategies[0].name, 'Trend Following');
assert.equal(trendUp.strategies[0].direction, 'LONG');
assert.equal(trendUp.strategies[0].status, 'WATCH LONG');
assert.equal(trendUp.strategies[0].alignmentScore, 100);
assert.equal(trendUp.bestSetup.name, 'Trend Following');

const trendDown = evaluate({ candles: down, regime: { regime: 'TRENDING DOWN' }, timeframe: '1h' });
assert.equal(trendDown.strategies[0].direction, 'SHORT');
assert.equal(trendDown.strategies[0].status, 'WATCH SHORT');

const noSellAgainstRegime = evaluate({ candles: down, regime: { regime: 'TRENDING UP' } });
assert.notEqual(noSellAgainstRegime.strategies[0].status, 'WATCH SHORT');
assert.equal(noSellAgainstRegime.note.includes('not a win probability'), true);
assert.equal(noSellAgainstRegime.note.includes('candle-close confirmation'), true);

const rangeContext = evaluate({ candles: up, regime: { regime: 'RANGE / SIDEWAYS' } });
assert.equal(rangeContext.strategies[0].status, 'BLOCKED');
assert.equal(rangeContext.strategies[4].name, 'Range Reversion');

process.stdout.write('K-PRIME multi-strategy engine tests passed.\\n');
