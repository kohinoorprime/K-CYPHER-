import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { analyze } = require('../backend/kprime-regime.js');

function candlesFrom(closes, range = 0.4) {
  return closes.map((close, i) => ({
    open: i ? closes[i - 1] : close,
    high: Math.max(i ? closes[i - 1] : close, close) + range,
    low: Math.min(i ? closes[i - 1] : close, close) - range,
    close
  }));
}
const rising = candlesFrom(Array.from({ length: 100 }, (_, i) => 100 + i * 1.1), 0.35);
const falling = candlesFrom(Array.from({ length: 100 }, (_, i) => 220 - i * 1.1), 0.35);
const sideways = candlesFrom(Array.from({ length: 100 }, (_, i) =>
  150 + Math.sin(i * Math.PI / 4) * 0.35), 0.25);
const volatile = candlesFrom(Array.from({ length: 100 }, (_, i) =>
  i < 85 ? 100 + i * 0.02 : 101.7 + Math.sin(i * 2.2) * 4), 4);

assert.equal(analyze({ candles: rising, timeframe: '1h' }).regime, 'TRENDING UP');
assert.equal(analyze({ candles: falling, timeframe: '1h' }).regime, 'TRENDING DOWN');
assert.equal(analyze({ candles: sideways, timeframe: '15m' }).regime, 'RANGE / SIDEWAYS');
assert.equal(analyze({ candles: volatile, timeframe: '15m' }).regime, 'HIGH VOLATILITY');
assert.equal(analyze({ candles: rising.slice(0, 30) }).regime, 'DATA INSUFFICIENT');
assert.equal(analyze({ candles: rising.map((c, i) => i === 99 ? { ...c, high: c.low - 1 } : c) }).regime, 'DATA INVALID');
const result = analyze({ candles: rising, timeframe: '1h', marketBreadth: 72 });
assert.equal(result.breadthContext, 'BROAD MARKET POSITIVE');
assert.ok(result.confidence >= 0 && result.confidence <= 100);
assert.ok(result.metrics.atrPct > 0);
process.stdout.write('K-PRIME market regime tests passed.\\n');
